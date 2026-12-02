# Frontend

React + TypeScript + Vite. Giao diện gọi API backend; không chứa API key hoặc nhánh xử lý mô phỏng.

## Chạy local

Từ thư mục gốc dự án, chạy backend ở terminal thứ nhất:

```bash
uv sync
uv run uvicorn agent_service.src.api:app --host 127.0.0.1 --port 8000 --reload
```

Chạy Vite ở terminal thứ hai:

```bash
npm --prefix frontend ci
npm --prefix frontend run dev
```

Mở http://127.0.0.1:5173/. Vite proxy `/api` về FastAPI. Cấu hình nhà cung cấp trong `.env` tại thư mục gốc.

## Build để chạy một server

```bash
npm --prefix frontend run build
uv run uvicorn agent_service.src.api:app --host 127.0.0.1 --port 8000
```

Mở http://127.0.0.1:8000/. File `standalone.html` được tạo khi build nhưng ứng dụng cần backend HTTP, không mở trực tiếp bằng `file://`.

Workflow đọc giới hạn Tavily mỗi Agent và số nhánh chạy song song từ `agent_service/src/settings.py` lúc build. Build lại frontend khi đổi các giới hạn này.

## Các màn hình

- **Research:** gửi yêu cầu nghiên cứu, theo dõi các bước và nhánh Agent.
- **Agent Workflow:** xem mạng thực thi và chọn từng bước để kiểm tra chi tiết.
- **ML Dashboard:** xem dataset, embedding, đánh giá SVM và gọi Jina để phân loại câu hỏi. Mẫu đã embedding dùng vector thật đã lưu.
- **Reports:** đọc, tìm, sao chép và tải báo cáo Markdown có nguồn.

Lịch sử được backend lưu dạng JSON và giao diện tải lại từ API. Khi thiếu key hoặc model, màn hình hiển thị lỗi từ backend.

## Kiểm tra

```bash
npm --prefix frontend run typecheck
npm --prefix frontend run lint
npm --prefix frontend run build
```

Chi tiết cấu hình và endpoint nằm trong [README chính](../README.md).
