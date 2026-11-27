# ML Research Agent

Trợ lý nghiên cứu đa lĩnh vực: người dùng nhập câu hỏi → LLM tách câu hỏi và dịch sang tiếng Anh → Jina tạo embedding → SVM phân loại chủ đề → tối đa hai Deep Agent tìm web bằng Tavily → tổng hợp báo cáo Markdown có nguồn.

## Chạy sản phẩm

Dùng Python **3.12** và Node.js **22.12 trở lên**. `uv` đọc phiên bản Python từ `.python-version`. Backend ghim scikit-learn **1.6.1**, cùng phiên bản đã dùng để lưu model trên Colab.

```bash
uv sync
npm --prefix frontend ci
npm --prefix frontend run build
uv run uvicorn agent_service.src.api:app --host 127.0.0.1 --port 8000
```

Mở **http://127.0.0.1:8000/**. FastAPI phục vụ cả giao diện đã build và HTTP API; tài liệu tương tác ở **http://127.0.0.1:8000/docs**.

Mặc định chọn **Demo · không cần API** trên thanh đầu trang. Bạn có thể tạo phiên, xem tiến độ/workflow, đọc báo cáo, tải Markdown và tải lại trang để xem lịch sử. Demo phân loại bằng từ khóa, không gọi LLM/Jina/Tavily và không giả nguồn web.

ML Dashboard đọc số liệu thật trong `ML/ml_results/`. Nút **Thử SVM với mẫu đã embedding** dùng vector Jina đã lưu và model SVM thật, không cần API key. Kết quả test hiện có: SVM Accuracy **64,40%**, Macro-F1 **63,20%**; Random Forest Accuracy **48,95%**, Macro-F1 **48,18%**. ANN chưa có kết quả nên không hiển thị chỉ số.

Khi phát triển frontend, mở thêm terminal chạy:

```bash
npm --prefix frontend run dev
```

Vite chạy tại **http://127.0.0.1:5173/** và chuyển `/api` về FastAPI ở cổng 8000. Backend có thể dùng `--reload` khi đang sửa Python.

## Điền API để chạy thật

Tham khảo [.env.example](.env.example). Nếu đã có `.env`, bổ sung các biến cần thiết vào file đó:

```dotenv
MODEL_NAME=
OPENAI_API_KEY=
BASE_URL=
TAVILY_API_KEY=
JINA_API_KEY=
RESEARCH_MODE=demo
ML_RESULTS_DIR=ML/ml_results
```

`BASE_URL` dành cho nhà cung cấp tương thích OpenAI, có thể để trống nếu dùng OpenAI mặc định. Khi `BASE_URL` đang dùng trùng với `BASE_URL` trong `.env`, backend ưu tiên `OPENAI_API_KEY` của dự án cho endpoint đó. Không đưa key vào frontend. Sau khi điền key, khởi động lại backend, tải lại trang và chọn **API thật** trên giao diện. Có thể đặt `RESEARCH_MODE=live` để mặc định dùng chế độ này.

`LLM_TIMEOUT_SECONDS` đặt thời gian chờ mỗi lần gọi model (mặc định 180 giây). `LLM_MAX_RETRIES` đặt số lần SDK tự thử lại (mặc định 1).

Luồng thật giữ cách lắp `RunnableLambda` của dự án ban đầu. Jina và SVM chạy theo lô câu hỏi tiếng Anh. Nhãn SVM định hướng cách ưu tiên nguồn; Agent vẫn nhận nguyên câu hỏi. Research Lead tổng hợp từ tóm tắt và ghi chú ảo. Workflow tách số request Tavily, kết quả thô, URL duy nhất, nguồn được Agent chọn và nguồn xuất hiện trong báo cáo.

Ngân sách tìm kiếm đặt tập trung trong `SearchLimits` của `agent_service/src/settings.py`. Mặc định có tối đa 3 câu hỏi con, 2 Agent song song, 5 request Tavily mỗi Agent và 15 request cả phiên, tính cả retry. Mỗi request lấy tối đa 5 kết quả, chờ 15 giây và thử lại tối đa một lần. Mỗi Agent có 75 giây. Agent có thể kết thúc khi đủ bằng chứng hoặc khi hai truy vấn liên tiếp không bổ sung nguồn hữu ích. Các Agent dùng chung kết quả của truy vấn tương đương trong một phiên.

## Các endpoint

| Method | Endpoint | Mục đích |
| --- | --- | --- |
| GET | `/api/health` | Trạng thái backend, model và tên key còn thiếu; không trả giá trị key |
| POST | `/api/research` | Tạo phiên với `{ "query": "...", "mode": "demo" }`; trả 202 và mã phiên. Có thể gửi thêm `requestId` là UUID để gửi lại cùng một yêu cầu sau khi mất kết nối. |
| GET | `/api/research` | Lịch sử, trạng thái các bước, các nhánh và báo cáo |
| GET | `/api/research/{id}` | Xem một phiên |
| POST | `/api/research/{id}/cancel` | Yêu cầu dừng, giữ kết quả đã lưu; gọi lặp trả trạng thái hiện tại |
| PATCH | `/api/research/{id}` | Đổi tên hiển thị với `{ "title": "..." }` |
| DELETE | `/api/research/{id}` | Xóa dữ liệu và báo cáo của phiên đã kết thúc |
| POST | `/api/research/delete` | Xóa các phiên đã kết thúc theo `{ "ids": ["…"] }` |
| GET | `/api/research/{id}/report` | Tải Markdown; trả 409 khi chưa hoàn thành |
| GET | `/api/reports` | Các phiên đã có báo cáo |
| GET | `/api/ml/overview` | Cấu hình embedding, phân bố nhãn, chỉ số validation/test và classification report |
| GET | `/api/ml/confusion-matrix.png` | Ma trận nhầm lẫn SVM đã xuất từ Colab |
| GET | `/api/ml/sample` | Dự đoán bằng SVM thật trên mẫu có vector đã lưu |
| POST | `/api/ml/predict` | `{ "questions": ["..."], "mode": "demo" }`; live dùng Jina và SVM |

Phiên và Markdown được lưu trong `agent_service/data/`. Giao diện lấy tiến độ mỗi giây khi còn phiên đang chạy hoặc đang dừng. Một lần dừng ngăn pipeline lập lịch bước mới; lời gọi đã gửi có thể vẫn chạy và tính phí phía nhà cung cấp. Chạy lại tạo ID mới. Phiên đang chạy khi server khởi động lại được đánh dấu lỗi; phiên đã yêu cầu dừng được đánh dấu đã dừng. Cơ chế tác vụ nền dùng một tiến trình FastAPI. Phạm vi lịch sử là kho dữ liệu của ứng dụng local.

Agent Workflow dùng cùng dữ liệu phiên cho Sơ đồ và Timeline. Một thao tác công cụ có thể dùng cache hoặc kết thúc trước khi gửi đến Tavily. Các phiên cũ chỉ hiện metric đã ghi. Báo cáo của ứng dụng được ghi theo ID khi hoàn thành. Bản nháp cũ và bản nháp tạo từ CLI nằm trong `reports/drafts/` và không có ID phiên để gắn với yêu cầu xóa.

## Những file cần đọc khi báo cáo

| File | Trách nhiệm |
| --- | --- |
| `agent_service/src/api.py` | Validation đầu vào và các endpoint |
| `agent_service/src/pipeline.py` | Lắp pipeline gốc và thêm bước ML/thông báo tiến độ |
| `agent_service/src/phases.py` | Chuẩn bị nhiệm vụ, tạo/chạy Agent, gộp kết quả, lấy báo cáo |
| `agent_service/src/tools.py` | Gọi Tavily và lưu báo cáo |
| `agent_service/src/research_service.py` | Chuyển tiến độ pipeline sang dữ liệu phiên, lưu kết quả và báo lỗi tác vụ |
| `agent_service/src/ml_service.py` | Đọc kết quả Colab và dùng model đã lưu |
| `agent_service/src/store.py` | Lưu/đọc phiên bằng JSON |
| `agent_service/src/demo.py` | Chạy demo không dùng nhà cung cấp API |
| `frontend/src/services/` | Gọi backend và tải báo cáo |
| `frontend/src/state/useWorkspace.ts` | Lịch sử, tạo phiên và cập nhật tiến độ |

Chạy riêng pipeline thật ở terminal:

```bash
uv run python -m agent_service.src.pipeline
```

## Kiểm tra

```bash
uv run pytest -q
npm --prefix frontend run typecheck
npm --prefix frontend run lint
npm --prefix frontend run build
```

Test dùng model/vector thật đã xuất để đối chiếu Accuracy. Luồng live được kiểm tra bằng LLM, Jina và Tavily giả lập; Deep Agents, bộ phân loại, các bước pipeline, lưu phiên và tải báo cáo vẫn chạy thật. Cần điền key và kiểm tra thêm nhà cung cấp thực tế trước khi báo cáo kết quả tìm kiếm thật.

## Phần ML

[Notebook huấn luyện](ML/Pipeline_Train_Embedding_ML.ipynb) thực hiện lần lượt:

1. Lấy mẫu cân bằng từ Yahoo Answers Topics, ghép `question_title` và `question_content`, bỏ rỗng/trùng; không dùng `best_answer` làm đặc trưng.
2. Tách validation từ train chính thức; lấy test riêng từ test chính thức, loại câu trùng giữa các tập.
3. Gọi **`jina-embeddings-v5-text-small`** qua Jina Embeddings API theo template `requests.post`, với `task="classification"`, `normalized=True`, `dimensions=1024`.
4. Train SVM tuyến tính, Random Forest và ANN nhỏ trên cùng vector; chọn mô hình theo validation Macro-F1 rồi so sánh trên test.
5. Lưu mô hình, cấu hình embedding, vector, bảng đánh giá và confusion matrix trong `ML/artifacts/`.

Jina chỉ tạo vector, còn sklearn học cách chuyển vector thành một trong 10 nhãn chủ đề. Không fine-tune Jina và không dùng dataset làm kho kiến thức để viết báo cáo.

## Chạy notebook huấn luyện

### Google Colab (chỉ cần upload notebook)

1. Mở [Google Colab](https://colab.research.google.com/), chọn **Upload notebook** và tải file `ML/Pipeline_Train_Embedding_ML.ipynb` lên. Notebook đã chứa đủ hàm và tự cài thư viện; không cần upload các file Python hoặc clone repo.
2. Dùng runtime CPU. Thêm Secret `JINA_API_KEY` và cho notebook truy cập, hoặc nhập key vào ô ẩn khi chạy cell API key.
3. Chạy lần lượt các cell. Nên thử `TRAIN_PER_TOPIC=20`, `TEST_PER_TOPIC=5` trước, rồi tăng lên `1000` và `200` khi làm thực nghiệm.
4. Chạy cell cuối để tải `ml_results.zip`. Giải nén kết quả cần triển khai vào `ML/ml_results/` của dự án local để backend đọc.

Mặc định kết quả nằm trong máy ảo Colab. Đổi `USE_GOOGLE_DRIVE=True` ở cell import để giữ cả cache và kết quả trong `MyDrive/ml-research-agent/ML/artifacts/` qua nhiều phiên. ZIP chứa vector đầy đủ và kết quả, không chứa cache từng batch hoặc API key.

### Máy local

Cài thư viện ML vào môi trường Python dùng làm kernel notebook:

```bash
python -m pip install -r ML/requirements.txt
```

Nếu đang dùng môi trường `.venv` của dự án với `uv`:

```bash
uv pip install --python .venv/bin/python -r ML/requirements.txt
```

Thêm dòng dưới vào `.env` ở gốc dự án, theo [file mẫu](ML/.env.example). Notebook tự nạp file này. Không thay hoặc xóa các key LLM/Tavily đang có.

```dotenv
JINA_API_KEY=your_jina_api_key_here
```

Mở notebook, chọn đúng kernel và chạy lần lượt các cell. Chạy thử với `TRAIN_PER_TOPIC=20`, `TEST_PER_TOPIC=5` trước; khi chạy ổn, dùng mặc định `1000` và `200` để làm thực nghiệm. Mặc định có 8.000 mẫu train, 2.000 validation và 2.000 test; số liệu chất lượng chỉ có sau khi chạy thật.

Vector từng batch được lưu trong `ML/artifacts/embedding_cache/`; chạy lại cùng nội dung/cấu hình và `BATCH_SIZE` sẽ dùng cache. Mặc định nghỉ 5 giây trước mỗi request (`REQUEST_INTERVAL`), timeout 120 giây (`REQUEST_TIMEOUT`). HTTP 429 và 500/502/503/504 tự thử lại tối đa 5 lần, chờ 30 → 60 → 120 giây hoặc lâu hơn theo `Retry-After`. HTTP 401/403 báo lỗi ngay để kiểm tra key/hạn mức. Gọi API sử dụng token của tài khoản Jina.

Nếu đang chạy bản cũ trên Colab và bị 429, cập nhật cell định nghĩa hàm, cell cấu hình và cell embedding rồi chạy lại ba cell đó. Giữ nguyên runtime, dữ liệu, `BATCH_SIZE` và thư mục cache để tiếp tục phần chưa xong. Nếu vẫn thường xuyên bị giới hạn, tăng `REQUEST_INTERVAL` lên 10 giây.

Muốn thử lại tham số sklearn, chạy lại bước train và đánh giá trên các vector đã lưu, không cần gọi Jina lại. Đổi model/task/số chiều cần tạo vector và train lại. Cache không lưu API key. Vì dùng API quản lý bởi nhà cung cấp, phiên bản nội bộ của model không được ghim như một snapshot chạy local.


Tài liệu: [Yahoo Answers Topics](https://huggingface.co/datasets/community-datasets/yahoo_answers_topics), [Jina v5 text small](https://jina.ai/models/jina-embeddings-v5-text-small/).
