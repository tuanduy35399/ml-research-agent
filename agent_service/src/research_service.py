"""Điều phối một phiên và chuyển tiến độ pipeline thành dữ liệu frontend cần."""

import logging
import time
from urllib.parse import urlparse

from openai import APITimeoutError

from .demo import run_demo
from .pipeline import build_research_pipeline
from .settings import REPORTS_DIR
from .store import STAGES, save_run

logger = logging.getLogger(__name__)


def make_report(title, markdown, sources):
    sections = []
    heading = "Nội dung"
    lines = []

    def add_section():
        text = "\n".join(lines).strip()
        if not text:
            return
        sections.append({
            "id": f"section-{len(sections) + 1}", "title": heading,
            "paragraphs": [text],
            "sourceIds": [source["id"] for source in sources if source["url"] in text],
        })

    for line in markdown.splitlines():
        if line.startswith("# "):
            continue
        if line.startswith("## "):
            add_section()
            heading = line[3:].strip()
            lines = []
        else:
            lines.append(line)
    add_section()
    return {"title": title, "sections": sections, "sources": sources}


def progress_callback(run):
    started = {}
    task_started = {}

    def on_progress(stage, status, data=None):
        snapshot = run["snapshot"]
        if snapshot["status"] == "error":
            return
        now = time.monotonic()

        if stage == "task":
            task_id = data["agent_id"]
            state = snapshot["tasks"][task_id]
            if status == "running":
                task_started[task_id] = now
                elapsed = 0
            else:
                elapsed = int((now - task_started[task_id]) * 1000)
                task = next(task for task in run["tasks"] if task["id"] == task_id)
                task["summary"] = data["summary"]
                for source in data.get("sources", []):
                    url = source.get("url", "")
                    if urlparse(url).scheme not in ("https", "http"):
                        continue
                    existing = next((item for item in run["report"]["sources"] if item["url"] == url), None)
                    if existing is None:
                        existing = {
                            "id": f"source-{len(run['report']['sources']) + 1}",
                            "publisher": urlparse(url).netloc.removeprefix("www."),
                            "title": source.get("title") or url,
                            "url": url,
                        }
                        run["report"]["sources"].append(existing)
                    if existing["id"] not in task["sourceIds"]:
                        task["sourceIds"].append(existing["id"])
            state["agent"] = {"status": status, "elapsed": elapsed}
            state["search"] = {"status": status, "elapsed": elapsed}
        else:
            if status == "running":
                started[stage] = now
                snapshot["activeStage"] = stage
            elapsed = int((now - started.get(stage, now)) * 1000)
            snapshot["stages"][stage] = {"status": status, "elapsed": elapsed}
            if stage == "plan" and status == "done":
                for task in data:
                    run["tasks"].append({
                        "id": task["agent_id"], "question": task["sub_query"],
                        "englishQuestion": task["english_query"], "role": task["role"],
                        "topic": "Đang phân loại", "summary": "", "sourceIds": [],
                    })
                    snapshot["tasks"][task["agent_id"]] = {
                        "agent": {"status": "waiting", "elapsed": None},
                        "search": {"status": "waiting", "elapsed": None},
                    }
            if stage == "classify" and status == "done":
                for task, classified in zip(run["tasks"], data):
                    task["topic"] = classified["topic"]

        completed = sum(state["status"] == "done" for state in snapshot["stages"].values())
        snapshot["progress"] = int(completed / len(STAGES) * 100)
        save_run(run)

    return on_progress


async def execute_research(run):
    on_progress = progress_callback(run)
    # Một nơi bắt lỗi ở biên tác vụ nền: endpoint vẫn trả được trạng thái lỗi cho UI.
    try:
        if run["mode"] == "demo":
            markdown = await run_demo(run["query"], on_progress)
        else:
            pipeline = build_research_pipeline(on_progress)
            markdown = await pipeline.ainvoke(run["query"], config={"recursion_limit": 60})
        if not isinstance(markdown, str) or not markdown.strip():
            raise ValueError("Pipeline không trả nội dung báo cáo.")
        run["markdown"] = markdown
        run["report"] = make_report(run["title"], markdown, run["report"]["sources"])
        REPORTS_DIR.mkdir(parents=True, exist_ok=True)
        (REPORTS_DIR / f"{run['id']}.md").write_text(markdown, encoding="utf-8", newline="")
        on_progress("report", "done")
        run["snapshot"]["status"] = "done"
        run["snapshot"]["activeStage"] = None
        run["snapshot"]["progress"] = 100
    except Exception as error:
        logger.exception("Phiên nghiên cứu %s thất bại", run["id"])
        stage = run["snapshot"]["activeStage"]
        if isinstance(error, APITimeoutError):
            run["error"] = (
                f"Model phản hồi quá thời gian ở bước {stage or 'khởi tạo'}. "
                "Hệ thống đã tự thử lại; hãy tăng LLM_TIMEOUT_SECONDS trong .env "
                "hoặc kiểm tra tốc độ và trạng thái nhà cung cấp model."
            )
        else:
            run["error"] = f"Lỗi {type(error).__name__} tại bước {stage or 'khởi tạo'}. Kiểm tra cấu hình API và thử lại."
        run["snapshot"]["status"] = "error"
        if stage:
            run["snapshot"]["stages"][stage]["status"] = "error"
        for state in run["snapshot"]["tasks"].values():
            for step in state.values():
                if step["status"] == "running":
                    step["status"] = "error"
    save_run(run)
