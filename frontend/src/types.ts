export type Status = 'waiting' | 'running' | 'done' | 'error' | 'skipped' | 'cancelling' | 'cancelled';
export type StageId = 'plan' | 'embedding' | 'classify' | 'agents' | 'report';
export type RunMode = 'demo' | 'live';

export function isActive(status: Status) {
  return status === 'waiting' || status === 'running' || status === 'cancelling';
}

export interface Health {
  status: string;
  defaultMode: RunMode;
  liveReady: boolean;
  missingKeys: string[];
  modelReady: boolean;
}

export interface Source {
  id: string;
  publisher: string;
  title: string;
  url: string;
}

export interface ResearchTask {
  id: string;
  topic: string;
  question: string;
  englishQuestion?: string;
  role: string;
  summary: string;
  sourceIds: string[];
  retrievedSourceIds?: string[];
  selectedSourceIds?: string[];
}

export interface ReportSection {
  id: string;
  title: string;
  paragraphs: string[];
  sourceIds: string[];
}

export interface ResearchReport {
  title: string;
  sections: ReportSection[];
  sources: Source[];
}

export interface StepState {
  status: Status;
  elapsed: number | null;
  startedAt?: number;
  endedAt?: number;
  model?: string;
  dimensions?: number;
  batchSize?: number;
  preview?: number[];
  error?: string;
  searchEndReason?: string;
}

export interface SearchCall extends StepState {
  id: number;
  resultCount?: number;
  providerCalls?: number;
  rawResultCount?: number;
  uniqueResultCount?: number;
  newSessionResultCount?: number;
}

export interface ResearchSnapshot {
  status: Status;
  activeStage: StageId | 'aggregation' | null;
  progress: number;
  stages: Record<StageId, StepState>;
  tasks: Record<string, { agent: StepState; search: StepState & { calls?: SearchCall[] } }>;
  aggregation?: StepState;
  revision?: number;
  endedAt?: number;
  cancelRequestedAt?: number;
}

export interface ResearchRun {
  id: string;
  query: string;
  title: string;
  startedAt: number;
  mode: RunMode;
  tasks: ResearchTask[];
  report: ResearchReport;
  markdown: string;
  error: string | null;
  snapshot: ResearchSnapshot;
}

export interface MLMetric {
  name: string;
  accuracy: number;
  macroF1: number;
  trainSeconds: number;
  predictSeconds: number;
  validationMacroF1: number;
  selected: boolean;
}

export interface MLOverview {
  dataset: string;
  revision: string;
  embedding: { model: string; task: string; dimensions: number; normalized: boolean };
  selectedModel: string;
  distribution: { label: string; train: number; validation: number; test: number }[];
  metrics: MLMetric[];
  modelReady: boolean;
  confusionMatrixUrl: string;
  classificationReport: string;
}

export interface PredictionResult {
  mode: RunMode | 'saved_sample';
  model: string | null;
  predictions: {
    question: string;
    topic_id: number;
    topic: string;
    actual_topic?: string;
    vector: number[];
    search_policy: string;
  }[];
}
