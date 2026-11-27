export const dataset = {
  name: 'Bộ câu hỏi phân loại chủ đề (minh họa)',
  distribution: [
    { label: 'Công nghệ', count: 36 },
    { label: 'Giáo dục', count: 28 },
    { label: 'Kinh tế', count: 24 },
    { label: 'Y tế', count: 20 },
    { label: 'Khác', count: 12 },
  ],
  splits: [{ label: 'Train', share: 70 }, { label: 'Validation', share: 15 }, { label: 'Test', share: 15 }],
};

export const topicKeywords = [
  { label: 'Giáo dục', pattern: /giáo dục|học sinh|giáo viên|dạy học|trường học|education/u },
  { label: 'Y tế', pattern: /y tế|bệnh nhân|bác sĩ|bệnh viện|sức khỏe|health/u },
  { label: 'Kinh tế', pattern: /kinh tế|năng suất|thị trường|lạm phát|econom|chi phí|doanh thu/u },
  { label: 'Công nghệ', pattern: /công nghệ|trí tuệ nhân tạo|\bai\b|mô hình|agent|phần mềm|machine learning/u },
];

export const models = [
  { name: 'SVM', description: 'Support Vector Machine' },
  { name: 'Random Forest', description: 'Tập hợp cây quyết định' },
  { name: 'ANN', description: 'Artificial Neural Network' },
] as const;

export const trainingStages = [
  { id: 'dataset', title: 'Dataset', description: 'Thu thập các câu hỏi có nhãn chủ đề.', input: 'Câu hỏi từ nguồn đã xác định.', output: 'Tập câu hỏi và nhãn gốc.' },
  { id: 'prepare', title: 'Chuẩn bị dữ liệu', description: 'Chuẩn hóa nhãn, xử lý dữ liệu thiếu và loại bản trùng trước khi chia tập.', input: 'Câu hỏi và nhãn gốc.', output: 'Tập câu hỏi đã làm sạch.' },
  { id: 'split', title: 'Chia tập dữ liệu', description: 'Train dùng để huấn luyện. Validation dùng để điều chỉnh tham số và chọn mô hình. Test được giữ riêng cho đánh giá cuối.', input: 'Tập câu hỏi đã làm sạch.', output: 'Ba tập Train, Validation và Test.' },
  { id: 'embed', title: 'Embedding', description: 'Chuyển mỗi câu hỏi thành vector để mô hình có thể xử lý.', input: 'Văn bản trong từng tập.', output: 'Vector đặc trưng và nhãn tương ứng.' },
  { id: 'train', title: 'Huấn luyện', description: 'Huấn luyện ba ứng viên dự kiến: SVM, Random Forest và ANN.', input: 'Vector và nhãn của tập Train.', output: 'Các mô hình ứng viên.' },
  { id: 'select', title: 'Chọn mô hình', description: 'So sánh ứng viên trên tập Validation để điều chỉnh tham số và chọn mô hình.', input: 'Các mô hình ứng viên và tập Validation.', output: 'Mô hình cùng cấu hình được chọn để kiểm thử.' },
  { id: 'evaluate', title: 'Đánh giá trên Test', description: 'Đánh giá cuối trên phần dữ liệu giữ riêng sau khi chốt mô hình.', input: 'Mô hình đã chọn và tập Test.', output: 'Chỉ số, ma trận nhầm lẫn và phân tích lỗi.' },
  { id: 'deploy', title: 'Triển khai', description: 'Đưa mô hình đã đánh giá vào luồng nghiên cứu để gắn nhãn và hỗ trợ điều phối Agent.', input: 'Mô hình được chọn, bộ nhãn và cấu hình embedding.', output: 'Nhãn chủ đề cho bước điều phối Agent.' },
] as const;
