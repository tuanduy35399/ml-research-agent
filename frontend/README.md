# ML Research Agent frontend

React + TypeScript, Vite, Tailwind CSS, Lucide và Markdown renderer. Giữ giao diện Ocean Blue trong [DESIGN.md](../DESIGN.md).

## Chạy local

Backend cần chạy trước, từ thư mục gốc dự án:

```bash
uv sync
uv run uvicorn agent_service.src.api:app --host 127.0.0.1 --port 8000
```

Mở terminal thứ hai tại gốc dự án:

```bash
npm --prefix frontend ci
npm --prefix frontend run dev
```

Mở http://127.0.0.1:5173/. Vite proxy `/api` về FastAPI, API key không đi vào trình duyệt.

Để chạy bằng một server, build rồi khởi động lại FastAPI và mở http://127.0.0.1:8000/:

```bash
npm --prefix frontend run build
```

`standalone.html` vẫn được tạo khi build, nhưng ứng dụng cần HTTP API; mở trực tiếp bằng `file://` không chạy được luồng nghiên cứu.

## Các luồng chính

- **Research:** gửi câu hỏi đến backend, theo dõi tiến độ và trạng thái từng nhánh. Chế độ demo không gọi dịch vụ bên ngoài; chế độ thật yêu cầu key trong `.env` của backend.
- **Agent Workflow:** dùng trạng thái cùng phiên nghiên cứu. Có cả góc nhìn thực thi và giải thích các bước Python.
- **ML Dashboard:** đọc số liệu Colab, ma trận SVM và thử phân loại. Nút mẫu đã embedding chạy SVM thật không cần Jina key. Dự đoán demo dùng từ khóa và được ghi nhãn rõ ràng.
- **Reports:** đọc Markdown, xem nguồn, tìm trong lịch sử, sao chép và tải báo cáo qua endpoint.

Lịch sử lưu tại backend bằng JSON, nên refresh vẫn giữ phiên. Frontend không dùng bộ đếm thời gian giả để quyết định tác vụ đã hoàn thành.

## Kiểm tra

```bash
npm --prefix frontend run typecheck
npm --prefix frontend run lint
npm --prefix frontend run build
```

Các service HTTP nằm trong `src/services/`, kiểu dữ liệu trong `src/types.ts`, và việc cập nhật trạng thái trong `src/state/useWorkspace.ts`. Danh sách endpoint, cấu hình key và hướng dẫn Python ở [README dự án](../README.md).
