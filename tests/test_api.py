"""Kiểm tra API, model Colab và luồng agent; không gọi dịch vụ có phí."""

import asyncio
import json
import re
from concurrent.futures import ThreadPoolExecutor
from threading import Event
from uuid import uuid4
from types import SimpleNamespace

import httpx
import numpy as np
import pytest
import requests
from fastapi.testclient import TestClient
from langchain_core.language_models.chat_models import BaseChatModel
from langchain_core.messages import AIMessage, ToolMessage
from langchain_core.outputs import ChatGeneration, ChatResult
from langchain_core.runnables import RunnableLambda
from openai import APITimeoutError
from sklearn.metrics import accuracy_score

from agent_service.src import api, ml_service, phases, pipeline, research_service, store
from agent_service.src import tools
from agent_service.src.schema import ResearchPlan, Sub_Agent
from agent_service.src.settings import RESULTS_DIR


@pytest.fixture(autouse=True)
def isolated_files(monkeypatch, tmp_path):
    monkeypatch.setattr(store, "RUNS_DIR", tmp_path / "runs")
    monkeypatch.setattr(research_service, "REPORTS_DIR", tmp_path / "reports")
    monkeypatch.setattr(api, "REPORTS_DIR", tmp_path / "reports")
    monkeypatch.setenv("LANGSMITH_TRACING", "false")
    monkeypatch.delenv("JINA_API_KEY", raising=False)
    monkeypatch.delenv("JINA_AI_API_TOKEN", raising=False)
    monkeypatch.setattr(api, "missing_api_keys", lambda: [])
    monkeypatch.setattr(api, "require_model", lambda: None)

    class LocalPipeline:
        async def ainvoke(self, query, config):
            return f"# Báo cáo kiểm thử\n\nNội dung cho câu hỏi: {query}"

    monkeypatch.setattr(research_service, "build_research_pipeline", lambda *args, **kwargs: LocalPipeline())


@pytest.fixture
def client():
    with TestClient(api.app) as connection:
        yield connection


def test_real_colab_results_and_saved_prediction(client):
    response = client.get("/api/ml/overview")
    assert response.status_code == 200
    overview = response.json()
    assert overview["selectedModel"] == "SVM"
    assert len(overview["distribution"]) == 10
    assert sum(row["train"] for row in overview["distribution"]) == 8000
    assert overview["metrics"][0]["accuracy"] == 0.644
    classifier = ml_service.get_classifier()
    with np.load(RESULTS_DIR / "embeddings.npz", allow_pickle=False) as saved:
        predictions = classifier.model.predict(saved["X_test"])
        assert accuracy_score(saved["y_test"], predictions) == 0.644
    sample = client.get("/api/ml/sample").json()
    assert sample["mode"] == "saved_sample"
    assert len(sample["predictions"][0]["vector"]) == 8
    assert client.get("/api/ml/confusion-matrix.png").headers["content-type"] == "image/png"


def test_research_uses_single_api_pipeline_and_persists_report(client):
    response = client.post("/api/research", json={
        "query": "Phân tích tác động AI đối với giáo dục, y tế và kinh tế.",
    })
    assert response.status_code == 202
    run_id = response.json()["id"]
    run = client.get(f"/api/research/{run_id}").json()
    assert run["snapshot"]["status"] == "done"
    assert "mode" not in run
    download = client.get(f"/api/research/{run_id}/report")
    assert download.status_code == 200
    assert download.text == run["markdown"]
    assert store.get_run(run_id)["markdown"] == run["markdown"]
    assert client.get("/api/research").json()[0]["id"] == run_id


def test_validation_missing_keys_and_missing_run(client, monkeypatch):
    assert client.post("/api/research", json={"query": "       "}).status_code == 422
    assert client.post("/api/research", json={"query": "x" * 1201}).status_code == 422
    assert client.post("/api/research", json={"query": "Một câu hỏi hợp lệ", "mode": "demo"}).status_code == 422
    monkeypatch.setattr(api, "missing_api_keys", lambda: ["JINA_API_KEY"])
    response = client.post("/api/research", json={"query": "Một câu hỏi hợp lệ"})
    assert response.status_code == 503 and "JINA_API_KEY" in response.json()["detail"]
    assert client.get(f"/api/research/{uuid4()}").status_code == 404
    assert client.get("/api/research/not-a-uuid").status_code == 422
    assert client.post("/api/ml/predict", json={"questions": ["   "]}).status_code == 422
    assert client.post("/api/ml/predict", json={"questions": ["Question"], "mode": "demo"}).status_code == 422

    def missing_model():
        raise api.HTTPException(503, "Chưa có model")

    monkeypatch.setattr(api, "require_model", missing_model)
    assert client.post("/api/ml/predict", json={"questions": ["Question"]}).status_code == 503


@pytest.mark.parametrize(("error", "message"), [
    (RuntimeError("Lỗi kiểm thử có chủ đích"), "RuntimeError"),
    (APITimeoutError(request=httpx.Request("POST", "https://example.org")), "LLM_TIMEOUT_SECONDS"),
])
def test_failed_background_run_is_visible(client, monkeypatch, error, message):
    class FailedPipeline:
        def __init__(self, on_progress):
            self.on_progress = on_progress

        async def ainvoke(self, query, config):
            self.on_progress("plan", "running")
            raise error

    monkeypatch.setattr(research_service, "build_research_pipeline", lambda on_progress, **kwargs: FailedPipeline(on_progress))
    response = client.post("/api/research", json={"query": "Kiểm tra phiên nghiên cứu gặp lỗi"})
    run_id = response.json()["id"]
    run = client.get(f"/api/research/{run_id}").json()
    assert run["snapshot"]["status"] == "error"
    assert run["snapshot"]["stages"]["plan"]["status"] == "error"
    assert message in run["error"]
    assert not client.get("/api/reports").json()
    assert client.get(f"/api/research/{run_id}/report").status_code == 409


def test_server_restart_does_not_leave_run_processing_forever():
    run = store.create_run("Một phiên đang chạy trước khi server tắt")
    with TestClient(api.app) as client:
        restored = client.get(f"/api/research/{run['id']}").json()
        assert restored["snapshot"]["status"] == "error"
        assert "khởi động lại" in restored["error"]


def test_legacy_task_normalizes_text_blocks_without_inventing_search_calls(client):
    run = store.create_run("Phiên cũ đã lưu kết quả dưới dạng text block")
    run["snapshot"].pop("revision")
    run["tasks"].append({"id": "a", "summary": [{"type": "text", "text": "Kết quả cũ."}]})
    run["snapshot"]["tasks"]["a"] = {"agent": {"status": "done"}, "search": {"status": "done"}}
    store.save_run(run)
    restored = client.get(f"/api/research/{run['id']}").json()
    assert restored["tasks"][0]["summary"] == "Kết quả cũ."
    assert "calls" not in restored["snapshot"]["tasks"]["a"]["search"]


def test_idempotent_post_reuses_only_matching_request(client):
    request_id = str(uuid4())
    body = {"query": "Câu hỏi chống tạo trùng khi mất mạng", "requestId": request_id}
    assert client.post("/api/research", json=body).json()["id"] == request_id
    assert client.post("/api/research", json=body).json()["id"] == request_id
    assert len(client.get("/api/research").json()) == 1
    assert client.post("/api/research", json={**body, "query": "Đây là câu hỏi hoàn toàn khác"}).status_code == 409


def test_running_session_can_be_stopped_and_keeps_finished_work(client, monkeypatch):
    started = Event()
    finish = Event()
    late_events = []

    class WaitingPipeline:
        def __init__(self, emit):
            self.emit = emit

        async def ainvoke(self, query, config):
            emit = self.emit
            first = {"agent_id": "a", "sub_query": "Đã xong", "english_query": "Finished", "role": "Agent"}
            pending = {**first, "agent_id": "b"}
            waiting = {**first, "agent_id": "c"}
            emit("plan", "running")
            emit("plan", "done", [first, pending, waiting])
            emit("agents", "running")
            emit("task", "running", first)
            emit("task", "done", {**first, "summary": "Giữ kết quả này"})
            emit("task", "running", pending)
            emit("search", "running", {**pending, "call_id": 1})
            started.set()
            try:
                await asyncio.sleep(30)
            except asyncio.CancelledError:
                late_events.append(lambda: emit("task", "running", waiting))
                await asyncio.to_thread(finish.wait, 5)
                return "# Báo cáo đến muộn"

    monkeypatch.setattr(research_service, "build_research_pipeline", lambda on_progress, **kwargs: WaitingPipeline(on_progress))
    run_id = str(uuid4())
    query = "Câu hỏi thử dừng giữa các nhánh"
    with ThreadPoolExecutor() as executor:
        posting = executor.submit(client.post, "/api/research", json={"query": query, "requestId": run_id})
        assert started.wait(5)
        assert client.post("/api/research/delete", json={"ids": [run_id]}).status_code == 409
        assert client.patch(f"/api/research/{run_id}", json={"title": "Tên mới lúc đang chạy"}).status_code == 200
        try:
            stop_path = f"/api/research/{run_id}/cancel"
            stop = client.post(stop_path)
            assert stop.status_code == 200
            assert stop.json()["snapshot"]["status"] == "cancelling"
            assert client.post(stop_path).json() == stop.json()
            assert client.delete(f"/api/research/{run_id}").status_code == 409
        finally:
            finish.set()
        assert posting.result(5).status_code == 202

    path = f"/api/research/{run_id}"
    stopped = client.get(path).json()
    assert client.post(path + "/cancel").json() == stopped
    snapshot = stopped["snapshot"]
    assert snapshot["status"] == "cancelled"
    assert snapshot["endedAt"] >= snapshot["cancelRequestedAt"]
    assert snapshot["progress"] < 100
    assert snapshot["tasks"]["a"]["agent"]["status"] == "done"
    assert snapshot["tasks"]["b"]["agent"]["status"] == "cancelled"
    assert snapshot["tasks"]["b"]["search"]["calls"][0]["status"] == "cancelled"
    assert snapshot["tasks"]["c"]["agent"]["status"] == "skipped"
    assert stopped["title"] == stopped["report"]["title"] == "Tên mới lúc đang chạy"
    assert stopped["query"] == query
    assert stopped["tasks"][0]["summary"] == "Giữ kết quả này"
    assert stopped["markdown"] == "" and client.get(path + "/report").status_code == 409
    assert client.post("/api/research/delete", json={"ids": [run_id]}).status_code == 200
    with pytest.raises(asyncio.CancelledError):
        late_events[0]()
    assert client.get(path).status_code == 404
    assert client.post("/api/research", json={"query": query, "requestId": run_id}).status_code == 409


def test_session_management_preserves_unselected_runs_and_tracked_files(client, tmp_path):
    query = "Câu hỏi để kiểm tra quản lý lịch sử nghiên cứu"
    ids = [client.post("/api/research", json={"query": query}).json()["id"] for _ in range(3)]
    isolated_reports = tmp_path / "reports"
    unrelated = isolated_reports / "reference-guide.md"
    unrelated.write_text("Tài liệu dùng chung", encoding="utf-8")
    path = f"/api/research/{ids[0]}"
    initial = client.get(path).json()
    assert client.post(path + "/cancel").json() == initial
    renamed = client.patch(path, json={"title": "  Thử pin  "}).json()
    assert renamed["title"] == renamed["report"]["title"] == "Thử pin"
    assert renamed["query"] == query and renamed["markdown"] == initial["markdown"]
    assert client.patch(path, json={"title": "  "}).status_code == 422
    assert client.delete(f"/api/research/{uuid4()}").status_code == 404
    assert client.post("/api/research/delete", json={"ids": [ids[0], str(uuid4())]}).status_code == 404
    assert client.get(path).status_code == 200
    assert client.delete(path).json() == {"deletedIds": [ids[0]]}
    assert client.get(path).status_code == client.get(path + "/report").status_code == 404
    assert not (isolated_reports / f"{ids[0]}.md").exists()
    assert (isolated_reports / f"{ids[1]}.md").is_file()
    assert set(run["id"] for run in client.get("/api/reports").json()) == set(ids[1:])
    assert client.post("/api/research/delete", json={"ids": ids[1:]}).json() == {"deletedIds": ids[1:]}
    assert client.get("/api/research").json() == client.get("/api/reports").json() == []
    assert unrelated.read_text(encoding="utf-8") == "Tài liệu dùng chung"
    assert client.delete("/api/research/..%2F..%2FREADME.md").status_code in (404, 405, 422)


def test_server_restart_finalizes_interrupted_cancellation():
    run = store.create_run("Đã yêu cầu dừng trước khi server tắt")
    run["snapshot"].update({"status": "cancelling", "cancelRequestedAt": run["startedAt"]})
    store.save_run(run)
    with TestClient(api.app) as client:
        restored = client.get(f"/api/research/{run['id']}").json()["snapshot"]
        assert restored["status"] == "cancelled"
        assert restored["endedAt"] >= run["startedAt"]


def test_report_tool_keeps_runs_outside_tracked_reports(monkeypatch, tmp_path):
    monkeypatch.setattr(tools, "REPORTS_DIR", tmp_path)
    for content in ["First result", "Second result"]:
        response = tools.create_report.invoke({"name_file": "final_report.md", "content": content})
        assert str(tmp_path) not in response
    assert sorted(path.read_text() for path in (tmp_path / "drafts").glob("*.md")) == ["First result", "Second result"]


def test_report_sections_preserve_code_fence_contents():
    markdown = "# Tiêu đề\n\n## Ví dụ\n\n```sh\n# ghi chú\n## giữ trong code\n```\n\n## Kết quả\nNội dung"
    report = research_service.make_report("Tiêu đề", markdown, [])
    assert [s["title"] for s in report["sections"]] == ["Ví dụ", "Kết quả"]
    assert "## giữ trong code" in report["sections"][0]["paragraphs"][0]


class LocalTestModel(BaseChatModel):
    """LLM giả lập chỉ trong test; Deep Agents và các bước pipeline vẫn chạy thật."""

    @property
    def _llm_type(self):
        return "local-test-model"

    def bind_tools(self, tools, **kwargs):
        return self

    def with_structured_output(self, schema, **kwargs):
        plan = ResearchPlan(original_question="Câu hỏi gốc", analysis="Kế hoạch test", sub_tasks=[
            Sub_Agent(agent_id="sub_agent_1", role="Chuyên gia pin", sub_query="Vì sao pin bị chai?", english_query="Why do batteries degrade?"),
            Sub_Agent(agent_id="sub_agent_2", role="Chuyên gia kinh tế", sub_query="Lợi ích tái chế pin?", english_query="What are the economic benefits of battery recycling?"),
        ])
        return RunnableLambda(lambda value: plan)

    def _generate(self, messages, stop=None, run_manager=None, **kwargs):
        is_lead = any("Các chuyên gia đã lưu dữ liệu" in str(message.content) for message in messages if message.type == "system")
        searched = any(isinstance(message, ToolMessage) and message.name == "search_for_task" for message in messages)
        written = any(isinstance(message, ToolMessage) and message.name == "write_file" for message in messages)
        if is_lead and not written:
            assert "Nghiên cứu về pin và lợi ích của tái chế pin" in messages[-1].content
            answer = AIMessage(content="", tool_calls=[{
                "name": "write_file", "args": {
                    "file_path": "/final_report.md",
                    "content": "# Báo cáo test\n\n## Kết quả\n\nNguồn đã truy xuất: https://example.org/source\n",
                }, "id": str(uuid4()), "type": "tool_call",
            }])
        elif is_lead:
            answer = AIMessage(content="Đã lưu báo cáo vào file ảo.")
        elif searched and not written:
            system_text = " ".join(str(message.content) for message in messages if message.type == "system")
            path = re.search(r"/researches/sub_agent_\d+\.md", system_text).group()
            answer = AIMessage(content="", tool_calls=[{
                "name": "write_file", "args": {"file_path": path, "content": "Kết quả nghiên cứu từ https://example.org/source"},
                "id": str(uuid4()), "type": "tool_call",
            }])
        elif searched:
            answer = AIMessage(content="Tóm tắt kết quả từ https://example.org/source")
        else:
            answer = AIMessage(content="", tool_calls=[{
                "name": "search_for_task", "args": {"query": "battery research"},
                "id": str(uuid4()), "type": "tool_call",
            }])
        return ChatResult(generations=[ChatGeneration(message=answer)])


def test_live_pipeline_with_mocked_providers(client, monkeypatch):
    monkeypatch.setattr(api, "missing_api_keys", lambda: [])
    monkeypatch.setenv("JINA_API_KEY", "test-key")
    model = LocalTestModel()
    monkeypatch.setattr(pipeline, "get_llm", lambda: model)
    monkeypatch.setattr(phases, "get_llm", lambda: model)
    tavily_payloads = []

    def tavily_response(request):
        tavily_payloads.append(json.loads(request.content))
        return httpx.Response(200, json={
            "results": [{"url": "https://example.org/source", "title": "Battery research", "content": "Evidence"}],
        })

    monkeypatch.setattr(pipeline, "tavily_client", lambda: httpx.AsyncClient(transport=httpx.MockTransport(tavily_response)))
    with np.load(RESULTS_DIR / "embeddings.npz", allow_pickle=False) as saved:
        vector = saved["X_test"][0].tolist()
    payloads = []

    def jina_response(url, headers, data, timeout):
        payload = json.loads(data)
        payloads.append(payload)
        response = requests.Response()
        response.status_code = 200
        response._content = json.dumps({"data": [
            {"index": index, "embedding": vector} for index in range(len(payload["input"]))
        ]}).encode()
        return response

    monkeypatch.setattr(requests, "post", jina_response)
    monkeypatch.setattr(research_service, "build_research_pipeline", pipeline.build_research_pipeline)
    response = client.post("/api/research", json={"query": "Nghiên cứu về pin và lợi ích của tái chế pin"})
    run = client.get(f"/api/research/{response.json()['id']}").json()
    assert run["snapshot"]["status"] == "done", run["error"]
    assert len(run["tasks"]) == 2
    assert len(payloads) == 1 and payloads[0]["task"] == "classification"
    assert len(tavily_payloads) == 1
    assert payloads[0]["input"] == ["Why do batteries degrade?", "What are the economic benefits of battery recycling?"]
    assert run["report"]["sources"][0]["url"] == "https://example.org/source"
    assert all(task["sourceIds"] == ["source-1"] for task in run["tasks"])
    assert "Báo cáo test" in run["markdown"]
    snapshot = run["snapshot"]
    assert snapshot["aggregation"]["status"] == "done"
    assert snapshot["stages"]["embedding"]["dimensions"] == 1024
    assert len(snapshot["stages"]["embedding"]["preview"]) == 8
    assert snapshot["stages"]["embedding"]["endedAt"] >= snapshot["stages"]["embedding"]["startedAt"]
    for state in snapshot["tasks"].values():
        assert state["search"]["status"] == "done"
        assert len(state["search"]["calls"]) == 1
        assert state["search"]["calls"][0]["resultCount"] == 1


def test_search_events_distinguish_calls_and_stop_at_terminal_snapshot():
    run = store.create_run("Câu hỏi kiểm tra trạng thái tìm kiếm")
    emit = research_service.progress_callback(run)
    task = {"agent_id": "a", "sub_query": "Một câu hỏi", "english_query": "One question", "role": "Agent"}
    emit("plan", "running")
    emit("plan", "done", [task])
    emit("task", "running", task)
    state = run["snapshot"]["tasks"]["a"]
    assert state["search"]["status"] == "waiting"
    emit("search", "running", {"agent_id": "a", "call_id": 1})
    emit("search", "running", {"agent_id": "a", "call_id": 2})
    emit("search", "error", {"agent_id": "a", "call_id": 1, "error": "Tavily từ chối truy vấn."})
    assert state["search"]["status"] == "running"
    emit("search", "done", {"agent_id": "a", "call_id": 2, "sources": [{"url": "https://example.org/"}]})
    assert state["search"]["status"] == "done"
    assert [call["status"] for call in state["search"]["calls"]] == ["error", "done"]
    run["snapshot"]["status"] = "done"
    emit("search", "running", {"agent_id": "a", "call_id": 3})
    assert len(state["search"]["calls"]) == 2


def test_extract_report_uses_tool_content_before_confirmation_message():
    written = "# Nội dung báo cáo đầy đủ\n\nKết quả nghiên cứu."
    result = {"messages": [
        AIMessage(content="", tool_calls=[{
            "name": "create_report", "args": {"content": written, "name_file": "report"},
            "id": "save-report", "type": "tool_call",
        }]),
        AIMessage(content="Đã lưu báo cáo thành công."),
    ]}
    assert phases.extract_final_report(result) == written

@pytest.mark.parametrize("active_url, expected_key", [
    ("http://localhost:20128/v1", "project-test-key"),
    ("https://other.example/v1", "inherited-test-key"),
])
def test_llm_uses_key_for_matching_project_endpoint(monkeypatch, tmp_path, active_url, expected_key):
    from agent_service.src import llm

    env_file = tmp_path / ".env"
    env_file.write_text("BASE_URL=http://localhost:20128/v1\nOPENAI_API_KEY=project-test-key\n", encoding="utf-8")
    monkeypatch.setattr(llm.settings, "PROJECT_DIR", tmp_path)
    monkeypatch.setenv("BASE_URL", active_url)
    monkeypatch.setenv("MODEL_NAME", "test-model")
    monkeypatch.setenv("OPENAI_API_KEY", "inherited-test-key")
    monkeypatch.setattr(llm, "ChatOpenAI", lambda **kwargs: kwargs)
    llm.get_llm.cache_clear()
    try:
        assert llm.get_llm()["api_key"] == expected_key
    finally:
        llm.get_llm.cache_clear()
