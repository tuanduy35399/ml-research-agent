import { apiRequest } from './api';
import type { MLOverview, PredictionResult, RunMode } from '../types';

export const mlService = {
  overview() {
    return apiRequest<MLOverview>('/api/ml/overview', { signal: AbortSignal.timeout(15000) });
  },
  predict(question: string, mode: RunMode, signal: AbortSignal) {
    return apiRequest<PredictionResult>('/api/ml/predict', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ questions: [question], mode }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(mode === 'live' ? 120000 : 15000)]),
    });
  },
  sample(signal: AbortSignal) {
    return apiRequest<PredictionResult>('/api/ml/sample', {
      signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
    });
  },
};
