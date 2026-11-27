import type { ResearchTask, Source } from '../types';

export const suggestions = [
  { title: 'Tác động của AI', detail: 'Giáo dục, y tế và kinh tế', query: 'Phân tích tác động của trí tuệ nhân tạo đối với giáo dục, y tế và kinh tế.', icon: 'network' },
  { title: 'Ứng dụng AI Agent', detail: 'Chăm sóc khách hàng cho SME', query: 'Đánh giá tính khả thi khi triển khai AI Agent chăm sóc khách hàng cho doanh nghiệp vừa và nhỏ.', icon: 'agent' },
  { title: 'Việc làm AI Engineer', detail: 'Kỹ năng và lộ trình nghề nghiệp', query: 'Tìm hiểu những kỹ năng cần có và triển vọng nghề nghiệp của AI Engineer tại Việt Nam.', icon: 'career' },
] as const;

export const sources: Source[] = [
  { id: 'unesco', publisher: 'UNESCO', title: 'Giáo dục và công nghệ', url: 'https://www.unesco.org/' },
  { id: 'who', publisher: 'WHO', title: 'Sức khỏe và công nghệ số', url: 'https://www.who.int/' },
  { id: 'oecd', publisher: 'OECD', title: 'Kinh tế số và lực lượng lao động', url: 'https://www.oecd.org/' },
  { id: 'nist', publisher: 'NIST', title: 'Quản trị rủi ro công nghệ', url: 'https://www.nist.gov/' },
  { id: 'ilo', publisher: 'ILO', title: 'Kỹ năng và thị trường lao động', url: 'https://www.ilo.org/' },
];

export const exampleTasks: ResearchTask[][] = [
  [
    { id: 'sub_agent_1', topic: 'Giáo dục', role: 'Chuyên gia công nghệ giáo dục', question: 'AI thay đổi cách học, thiết kế bài giảng và đánh giá người học như thế nào?', summary: 'Có thể đánh giá AI qua hai ứng dụng cụ thể là phản hồi cá nhân hóa và hỗ trợ soạn bài. Khi thử nghiệm, cần theo dõi cả chất lượng phản hồi và thời gian giáo viên dành để kiểm tra đầu ra.', sourceIds: ['unesco'] },
    { id: 'sub_agent_2', topic: 'Y tế', role: 'Chuyên gia y tế số', question: 'AI có thể hỗ trợ quy trình y tế ở đâu và cần kiểm soát sai số như thế nào?', summary: 'Một thử nghiệm có thể tập trung vào khâu phân loại hồ sơ để bác sĩ xem xét. Nên đánh giá sai số theo nhóm bệnh nhân và đo thời gian xử lý cùng với chất lượng đầu ra.', sourceIds: ['who'] },
    { id: 'sub_agent_3', topic: 'Kinh tế', role: 'Chuyên gia kinh tế số', question: 'AI ảnh hưởng thế nào đến năng suất lao động và nhu cầu kỹ năng?', summary: 'Nên đo tác động theo từng nhiệm vụ, chẳng hạn thời gian xử lý hồ sơ và tỷ lệ phải làm lại. Cách đo này giúp xác định những nhiệm vụ cần đào tạo hoặc thay đổi cách tổ chức công việc.', sourceIds: ['oecd', 'ilo'] },
  ],
  [
    { id: 'sub_agent_1', topic: 'Công nghệ', role: 'Kiến trúc sư giải pháp AI', question: 'Doanh nghiệp nhỏ có thể triển khai AI Agent ở những bước nào trong quy trình hỗ trợ khách hàng?', summary: 'Chọn một nhóm yêu cầu lặp lại, viết quy tắc chuyển tiếp sang nhân viên và đo tỷ lệ xử lý thành công trong một đợt thử có kiểm soát.', sourceIds: ['nist'] },
    { id: 'sub_agent_2', topic: 'Kinh tế', role: 'Chuyên gia chi phí vận hành', question: 'Những khoản chi phí nào quyết định tính khả thi của AI Agent đối với doanh nghiệp nhỏ?', summary: 'Lập bảng chi phí theo số lượt hỗ trợ, thời gian tích hợp và công sức kiểm tra câu trả lời. Dùng cùng một khoảng thời gian để so sánh với quy trình hiện tại.', sourceIds: ['oecd'] },
  ],
  [
    { id: 'sub_agent_1', topic: 'Công nghệ', role: 'Kỹ sư AI ứng dụng', question: 'Những nhóm kỹ năng nào cần có trong lộ trình học AI Engineer?', summary: 'Chia lộ trình thành nền tảng Python và dữ liệu, đánh giá mô hình, sau đó là triển khai một ứng dụng có kiểm thử.', sourceIds: ['nist'] },
    { id: 'sub_agent_2', topic: 'Kinh tế', role: 'Chuyên gia thị trường lao động', question: 'Có thể đối chiếu kỹ năng AI Engineer với nhu cầu tuyển dụng bằng những dữ liệu nào?', summary: 'Thu thập tin tuyển dụng theo một khoảng thời gian, mã hóa yêu cầu theo nhóm kỹ năng và tách các cấp độ kinh nghiệm khi so sánh.', sourceIds: ['ilo', 'oecd'] },
  ],
];
