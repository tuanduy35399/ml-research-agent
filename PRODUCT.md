# ML Research Agent

## Platform

Ứng dụng web React và FastAPI phục vụ đồ án. Hỗ trợ desktop và bố cục màn hình hẹp; chạy local, không yêu cầu đăng nhập hay database.

## Product

Người dùng nhập một yêu cầu nghiên cứu, xem các câu hỏi con và tiến độ Agent, đọc báo cáo có nguồn và tải Markdown. ML Dashboard trình bày kết quả thực nghiệm đã xuất từ Colab, tách rõ test với validation.

## Source of truth

`agent_service/src/pipeline.py` giữ luồng RunnableLambda: LLM lập kế hoạch, chuẩn bị nhiệm vụ, Jina embedding, SVM phân loại, tối đa hai Deep Agent nghiên cứu song song, gộp kết quả và Research Lead viết báo cáo. Mỗi nhánh giữ câu hỏi cụ thể và nhận hướng dẫn ưu tiên nguồn theo nhãn.

`ML/ml_results/` chứa model SVM, cấu hình Jina v5 classification 1.024 chiều, vector train/validation/test, số lượng từng lớp và kết quả đánh giá. SVM Accuracy test 64,40%, Macro-F1 test 63,20%; chưa có artifact ANN.

## Experience commitments

Dùng tiếng Việt cho thao tác, giữ tên điều hướng English hiện có. Theo dõi cùng mã phiên trong Research, Workflow và Reports. Lịch sử lưu phía backend. Demo ghi rõ không gọi API và không giả nguồn web; số liệu ML và dự đoán mẫu đã embedding sử dụng artifact thật. Các API key chỉ ở backend.
