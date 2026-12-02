---
name: ML Research Agent — Ocean Blue
description: Không gian làm việc để đặt câu hỏi, quan sát các Agent và đọc báo cáo.
colors:
  primary: '#2196D3'
  primary-strong: '#087AB5'
  primary-hover: '#066A9E'
  primary-subtle: '#DDF2FC'
  background: '#F8FAFB'
  sidebar: '#EFF5F8'
  surface: '#FFFFFF'
  surface-soft: '#F0F6FA'
  text-primary: '#1E293B'
  text-secondary: '#64748B'
  muted: '#52657C'
  border: '#DFE7ED'
  border-control: '#7890A5'
  success: '#16A34A'
  success-ink: '#146C36'
  warning: '#D97706'
  warning-ink: '#A35306'
  error: '#DC2626'
  error-ink: '#B91C1C'
  llm-ink: '#5E5089'
  ml-ink: '#236A93'
typography:
  display:
    fontFamily: "Cambria, Georgia, serif"
    fontSize: 'clamp(38px, 4.5vw, 56px)'
    fontWeight: 400
    lineHeight: 1.12
    letterSpacing: '-0.032em'
  heading:
    fontFamily: 'Inter, Segoe UI, system-ui, sans-serif'
    fontSize: 'clamp(30px, 3.1vw, 42px)'
    fontWeight: 650
    lineHeight: 1.16
    letterSpacing: '-0.035em'
  body:
    fontFamily: 'Inter, Segoe UI, system-ui, sans-serif'
    fontSize: '15px'
    lineHeight: 1.55
  article:
    fontFamily: 'Inter, Segoe UI, system-ui, sans-serif'
    fontSize: '16px'
    lineHeight: 1.75
rounded:
  control: '8px'
  surface: '14px'
  composer: '16px'
spacing:
  gutter: 'clamp(24px, 3.3vw, 48px)'
components:
  button-primary:
    backgroundColor: '{colors.primary-strong}'
    textColor: '{colors.surface}'
    rounded: '{rounded.control}'
    padding: '8px 13px'
    height: '42px'
  button-primary-hover:
    backgroundColor: '{colors.primary-hover}'
  composer:
    backgroundColor: '{colors.surface}'
    rounded: '{rounded.composer}'
  active-navigation:
    backgroundColor: '{colors.primary-subtle}'
    textColor: '{colors.primary-hover}'
    rounded: '{rounded.control}'
---

## Overview

Workspace Ocean Blue cho sinh viên đặt câu hỏi, theo dõi từng Agent và đọc báo cáo. Người xem có thể chuyển giữa phiên nghiên cứu, sơ đồ thực thi và báo cáo. ML Dashboard trình bày dữ liệu đánh giá đã xuất từ Colab.

## Colors

Nền trắng và xanh xám nhạt tạo mặt đọc yên. Xanh biển dành cho hành động, tiến trình đang chạy, nhãn và biểu đồ. Chữ trắng trên nút chính dùng Primary Strong (4,71:1). Liên kết trên nền xanh nhạt dùng Primary Hover (5,10:1). Dùng Muted cho chữ phụ trên nền sidebar hoặc nền chọn. Trạng thái luôn có chữ hoặc icon nhận diện ngoài màu.

## Typography

Inter lưu cùng frontend, gồm tập ký tự Latin và tiếng Việt. Cambria dành cho tiêu đề câu hỏi và tiêu đề trong tài liệu. Báo cáo dùng thân bài 16 px với dòng cao 1,75 và rộng tối đa 67ch. Dùng chữ số tabular cho số liệu, monospace cho vector và mã phiên.

## Layout

Sidebar rộng 222 px, chuyển thành drawer ở 800 px. Ô nhập và gợi ý dùng chung lề trên Research. Workflow đặt bảng node bên phải khi đủ rộng và xuống dưới ở 1000 px. Các cột ML và thư viện báo cáo xếp chồng ở 880 px. Mục lục chuyển sang cột phải từ 1370 px. Bảng so sánh cuộn trong vùng bảng trên màn hình hẹp.

## Elevation & Depth

Dùng tương phản bề mặt và đường viền 1 px để phân tầng. Nền chấm giới hạn trong canvas sơ đồ. Bản báo cáo dùng khoảng trắng, phân cấp chữ và đường phân cách đầu/cuối tài liệu.

## Shapes

Bo 8 px cho control, 14 px cho panel đồ thị, 16 px cho composer. Dùng chung icon Lucide trong shell, sơ đồ và trạng thái.

## Components

- Composer có một hành động chính, gợi ý điền sẵn và thông báo lỗi cạnh ô nhập.
- Phiên nghiên cứu hiển thị các giai đoạn, trạng thái Agent, kết quả và nguồn đã truy xuất nếu có.
- Agent Workflow hiển thị năm giai đoạn gồm Đầu vào, Planning, Phân loại ML, Research Agents và Report Studio. Embedding và SVM là hai node riêng. Đường nét đứt từ Trained Model xuống SVM biểu thị quan hệ sử dụng artifact. Các nhánh xếp dọc theo số câu hỏi con và có ngân sách Tavily riêng. Panel chi tiết chỉ mở khi chọn bước.
- Lịch sử có menu ba chấm, tìm theo tên hoặc câu hỏi và chọn nhiều phiên để xóa. Hộp thoại xác nhận dành cho thao tác dừng và xóa.
- Pipeline ML dùng nút chọn giai đoạn và giải thích đầu vào, đầu ra. Phép đánh giá thiếu dữ liệu có hướng dẫn về dữ liệu cần thiết.
- Báo cáo có mục lục, trích dẫn lấy nét tới nguồn, tải Markdown và sao chép.

## Do's and Don'ts

- Đặt nhãn mô phỏng cạnh số liệu và nội dung minh họa. Luồng trong mã diễn giải cấu trúc Python.
- Giữ focus rõ, vùng bấm thao tác tối thiểu 24 px và giảm chuyển động theo cài đặt thiết bị.
- Điểm sáng thể hiện bước đang chạy hoặc sự kiện tổng hợp mới nhận được. Tôn trọng cài đặt giảm chuyển động.

