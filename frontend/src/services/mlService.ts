import { apiRequest } from './api';
import type { MLOverview, PredictionResult } from '../types';

export const mlService = {
  overview() {
    return apiRequest<MLOverview>('/api/ml/overview', { signal: AbortSignal.timeout(15000) });
  },
  predict(question: string, signal: AbortSignal) {
    return apiRequest<PredictionResult>('/api/ml/predict', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ questions: [question] }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(120000)]),
    });
  },
  sample(signal: AbortSignal) {
    return apiRequest<PredictionResult>('/api/ml/sample', {
      signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
    });
  },
};
