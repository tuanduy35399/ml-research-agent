import { apiRequest } from './api';
import type { MLOverview, PredictionResult, RunMode } from '../types';

export const mlService = {
  overview() {
    return apiRequest<MLOverview>('/api/ml/overview');
  },
  predict(question: string, mode: RunMode) {
    return apiRequest<PredictionResult>('/api/ml/predict', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ questions: [question], mode }),
    });
  },
  sample() {
    return apiRequest<PredictionResult>('/api/ml/sample');
  },
};
