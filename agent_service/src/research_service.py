"""Điều phối một phiên và chuyển tiến độ pipeline thành dữ liệu frontend cần."""

import asyncio
import logging
import re
import time
from dataclasses import dataclass
from threading import Event
from urllib.parse import urlparse

from openai import APITimeoutError

from . import store
from .demo import run_demo
from .pipeline import build_research_pipeline
from .settings import REPORTS_DIR
from .store import STAGES, save_run, summary_text, write_lock
from .tools import references_source

logger = logging.getLogger(__name__)


@dataclass
class ActiveRun:
    run: dict
    task: asyncio.Task
    stop: Event


active_runs: dict[str, ActiveRun] = {}


def make_report(title, markdown, sources):
    sections = []
    heading = "Nội dung"
    lines = []
    fence = None
    first_heading = True

    def add_section():
        text = "\n".join(lines).strip()
        if not text:
            return
        sections.append({
            "id": f"section-{len(sections) + 1}", "title": heading,
            "paragraphs": [text],
            "sourceIds": [source["id"] for source in sources if references_source(text, source["url"])],
        })

    for line in markdown.splitlines():
        fence_marker = re.match(r"^ {0,3}(`{3,}|~{3,})(.*)$", line)
        if fence:
            lines.append(line)
            if fence_marker and fence_marker[1].startswith(fence) and not fence_marker[2].strip():
                fence = None
            continue
        if fence_marker:
            fence = fence_marker[1]
            lines.append(line)
            continue
        if first_heading and line.startswith("# ") and not any(text.strip() for text in lines):
            first_heading = False
            continue
        if line.startswith("## "):
            first_heading = False
            add_section()
            heading = line[3:].strip()
            lines = []
        else:
            lines.append(line)
    add_section()
    return {"title": title, "sections": sections, "sources": sources}


def add_sources(run, task, sources, field="sourceIds"):
    urls = {source["url"]: source for source in run["report"]["sources"]}
    count = 0
    for source in sources:
        url = source.get("url", "")
        if not isinstance(url, str):
            continue
        try:
            parsed = urlparse(url)
        except ValueError:
            continue
        if parsed.scheme not in ("https", "http") or not parsed.hostname or parsed.username or parsed.password:
            continue
        if url not in urls:
            urls[url] = {
                "id": f"source-{len(urls) + 1}",
                "publisher": parsed.hostname.removeprefix("www."),
                "title": source.get("title") or url,
                "url": url,
            }
            run["report"]["sources"].append(urls[url])
        source_id = urls[url]["id"]
        ids = task.setdefault(field, [])
        if source_id not in ids:
            ids.append(source_id)
        count += 1
    return count


def record_step(step, status, metadata=None):
    current = step["status"]
    if current in ("done", "error", "skipped", "cancelled") or current == status:
        return False
    now = time.time_ns() // 1_000_000
    step["status"] = status
    if status == "running":
        step["startedAt"] = now
    elif status != "skipped":
        step["endedAt"] = now
        if "startedAt" in step:
            step["elapsed"] = max(0, now - step["startedAt"])
    if metadata:
        step.update(metadata)
    return True


def progress_callback(run, stop=None):
    def record(stage, status, data):
        snapshot = run["snapshot"]
        if snapshot["status"] != "running":
            return

        if stage in ("task", "search"):
            task_id = data["agent_id"]
            state = snapshot["tasks"][task_id]
            task = next(task for task in run["tasks"] if task["id"] == task_id)
            search = state["search"]
            calls = search["calls"]
            if stage == "search":
                call_id = data["call_id"]
                call = next((item for item in calls if item["id"] == call_id), None)
                if status == "running" and call is None and state["agent"]["status"] == "running":
                    call = {"id": call_id, "status": "waiting", "elapsed": None}
                    calls.append(call)
                if call is None:
                    return
                if status == "attempt":
                    if call["status"] != "running" or data["providerCalls"] <= call.get("providerCalls", 0):
                        return
                    call["providerCalls"] = data["providerCalls"]
                elif not record_step(call, status):
                    return
                for key in ("providerCalls", "rawResultCount", "uniqueResultCount", "newSessionResultCount"):
                    if key in data:
                        call[key] = data[key]
                if "retrievedSources" in data:
                    task.setdefault("retrievedSourceIds", [])
                    add_sources(run, task, data["retrievedSources"], "retrievedSourceIds")
                if status == "done":
                    call["resultCount"] = add_sources(run, task, data.get("sources", []))
                elif status == "error":
                    call["error"] = data["error"]
                search["status"] = (
                    "running" if any(item["status"] == "running" for item in calls)
                    else "done" if any(item["status"] == "done" for item in calls)
                    else "error"
                )
            else:
                if not record_step(state["agent"], status):
                    return
                if status == "done":
                    task["summary"] = summary_text(data["summary"])
                    add_sources(run, task, data.get("sources", []))
                    if "selectedSources" in data:
                        task["selectedSourceIds"] = []
                        add_sources(run, task, data["selectedSources"], "selectedSourceIds")
                    if "searchEndReason" in data:
                        state["agent"]["searchEndReason"] = data["searchEndReason"]
                        if data["searchEndReason"] == "timeout" and search["status"] == "running":
                            record_step(search, "error", {"error": "Hết thời gian của nhánh."})
                            for call in calls:
                                if call["status"] == "running":
                                    record_step(call, "error", {"error": "Hết thời gian của nhánh."})
                    if not calls:
                        search["status"] = "skipped"
                elif status == "error":
                    state["agent"]["error"] = data["error"]
        else:
            step = snapshot["aggregation"] if stage == "aggregation" else snapshot["stages"][stage]
            if not record_step(step, status, data if isinstance(data, dict) else None):
                return
            if status == "running":
                snapshot["activeStage"] = stage
            if stage == "plan" and status == "done":
                for task in data:
                    run["tasks"].append({
                        "id": task["agent_id"], "question": task["sub_query"],
                        "englishQuestion": task["english_query"], "role": task["role"],
                        "topic": "Đang phân loại", "summary": "", "sourceIds": [],
                    })
                    snapshot["tasks"][task["agent_id"]] = {
                        "agent": {"status": "waiting", "elapsed": None},
                        "search": {"status": "skipped" if run["mode"] == "demo" else "waiting", "elapsed": None, "calls": []},
                    }
            if stage == "classify" and status == "done":
                for task, classified in zip(run["tasks"], data):
                    task["topic"] = classified["topic"]

        completed = sum(state["status"] in ("done", "skipped") for state in snapshot["stages"].values())
        snapshot["progress"] = int(completed / len(STAGES) * 100)
        snapshot["revision"] = snapshot.get("revision", 0) + 1
        save_run(run)

    def on_progress(stage, status, data=None):
        with write_lock:
            if stop is not None and stop.is_set():
                raise asyncio.CancelledError
            record(stage, status, data)

    return on_progress


def rename_run(run, title):
    revision = run["snapshot"].get("revision", 0) + 1
    run["title"] = run["report"]["title"] = title
    run["snapshot"]["revision"] = revision
    save_run(run)
    if execution := active_runs.get(run["id"]):
        current = execution.run
        current["title"] = current["report"]["title"] = title
        current["snapshot"]["revision"] = revision
    return run


def finish_cancellation(run):
    snapshot = run["snapshot"]

    def stop_step(step):
        if step["status"] == "running":
            record_step(step, "cancelled")
        elif step["status"] == "waiting":
            record_step(step, "skipped")

    for step in snapshot["stages"].values():
        stop_step(step)
    if snapshot.get("aggregation"):
        stop_step(snapshot["aggregation"])
    for state in snapshot["tasks"].values():
        if state["agent"]["status"] == "running":
            state["agent"]["searchEndReason"] = "cancelled"
        stop_step(state["agent"])
        stop_step(state["search"])
        for call in state["search"].get("calls", []):
            stop_step(call)
    snapshot.update({
        "status": "cancelled", "activeStage": None,
        "endedAt": time.time_ns() // 1_000_000,
        "revision": snapshot.get("revision", 0) + 1,
    })
    save_run(run)


def request_cancellation(run):
    snapshot = run["snapshot"]
    if snapshot["status"] != "running":
        return run
    snapshot.update({
        "status": "cancelling", "cancelRequestedAt": time.time_ns() // 1_000_000,
        "revision": snapshot.get("revision", 0) + 1,
    })
    save_run(run)
    if execution := active_runs.get(run["id"]):
        execution.stop.set()
        execution.task.cancel()
    else:
        finish_cancellation(run)
    return run


def fail_run(run, message):
    snapshot = run["snapshot"]
    snapshot["status"] = "error"
    snapshot["endedAt"] = time.time_ns() // 1_000_000
    run["error"] = message
    stage = snapshot["activeStage"]
    step = snapshot.get("aggregation") if stage == "aggregation" else snapshot["stages"].get(stage)
    if step:
        record_step(step, "error")
    for state in snapshot["tasks"].values():
        if state["agent"]["status"] == "running":
            record_step(state["agent"], "error", {"error": "Nhánh bị gián đoạn khi phiên kết thúc."})
        search = state["search"]
        if search["status"] == "running":
            record_step(search, "error")
            for call in search.get("calls", []):
                if call["status"] == "running":
                    record_step(call, "error", {"error": "Phiên kết thúc khi công cụ đang xử lý."})
    snapshot["revision"] = snapshot.get("revision", 0) + 1


async def execute_research(run):
    run_id = run["id"]
    stop = Event()
    with write_lock:
        run = store.get_run(run_id)
        if run is None or run["snapshot"]["status"] != "running":
            return
        active_runs[run_id] = ActiveRun(run, asyncio.current_task(), stop)
    on_progress = progress_callback(run, stop)
    markdown = None
    failure = None
    # Một nơi bắt lỗi ở biên tác vụ nền: endpoint vẫn trả được trạng thái lỗi cho UI.
    try:
        if run["mode"] == "demo":
            markdown = await run_demo(run["query"], on_progress)
        else:
            pipeline = build_research_pipeline(on_progress, write_draft=False, stop=stop)
            markdown = await pipeline.ainvoke(run["query"], config={"recursion_limit": 60})
        if not isinstance(markdown, str) or not markdown.strip():
            raise ValueError("Pipeline không trả nội dung báo cáo.")
    except asyncio.CancelledError:
        if not stop.is_set():
            raise
    except Exception as error:
        stage = run["snapshot"]["activeStage"]
        logger.warning("Phiên %s thất bại tại %s: %s", run["id"], stage, type(error).__name__)
        step = stage or "khởi tạo"
        if isinstance(error, APITimeoutError):
            failure = (
                f"Model phản hồi quá thời gian ở bước {step}. "
                "Hãy kiểm tra nhà cung cấp hoặc điều chỉnh LLM_TIMEOUT_SECONDS trong .env rồi thử lại."
            )
        else:
            failure = f"Lỗi {type(error).__name__} tại bước {step}. Kiểm tra cấu hình API và thử lại."
    finally:
        with write_lock:
            active_runs.pop(run_id, None)
            stopped = stop.is_set()
            stop.set()  # Late worker callbacks cannot write after terminal status.
            if stopped:
                finish_cancellation(store.get_run(run_id))
            elif failure:
                fail_run(run, failure)
                save_run(run)
            elif markdown:
                try:
                    report = make_report(run["title"], markdown, run["report"]["sources"])
                    REPORTS_DIR.mkdir(parents=True, exist_ok=True)
                    (REPORTS_DIR / f"{run_id}.md").write_text(markdown, encoding="utf-8", newline="")
                except OSError:
                    fail_run(run, "Không thể lưu báo cáo. Kiểm tra thư mục dữ liệu rồi chạy lại.")
                else:
                    run["markdown"] = markdown
                    run["report"] = report
                    snapshot = run["snapshot"]
                    record_step(snapshot["stages"]["report"], "done")
                    snapshot.update({
                        "status": "done", "activeStage": None, "progress": 100,
                        "endedAt": time.time_ns() // 1_000_000, "revision": snapshot["revision"] + 1,
                    })
                save_run(run)
