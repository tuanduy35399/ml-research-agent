"""Nhãn Yahoo và cách ưu tiên nguồn cho từng chủ đề."""

TOPIC_NAMES = [
    "Society & Culture", "Science & Mathematics", "Health", "Education & Reference",
    "Computers & Internet", "Sports", "Business & Finance", "Entertainment & Music",
    "Family & Relationships", "Politics & Government",
]

SEARCH_POLICIES = {
    "Society & Culture": "Ưu tiên nghiên cứu xã hội, bảo tàng và tổ chức văn hóa; phân biệt sự kiện với ý kiến.",
    "Science & Mathematics": "Ưu tiên bài nghiên cứu gốc, trường đại học và tổ chức khoa học; giải thích phương pháp.",
    "Health": "Ưu tiên WHO, cơ quan y tế và nghiên cứu y khoa; không chẩn đoán hoặc kê đơn cho cá nhân.",
    "Education & Reference": "Ưu tiên cơ sở giáo dục, tài liệu tham khảo và nghiên cứu giáo dục.",
    "Computers & Internet": "Ưu tiên tài liệu chính thức, đặc tả và tài liệu kỹ thuật của nhà cung cấp.",
    "Sports": "Ưu tiên liên đoàn, ban tổ chức và bảng kết quả chính thức; ghi rõ thời điểm.",
    "Business & Finance": "Ưu tiên báo cáo gốc, cơ quan thống kê và báo cáo doanh nghiệp; ghi thời điểm của số liệu.",
    "Entertainment & Music": "Ưu tiên trang nghệ sĩ, nhà phát hành và đơn vị tổ chức; phân biệt thông báo với tin đồn.",
    "Family & Relationships": "Ưu tiên nghiên cứu tâm lý và tổ chức tư vấn; trình bày bối cảnh và giới hạn.",
    "Politics & Government": "Ưu tiên văn bản gốc và cổng thông tin cơ quan nhà nước; ghi rõ quốc gia và thời điểm.",
}
