# ml-research-agent

Trợ lý nghiên cứu đa lĩnh vực: LLM tách câu hỏi, mô hình ML phân loại chủ đề, tác vụ nghiên cứu tìm web bằng Tavily và LLM tổng hợp báo cáo có nguồn.

## Phần ML

[Notebook huấn luyện](ML/Pipeline_Train_Embedding_ML.ipynb) thực hiện lần lượt:

1. Lấy mẫu cân bằng từ Yahoo Answers Topics, ghép `question_title` và `question_content`, bỏ rỗng/trùng; không dùng `best_answer` làm đặc trưng.
2. Tách validation từ train chính thức; lấy test riêng từ test chính thức, loại câu trùng giữa các tập.
3. Gọi **`jina-embeddings-v5-text-small`** qua Jina Embeddings API theo template `requests.post`, với `task="classification"`, `normalized=True`, `dimensions=1024`.
4. Train SVM tuyến tính, Random Forest và ANN nhỏ trên cùng vector; chọn mô hình theo validation Macro-F1 rồi so sánh trên test.
5. Lưu mô hình, cấu hình embedding, vector, bảng đánh giá và confusion matrix trong `ML/artifacts/`.

Jina chỉ tạo vector, còn sklearn học cách chuyển vector thành một trong 10 nhãn chủ đề. Không fine-tune Jina và không dùng dataset làm kho kiến thức để viết báo cáo.

## Cách chạy

### Google Colab (chỉ cần upload notebook)

1. Mở [Google Colab](https://colab.research.google.com/), chọn **Upload notebook** và tải file `ML/Pipeline_Train_Embedding_ML.ipynb` lên. Notebook đã chứa đủ hàm và tự cài thư viện; không cần upload các file Python hoặc clone repo.
2. Dùng runtime CPU. Thêm Secret `JINA_API_KEY` và cho notebook truy cập, hoặc nhập key vào ô ẩn khi chạy cell API key.
3. Chạy lần lượt các cell. Nên thử `TRAIN_PER_TOPIC=20`, `TEST_PER_TOPIC=5` trước, rồi tăng lên `1000` và `200` khi làm thực nghiệm.
4. Chạy cell cuối để tải `ml_results.zip`. Giải nén các file vào `ML/artifacts/` của dự án local để dùng mô hình trong agent.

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

## Đầu ra để tích hợp agent

[Module dự đoán](ML/topic_classifier.py) dùng lại đúng tiền xử lý và cấu hình embedding đã lưu:

```python
from dotenv import load_dotenv
from ML.topic_classifier import TopicClassifier

load_dotenv()
classifier = TopicClassifier()  # Khởi tạo một lần sau khi notebook đã lưu model.
results = classifier.classify_topics([
    "Why do lithium-ion batteries degrade?",
    "How does an operating system manage laptop battery usage?",
])
# Mỗi phần tử: {"question": câu hỏi gốc đầu vào, "topic_id": số nhãn, "topic": tên chủ đề}
```

Chèn bước này sau khi LLM tách câu hỏi, trước khi chạy các tác vụ nghiên cứu. Vì tập train là tiếng Anh, bước LLM nên tạo câu hỏi tiếng Anh và giữ yêu cầu gốc tiếng Việt trong trạng thái của hệ thống. Chất lượng phân loại tiếng Việt cần được đánh giá riêng. Bộ phân loại hiện luôn chọn một trong 10 nhãn; chưa tự phát hiện chủ đề ngoài phạm vi.

`agent_service/src/` hiện có luồng tách câu hỏi → tìm web → tổng hợp, **chưa tích hợp ML**, dịch câu hỏi và chính sách tìm kiếm theo nhãn. Phần thay đổi hiện tại chuẩn bị notebook và module ML để nối vào luồng đó.

Tài liệu: [dataset Yahoo Answers Topics](https://huggingface.co/datasets/community-datasets/yahoo_answers_topics), [model Jina](https://jina.ai/models/jina-embeddings-v5-text-small/), [đặc tả Embeddings API](https://api.jina.ai/openapi.json).
