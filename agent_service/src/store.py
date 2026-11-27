"""Lưu phiên bằng JSON để refresh trình duyệt vẫn xem lại được, chưa cần database."""

import json
import time
from threading import Lock
from uuid import uuid4

from .settings import RUNS_DIR

STAGES = ["plan", "embedding", "classify", "agents", "report"]
write_lock = Lock()


def save_run(run):
    RUNS_DIR.mkdir(parents=True, exist_ok=True)
    path = RUNS_DIR / f"{run['id']}.json"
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
    runs = []
    for path in RUNS_DIR.glob("*.json"):
        runs.append(read_run(path))
    return sorted(runs, key=lambda run: run["startedAt"], reverse=True)


def get_run(run_id):
    path = RUNS_DIR / f"{run_id}.json"
    if not path.exists():
        return None
    return read_run(path)


def create_run(query, mode, run_id=None):
    run = {
        "id": str(run_id or uuid4()), "query": query, "title": query,
        "startedAt": int(time.time() * 1000), "mode": mode,
        "tasks": [], "report": {"title": query, "sections": [], "sources": []},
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
