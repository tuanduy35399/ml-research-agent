# Hệ thống nghiên cứu chuyên sâu đa tác tử kết hợp ML

Ứng dụng nhận câu hỏi nghiên cứu, dùng LLM tách thành các câu hỏi con, gọi Jina để tạo embedding, dùng SVM dự đoán chủ đề, rồi điều phối các Research Agent tìm nguồn web qua Tavily. Research Lead tổng hợp kết quả thành báo cáo Markdown kèm nguồn.

## Ảnh giao diện

### Trang nghiên cứu chính

![Giao diện trang nghiên cứu](docs/images/research.png)

### Agent Workflow

*Sơ đồ Agent Workflow*

![Sơ đồ Agent Workflow](docs/images/workflow1.png)

*Danh sách tasks*

![Danh sách tasks](docs/images/workflow2.png)

*Theo dõi câu trả lời của các Sub Agent*

![Theo dõi câu trả lời của các Sub Agent](docs/images/workflow3.png)

### ML Dashboard

*Dashboard kết quả học máy*

![Dashboard kết quả học máy](docs/images/ml-dashboard.png)

*Kiểm tra kết qủa dự đoán của ML*

![Kiểm tra kết qủa dự đoán của ML](docs/images/test_predict.png)

### Báo cáo nghiên cứu

*Báo cáo nghiên cứu và nguồn tham khảo*

![Báo cáo nghiên cứu và nguồn tham khảo](docs/images/report.png)

## Công nghệ

- **Frontend:** React, TypeScript, Vite.
- **Backend:** Python 3.12, FastAPI.
- **Agent:** LangChain, Deep Agents và Tavily Search.
- **Phân loại:** Jina Embeddings v5 Text Small và SVM của scikit-learn.
- **Lưu phiên:** JSON cục bộ; báo cáo xuất Markdown.

## Sơ đồ  kiến trúc

*Sơ đồ mô tả giai đoạn huấn luyện mô hình*

![Sơ đồ mô tả giai đoạn huấn luyện mô hình](docs/images/train_model_phase.png)

*Sơ đồ kiến trúc hệ thống multi-agent*

![Sơ đồ kiến trúc hệ thống multi-agent](docs/images/architecture_chart.png)

## Cài đặt và cấu hình

Yêu cầu Python **3.12**, Node.js **22.12 trở lên** và `uv`.

1. Cài dependencies:

   ```bash
   uv sync
   npm --prefix frontend ci
   ```

2. Tạo `.env` từ file mẫu:

   ```bash
   cp .env.example .env
   ```

3. Điền các giá trị sau trong `.env`:

   ```dotenv
   MODEL_NAME=ten-model-chat
   OPENAI_API_KEY=...
   BASE_URL=
   TAVILY_API_KEY=...
   JINA_API_KEY=...
   ```

   `BASE_URL` để trống khi dùng OpenAI mặc định; nếu dùng dịch vụ tương thích OpenAI thì điền URL của dịch vụ đó. Không đưa API key vào frontend hoặc commit file `.env`.

4. Đảm bảo thư mục `ML/ml_results/` có các kết quả thực nghiệm và model đã xuất từ notebook, bao gồm `topic_classifier.joblib`, `experiment_config.json`, các file metric, `classification_report.txt`, `confusion_matrix.png`, `test.csv` và `embeddings.npz`.

LLM mặc định chờ tối đa **180 giây** mỗi lần gọi và tự thử lại **1 lần**. Có thể điều chỉnh bằng `LLM_TIMEOUT_SECONDS` và `LLM_MAX_RETRIES` trong `.env`. Backend kiểm tra key và model khi nhận yêu cầu. Nếu cấu hình chưa đủ, API trả lỗi rõ ràng thay vì tạo phiên giả.

## Chạy ứng dụng

### Một server cho toàn ứng dụng

```bash
npm --prefix frontend run build
uv run uvicorn agent_service.src.api:app --host 127.0.0.1 --port 8000
```

Mở http://127.0.0.1:8000/. Tài liệu API ở http://127.0.0.1:8000/docs.

### Phát triển frontend

Terminal thứ nhất:

```bash
uv run uvicorn agent_service.src.api:app --host 127.0.0.1 --port 8000 --reload
```

Terminal thứ hai:

```bash
npm --prefix frontend run dev
```

Mở http://127.0.0.1:5173/. Vite chuyển tiếp request `/api` đến FastAPI.

## Luồng xử lý

1. Người dùng gửi câu hỏi nghiên cứu.
2. LLM lập kế hoạch, tách câu hỏi thành tối đa ba nhánh và chuẩn bị bản tiếng Anh để phân loại.
3. Jina tạo embedding theo batch; SVM dự đoán chủ đề cho từng nhánh.
4. Tối đa hai Research Agent chạy song song, tìm kiếm web bằng Tavily và lưu ghi chú cùng URL nguồn.
5. Research Lead đối chiếu kết quả, tổng hợp báo cáo tiếng Việt và trả về Markdown có nguồn tham khảo.
6. Backend lưu trạng thái phiên dạng JSON để giao diện theo dõi tiến độ, mở lại lịch sử và tải báo cáo.

Nhãn ML giúp chọn chính sách tìm kiếm và ưu tiên nguồn. Agent vẫn nhận câu hỏi gốc để truy vấn đúng ngữ cảnh. Dataset Yahoo Answers Topics dùng để huấn luyện bộ phân loại, không dùng như kho tri thức để viết báo cáo.

## Endpoint chính

| Method | Endpoint | Chức năng |
| --- | --- | --- |
| `GET` | `/api/health` | Trạng thái API, model và các key còn thiếu |
| `POST` | `/api/research` | Tạo phiên nghiên cứu; body gồm `query` và `requestId` tùy chọn |
| `GET` | `/api/research` | Danh sách phiên và tiến độ |
| `GET` | `/api/research/{id}` | Chi tiết một phiên |
| `POST` | `/api/research/{id}/cancel` | Dừng phiên đang chạy |
| `PATCH` | `/api/research/{id}` | Đổi tên phiên bằng `title` |
| `DELETE` | `/api/research/{id}` | Xóa phiên đã kết thúc và báo cáo liên quan |
| `POST` | `/api/research/delete` | Xóa nhiều phiên đã kết thúc bằng danh sách `ids` |
| `GET` | `/api/research/{id}/report` | Tải Markdown của phiên hoàn thành |
| `GET` | `/api/reports` | Danh sách báo cáo đã hoàn thành |
| `GET` | `/api/ml/overview` | Cấu hình embedding, phân bố dataset và chỉ số đánh giá |
| `GET` | `/api/ml/confusion-matrix.png` | Ma trận nhầm lẫn của SVM |
| `GET` | `/api/ml/sample` | Chạy SVM trên mẫu test có embedding đã lưu |
| `POST` | `/api/ml/predict` | Tạo embedding cho câu hỏi mới bằng Jina và dự đoán bằng SVM |

Ví dụ tạo phiên:

```json
{
  "query": "Phân tích ảnh hưởng của AI đến giáo dục đại học",
  "requestId": "uuid-tuy-chon-de-gui-lai-cung-yeu-cau"
}
```

## Giới hạn tìm kiếm

Ngân sách được cấu hình trong `SearchLimits` ở `agent_service/src/settings.py`: tối đa 3 câu hỏi con, 2 Agent song song, 5 request Tavily mỗi Agent và 15 request toàn phiên, tính cả retry. Mỗi request lấy tối đa 5 kết quả và chờ tối đa 15 giây. Mỗi Agent có giới hạn 75 giây. Các Agent có thể dùng lại kết quả của truy vấn tương đương trong cùng phiên.

## Kết quả ML

Notebook [ML/Pipeline_Train_Embedding_ML.ipynb](ML/Pipeline_Train_Embedding_ML.ipynb) dùng Yahoo Answers Topics, tạo vector bằng `jina-embeddings-v5-text-small` với `task="classification"`, `normalized=True`, `dimensions=1024`, rồi so sánh SVM, Random Forest và ANN. Model được chọn theo Macro-F1 trên validation; test được giữ riêng để báo cáo kết quả. Số liệu hiện trong dashboard được đọc từ `ML/ml_results/`.

Jina chỉ tạo embedding; mô hình sklearn học cách phân loại thành 10 chủ đề. Notebook có thể chạy trên Google Colab hoặc local. Hướng dẫn thiết lập API key, resume embedding qua cache và xuất artifacts nằm trong notebook.

## Cấu trúc chính

| Đường dẫn | Vai trò |
| --- | --- |
| `agent_service/src/api.py` | Endpoint và kiểm tra đầu vào/cấu hình |
| `agent_service/src/pipeline.py` | Lắp pipeline LLM, embedding, phân loại và Agent |
| `agent_service/src/phases.py` | Lập kế hoạch, chạy Agent và tổng hợp |
| `agent_service/src/tools.py` | Tìm kiếm Tavily và tạo báo cáo |
| `agent_service/src/research_service.py` | Tiến độ, lưu phiên và xử lý lỗi nền |
| `agent_service/src/ml_service.py` | Đọc artifacts và dự đoán bằng SVM |
| `agent_service/src/store.py` | Lưu phiên bằng JSON |
| `frontend/src/` | Giao diện Research, Workflow, ML Dashboard và Reports |
| `ML/Pipeline_Train_Embedding_ML.ipynb` | Notebook tiền xử lý, embedding, huấn luyện và đánh giá |

Phiên và báo cáo được lưu trong `agent_service/data/`. Ứng dụng chạy tác vụ nền trong một tiến trình FastAPI; nếu server tắt giữa phiên, phiên đang chạy sẽ được đánh dấu lỗi để người dùng có thể chạy lại. Hủy phiên sẽ dừng lập lịch bước mới, nhưng request đã gửi tới nhà cung cấp có thể vẫn hoàn tất.

## Kiểm tra

```bash
uv run pytest -q
npm --prefix frontend run typecheck
npm --prefix frontend run lint
npm --prefix frontend run build
```

Các test dùng provider giả lập để không gọi API bên ngoài. Chúng kiểm tra luồng pipeline, API, lưu phiên, SVM và artifacts cục bộ; cần chạy thử với key thật để xác nhận cấu hình và phản hồi của nhà cung cấp.

Tài liệu: [Yahoo Answers Topics](https://huggingface.co/datasets/community-datasets/yahoo_answers_topics), [Jina Embeddings v5 Text Small](https://jina.ai/models/jina-embeddings-v5-text-small/).
