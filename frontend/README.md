# ML Research Agent frontend

Giao diện React + TypeScript, Vite, Tailwind CSS và Lucide. Workflow dùng SVG tương tác. Dashboard có pipeline huấn luyện, biểu đồ phân bố dữ liệu và bảng chỉ số. Quy tắc màu, chữ và bố cục nằm trong [Design System Ocean Blue](../DESIGN.md).

## Chạy trên máy local

Từ thư mục gốc repository, dùng Node.js 22.12+ (hoặc Node.js 24) và npm.

```powershell
cd frontend
npm ci
npm run dev
```

Mở `http://127.0.0.1:5173/`. Nếu Vite chọn cổng khác, dùng địa chỉ hiển thị trong terminal.

```powershell
npm run lint
npm run typecheck
npm run build
npm run preview
```

Build cũng tạo `dist/standalone.html`. Có thể mở tệp này trực tiếp trong trình duyệt để trình diễn khi không dùng được máy chủ local. Khả năng lưu phiên và sao chép nội dung phụ thuộc chính sách của trình duyệt đối với tệp local.

## Trình diễn

1. Trong **Research**, chọn **Tác động của AI** rồi **Bắt đầu nghiên cứu**.
2. Mở **Xem workflow** trong phiên để theo dõi các node. Chuyển giữa **Luồng mô phỏng** và **Luồng trong mã**. Chọn node trên sơ đồ hoặc trong menu chi tiết.
3. Quay lại phiên, mở từng câu hỏi để xem trạng thái, kết quả và nguồn minh họa. Khi hoàn thành, chọn **Đọc báo cáo** hoặc **Tải Markdown**. Mục lục đi đến các phần nội dung và trích dẫn đưa focus tới nguồn. Có thể sao chép báo cáo.
4. Trong **ML Dashboard**, chọn từng bước của pipeline dự kiến để xem đầu vào, đầu ra. Chọn ANN để xem trạng thái Training Curve và dùng **Điền ví dụ** ở Prediction Playground để thử gắn nhãn bằng từ khóa.

Phiên mô phỏng, nguồn và dữ liệu minh họa được lưu cục bộ trong trình duyệt. Với câu hỏi tùy chỉnh, báo cáo trả về đề cương kiểm chứng. Để kiểm tra phục hồi sau lỗi, mở `http://127.0.0.1:5173/?simulateError=search` rồi bắt đầu phiên. **Chạy lại** tạo phiên mới với cùng câu hỏi và không kích hoạt lỗi mô phỏng.

## Mã nguồn và hướng tích hợp

| Nơi triển khai | Vai trò |
| --- | --- |
| `src/data/` | Câu hỏi gợi ý, kịch bản nghiên cứu và dữ liệu ML minh họa |
| `src/types.ts` | Hợp đồng dữ liệu phiên, nhiệm vụ, tiến độ và báo cáo |
| `src/services/` | Mô phỏng tiến độ, gắn nhãn, định dạng Markdown |
| `src/state/` | Điều hướng, lịch sử và đồng hồ phiên |
| `src/components/` | App Shell và bốn màn hình |

`src/pipeline.py` triển khai lập kế hoạch có cấu trúc, phân công theo vai trò, chạy tối đa hai Deep Agent cùng lúc, tìm trên Tavily, gộp phát hiện và dùng Research Lead để tạo báo cáo. Module `src/llm.py` cấu hình nhà cung cấp từ `MODEL_NAME` và `BASE_URL`. README đề cập Jina Embeddings và phân loại ML. Trong snapshot mã được khảo sát, chưa có bước Jina/ML, tập dữ liệu, model đã huấn luyện, số liệu đánh giá, roadmap hay HTTP API. Các tệp trong `reports/` là đầu ra cục bộ của pipeline Python. Giao diện hiện dùng báo cáo ví dụ riêng.

Khi có API, nối state phiên với mã phiên do backend cấp, chuyển trạng thái từng Agent/Tool và thời gian xử lý thành `ResearchSnapshot`, rồi đưa báo cáo Markdown và nguồn thật vào giao diện. Cung cấp dataset metadata, phiên bản embedding, kết quả đánh giá và khả năng trả độ tin cậy qua API riêng cho ML Dashboard. Giữ khóa truy cập ở phía backend.
