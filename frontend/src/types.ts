export type Status = 'waiting' | 'running' | 'done' | 'error';
export type StageId = 'plan' | 'embedding' | 'classify' | 'agents' | 'report';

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
  role: string;
  summary: string;
  sourceIds: string[];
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

export interface ResearchRun {
  id: string;
  query: string;
  title: string;
  startedAt: number;
  tasks: ResearchTask[];
  report: ResearchReport;
  simulateSearchError: boolean;
  isExample: boolean;
}

export interface StepState {
  status: Status;
  elapsed: number | null;
}

export interface ResearchSnapshot {
  status: Status;
  activeStage: StageId | null;
  progress: number;
  stages: Record<StageId, StepState>;
  tasks: Record<string, { agent: StepState; search: StepState }>;
}

export interface ResearchService {
  start(query: string, options?: { simulateSearchError?: boolean }): ResearchRun;
  snapshot(run: ResearchRun, now: number): ResearchSnapshot;
}
