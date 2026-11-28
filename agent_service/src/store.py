"""Lưu phiên bằng JSON để refresh trình duyệt vẫn xem lại được, chưa cần database."""

import json
import time
from threading import RLock
from uuid import UUID, uuid4

from .settings import RUNS_DIR

STAGES = ["plan", "embedding", "classify", "agents", "report"]
write_lock = RLock()


def run_path(run_id):
    return RUNS_DIR / f"{UUID(str(run_id))}.json"


def save_run(run):
    RUNS_DIR.mkdir(parents=True, exist_ok=True)
    path = run_path(run["id"])
    # Ghi file tạm rồi đổi tên, tránh endpoint đọc trúng JSON đang ghi dở.
    with write_lock:
        temporary = path.with_suffix(".tmp")
        temporary.write_text(json.dumps(run, ensure_ascii=False, indent=2), encoding="utf-8")
        temporary.replace(path)


def summary_text(content):
    if isinstance(content, list):
        return "\n".join(
            block["text"] for block in content
            if isinstance(block, dict) and isinstance(block.get("text"), str)
        )
    return content if isinstance(content, str) else ""


def read_run(path):
    run = json.loads(path.read_text(encoding="utf-8"))
    for task in run["tasks"]:
        task["summary"] = summary_text(task.get("summary"))
    return run


def list_runs():
    RUNS_DIR.mkdir(parents=True, exist_ok=True)
    with write_lock:
        runs = [read_run(path) for path in RUNS_DIR.glob("*.json")]
    # Ẩn các phiên demo cũ khỏi giao diện, vẫn giữ file để tránh xóa dữ liệu người dùng.
    runs = [run for run in runs if run.get("mode") != "demo"]
    return sorted(runs, key=lambda run: run["startedAt"], reverse=True)


def get_run(run_id):
    with write_lock:
        try:
            run = read_run(run_path(run_id))
        except FileNotFoundError:
            return None
        return None if run.get("mode") == "demo" else run


def was_deleted(run_id):
    return run_path(run_id).with_suffix(".deleted").exists()


def delete_run(run_id, reports_dir):
    path = run_path(run_id)
    # Empty receipt preserves request-id idempotency after the data is removed.
    try:
        path.with_suffix(".deleted").touch(exist_ok=False)
    except FileExistsError:
        pass
    (reports_dir / f"{path.stem}.md").unlink(missing_ok=True)
    path.unlink()


def create_run(query, run_id=None):
    title = " ".join(query.split())
    if len(title) > 76:
        prefix = title[:75]
        space = prefix.rfind(" ")
        title = (prefix[:space] if space > 52 else prefix) + "…"
    run = {
        "id": str(run_id or uuid4()), "query": query, "title": title,
        "startedAt": int(time.time() * 1000),
        "tasks": [], "report": {"title": title, "sections": [], "sources": []},
        "markdown": "", "error": None,
        "snapshot": {
            "status": "running", "activeStage": "plan", "progress": 0, "revision": 0,
            "stages": {stage: {"status": "waiting", "elapsed": None} for stage in STAGES},
            "tasks": {},
            "aggregation": {"status": "waiting", "elapsed": None},
        },
    }
    save_run(run)
    return run
