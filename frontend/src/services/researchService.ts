import { apiRequest } from './api';
import type { Health, ResearchRun, StageId, RunMode } from '../types';

export const stages: { id: StageId; title: string; detail: string }[] = [
  { id: 'plan', title: 'Phân tích yêu cầu', detail: 'Lập kế hoạch và tách câu hỏi' },
  { id: 'embedding', title: 'Tạo embedding', detail: 'Chuyển câu hỏi tiếng Anh thành vector Jina' },
  { id: 'classify', title: 'Phân loại chủ đề', detail: 'SVM dự đoán một trong 10 chủ đề' },
  { id: 'agents', title: 'Nghiên cứu theo nhánh', detail: 'Tối đa hai Agent chạy song song' },
  { id: 'report', title: 'Tổng hợp báo cáo', detail: 'Kết hợp phát hiện và nguồn tham khảo' },
];

export const researchService = {
  health() {
    return apiRequest<Health>('/api/health');
  },
  list(signal?: AbortSignal) {
    return apiRequest<ResearchRun[]>('/api/research', { signal });
  },
  start(query: string, mode: RunMode) {
    return apiRequest<ResearchRun>('/api/research', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, mode }),
    });
  },
};
