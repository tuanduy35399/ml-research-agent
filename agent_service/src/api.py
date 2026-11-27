"""HTTP API: nhận yêu cầu, theo dõi phiên, đọc báo cáo và xem kết quả ML."""

import asyncio
import os
from contextlib import asynccontextmanager
from typing import Literal
from uuid import UUID

import requests
from fastapi import BackgroundTasks, FastAPI, HTTPException, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, field_validator

from . import ml_service, store
from .research_service import execute_research, fail_run, finish_cancellation, rename_run, request_cancellation
from .settings import DEFAULT_MODE, PROJECT_DIR, REPORTS_DIR, RESULTS_DIR, missing_api_keys


class ResearchRequest(BaseModel):
    query: str = Field(min_length=8, max_length=1200)
    mode: Literal["demo", "live"] = "demo"
    requestId: UUID | None = None

    @field_validator("query", mode="before")
    @classmethod
    def trim_query(cls, value):
        return value.strip() if isinstance(value, str) else value


class PredictionRequest(BaseModel):
    questions: list[str] = Field(min_length=1, max_length=5)
    mode: Literal["demo", "live"] = "demo"

    @field_validator("questions")
    @classmethod
    def validate_questions(cls, questions):
        if any(not question.strip() or len(question) > 1200 for question in questions):
            raise ValueError("Mỗi câu hỏi phải có từ 1 đến 1200 ký tự.")
        return [question.strip() for question in questions]


class RenameRequest(BaseModel):
    title: str = Field(min_length=1, max_length=100)

    @field_validator("title", mode="before")
    @classmethod
    def normalize_title(cls, value):
        return " ".join(value.split()) if isinstance(value, str) else value


class DeleteRequest(BaseModel):
    ids: list[UUID] = Field(min_length=1)


@asynccontextmanager
async def lifespan(app):
    # Tác vụ nền không tự chạy tiếp sau khi server tắt. Ghi rõ để UI cho chạy lại.
    for run in store.list_runs():
        status = run["snapshot"]["status"]
        if status == "cancelling":
            finish_cancellation(run)
        elif status == "running":
            fail_run(run, "Server đã khởi động lại khi phiên đang chạy. Hãy tạo lại phiên với cùng câu hỏi.")
            store.save_run(run)
    yield


app = FastAPI(title="ML Research Agent API", version="1.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_methods=["GET", "POST", "PATCH", "DELETE"], allow_headers=["Content-Type"],
)


@app.exception_handler(requests.RequestException)
async def upstream_error(request, error):
    status = error.response.status_code if error.response is not None else None
    message = f"Jina API chưa phản hồi thành công (HTTP {status})." if status else "Không kết nối được Jina API."
    return JSONResponse(status_code=502, content={"detail": message + " Kiểm tra key, mạng và hạn mức rồi thử lại."})


def require_model():
    if not (RESULTS_DIR / "topic_classifier.joblib").exists():
        raise HTTPException(503, "Chưa có topic_classifier.joblib trong thư mục kết quả ML.")


def require_run(run_id):
    run = store.get_run(str(run_id))
    if run is None:
        raise HTTPException(404, "Không tìm thấy phiên nghiên cứu.")
    return run


@app.get("/api/health")
def health():
    missing = missing_api_keys()
    return {
        "status": "ok", "defaultMode": DEFAULT_MODE,
        "liveReady": not missing and (RESULTS_DIR / "topic_classifier.joblib").exists(),
        "missingKeys": missing,
        "modelReady": (RESULTS_DIR / "topic_classifier.joblib").exists(),
    }


@app.get("/api/research")
def list_research():
    return store.list_runs()


@app.post("/api/research", status_code=202)
def start_research(body: ResearchRequest, background_tasks: BackgroundTasks):
    with store.write_lock:
        if body.requestId and (existing := store.get_run(str(body.requestId))):
            if (existing["query"], existing["mode"]) != (body.query, body.mode):
                raise HTTPException(409, "Mã yêu cầu đã được dùng cho câu hỏi khác.")
            return existing
        if body.requestId and store.was_deleted(body.requestId):
            raise HTTPException(409, "Phiên của yêu cầu này đã bị xóa.")
        if body.mode == "live":
            missing = missing_api_keys()
            if missing:
                raise HTTPException(503, "Chưa cấu hình: " + ", ".join(missing))
            require_model()
        run = store.create_run(body.query, body.mode, body.requestId)
    background_tasks.add_task(execute_research, run)
    return run


@app.get("/api/research/{run_id}")
def research_detail(run_id: UUID):
    return require_run(run_id)


@app.post("/api/research/{run_id}/cancel")
async def cancel_research(run_id: UUID):
    with store.write_lock:
        return request_cancellation(require_run(run_id))


@app.patch("/api/research/{run_id}")
def rename_research(run_id: UUID, body: RenameRequest):
    with store.write_lock:
        return rename_run(require_run(run_id), body.title)


def delete_sessions(ids):
    ids = list(dict.fromkeys(ids))
    with store.write_lock:
        runs = [require_run(run_id) for run_id in ids]
        if any(run["snapshot"]["status"] not in ("done", "error", "cancelled") for run in runs):
            raise HTTPException(409, "Hãy dừng phiên đang thực thi và chờ phiên kết thúc trước khi xóa.")
        for run_id in ids:
            store.delete_run(run_id, REPORTS_DIR)
    return {"deletedIds": ids}


@app.delete("/api/research/{run_id}")
def delete_research(run_id: UUID):
    return delete_sessions([run_id])


@app.post("/api/research/delete")
def delete_research_batch(body: DeleteRequest):
    return delete_sessions(body.ids)


@app.get("/api/research/{run_id}/report")
def download_report(run_id: UUID):
    with store.write_lock:
        run = require_run(run_id)
        if run["snapshot"]["status"] != "done":
            raise HTTPException(409, "Báo cáo chưa hoàn thành.")
        markdown = run.get("markdown") or (REPORTS_DIR / f"{run_id}.md").read_text(encoding="utf-8")
    return Response(markdown, media_type="text/markdown", headers={
        "Content-Disposition": f'attachment; filename="bao-cao-{run_id}.md"'
    })


@app.get("/api/reports")
def list_reports():
    return [run for run in store.list_runs() if run["snapshot"]["status"] == "done"]


@app.get("/api/ml/overview")
def ml_overview():
    if not (RESULTS_DIR / "experiment_config.json").exists():
        raise HTTPException(503, "Chưa có kết quả thực nghiệm ML.")
    return ml_service.get_overview()


@app.get("/api/ml/confusion-matrix.png")
def confusion_matrix():
    path = RESULTS_DIR / "confusion_matrix.png"
    if not path.exists():
        raise HTTPException(404, "Chưa có ảnh ma trận nhầm lẫn.")
    return FileResponse(path, media_type="image/png")


@app.get("/api/ml/sample")
def saved_prediction():
    require_model()
    return ml_service.predict_saved_sample()


@app.post("/api/ml/predict")
async def predict(body: PredictionRequest):
    if body.mode == "live":
        if not (os.getenv("JINA_API_KEY") or os.getenv("JINA_AI_API_TOKEN")):
            raise HTTPException(503, "Chưa cấu hình JINA_API_KEY. Chọn demo hoặc dùng mẫu đã embedding.")
        require_model()
    return await asyncio.to_thread(ml_service.classify_questions, body.questions, body.mode)


# Sau npm run build, cùng FastAPI phục vụ cả giao diện lẫn endpoint.
frontend_dist = PROJECT_DIR / "frontend" / "dist"
if frontend_dist.exists():
    app.mount("/", StaticFiles(directory=frontend_dist, html=True), name="frontend")
