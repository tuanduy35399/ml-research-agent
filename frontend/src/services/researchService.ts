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
    return apiRequest<Health>('/api/health', { signal: AbortSignal.timeout(15000) });
  },
  list(signal?: AbortSignal) {
    const timeout = AbortSignal.timeout(15000);
    return apiRequest<ResearchRun[]>('/api/research', { signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
  },
  start(query: string, mode: RunMode, requestId?: string) {
    return apiRequest<ResearchRun>('/api/research', {
      method: 'POST',
      signal: AbortSignal.timeout(15000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, mode, requestId }),
    });
  },
  get(id: string) {
    return apiRequest<ResearchRun>(`/api/research/${id}`, { signal: AbortSignal.timeout(15000) });
  },
  cancel(id: string) {
    return apiRequest<ResearchRun>(`/api/research/${id}/cancel`, { method: 'POST', signal: AbortSignal.timeout(15000) });
  },
  rename(id: string, title: string) {
    return apiRequest<ResearchRun>(`/api/research/${id}`, {
      method: 'PATCH',
      signal: AbortSignal.timeout(15000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title }),
    });
  },
  delete(ids: string[]) {
    if (ids.length === 1) return apiRequest<{ deletedIds: string[] }>(`/api/research/${ids[0]}`, {
      method: 'DELETE',
      signal: AbortSignal.timeout(15000),
    });
    return apiRequest<{ deletedIds: string[] }>('/api/research/delete', {
      method: 'POST',
      signal: AbortSignal.timeout(15000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids }),
    });
  },
};
