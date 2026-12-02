export const trainingStages = [
  { id: 'dataset', title: 'Dataset', description: 'Thu thập các câu hỏi có nhãn chủ đề.', input: 'Câu hỏi từ nguồn đã xác định.', output: 'Tập câu hỏi và nhãn gốc.' },
  { id: 'prepare', title: 'Làm sạch dữ liệu', description: 'Chuẩn hóa nhãn, xử lý dữ liệu thiếu và loại bản trùng trước khi chia tập.', input: 'Câu hỏi và nhãn gốc.', output: 'Tập câu hỏi đã làm sạch.' },
  { id: 'split', title: 'Chia tập dữ liệu', description: 'Train dùng để huấn luyện. Validation dùng để điều chỉnh tham số và chọn mô hình. Test được giữ riêng cho đánh giá cuối.', input: 'Tập câu hỏi đã làm sạch.', output: 'Ba tập Train, Validation và Test.' },
  { id: 'embed', title: 'Embedding', description: 'Dùng Jina để chuyển câu hỏi thành vector và lưu lại cho các lần huấn luyện sau.', input: 'Văn bản trong từng tập.', output: 'Vector và nhãn trong embeddings.npz, cấu hình trong embedding_config.json.' },
  { id: 'train', title: 'Huấn luyện từ vector đã lưu', description: 'Nạp lại vector đã lưu và dùng tập Train để huấn luyện. Bộ kết quả hiện có gồm SVM và Random Forest.', input: 'embeddings.npz và embedding_config.json từ bước 4.', output: 'Các mô hình ứng viên.' },
  { id: 'select', title: 'Chọn mô hình bằng Validation', description: 'So sánh ứng viên theo Macro-F1 trên tập Validation để chọn mô hình.', input: 'Các mô hình ứng viên và tập Validation.', output: 'Mô hình cùng cấu hình được chọn để kiểm thử.' },
  { id: 'evaluate', title: 'Đánh giá trên Test', description: 'Đánh giá cuối trên phần dữ liệu giữ riêng sau khi chốt mô hình.', input: 'Mô hình đã chọn và tập Test.', output: 'Chỉ số, ma trận nhầm lẫn và phân tích lỗi.' },
  { id: 'deploy', title: 'Triển khai mô hình đã chọn', description: 'Đưa mô hình đã đánh giá vào luồng nghiên cứu để gắn nhãn và hỗ trợ điều phối Agent.', input: 'Mô hình được chọn, bộ nhãn và cấu hình embedding.', output: 'Nhãn chủ đề cho bước điều phối Agent.' },
] as const;
