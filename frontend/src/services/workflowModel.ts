import type { ResearchRun, SearchCall, Source, StepState } from '../types';

declare const __WORKFLOW_SEARCH_LIMIT__: number | null;
declare const __WORKFLOW_PARALLEL_AGENTS__: number | null;

type Kind = 'input' | 'llm' | 'data' | 'ml' | 'agent' | 'tool' | 'output';

export type WorkflowNode = {
  id: string;
  kind: Kind;
  title: string;
  role: string;
  state: StepState;
  input?: string;
  output?: string;
  summary?: string;
  predictions?: { agent: string; question: string; topic: string }[];
  sources?: Source[];
  calls?: SearchCall[];
  search?: ReturnType<typeof workflowMetrics>;
  searchLimit?: number;
  searchEndReason?: string;
  queued?: boolean;
  tool?: WorkflowNode;
};

const waiting: StepState = { status: 'waiting', elapsed: null };
const skipped: StepState = { status: 'skipped', elapsed: null };

export function workflowMetrics(run: ResearchRun, taskId?: string) {
  const { snapshot, report } = run;
  const tasks = taskId ? run.tasks.filter((task) => task.id === taskId) : run.tasks;
  const traces = tasks.map((task) => snapshot.tasks[task.id]?.search.calls);
  const calls = traces.flatMap((trace) => trace ?? []);
  const hasTraces = traces.every((trace) => trace !== undefined);
  const count = (key: 'providerCalls' | 'rawResultCount') => hasTraces && calls.every((call) => call[key] !== undefined)
    ? calls.reduce((total, call) => total + (call[key] ?? 0), 0)
    : undefined;
  const urlCount = (ids: string[]) => {
    const sourceIds = new Set(ids);
    return new Set(report.sources.filter((source) => sourceIds.has(source.id)).map((source) => source.url)).size;
  };
  const retrieved = tasks.flatMap((task) => task.retrievedSourceIds ?? task.sourceIds);
  const cited = report.sections.flatMap((section) => section.sourceIds);
  const failedStep = snapshot.activeStage === 'aggregation' ? snapshot.aggregation
    : snapshot.activeStage ? snapshot.stages[snapshot.activeStage] : undefined;
  const endedAt = snapshot.endedAt ?? (snapshot.status === 'done' ? snapshot.stages.report.endedAt
    : snapshot.status === 'error' ? failedStep?.endedAt : undefined);
  return {
    invocations: hasTraces ? calls.length : undefined,
    providerCalls: count('providerCalls'),
    rawResults: count('rawResultCount'),
    uniqueUrls: urlCount(retrieved),
    selectedSources: tasks.length && tasks.every((task) => task.selectedSourceIds !== undefined)
      ? urlCount(tasks.flatMap((task) => task.selectedSourceIds ?? [])) : undefined,
    citedSources: snapshot.status === 'done' ? urlCount(taskId ? cited.filter((id) => retrieved.includes(id)) : cited) : undefined,
    duration: endedAt !== undefined ? Math.max(0, endedAt - run.startedAt) : undefined,
  };
}

export function workflowGroups(run: ResearchRun) {
  const { snapshot, tasks } = run;
  const { stages } = snapshot;
  const recorded = (step?: StepState) => step ?? (snapshot.status === 'cancelled' ? skipped : waiting);
  const questions = tasks.map((task, i) => (i + 1) + '. ' + task.question).join('\n\n');
  const english = tasks.flatMap((task, i) => task.englishQuestion ? [(i + 1) + '. ' + task.englishQuestion] : []).join('\n\n');
  const classified = stages.classify.status === 'done';
  // Hết slot chạy thì nhánh chưa bắt đầu hiện "Chờ đến lượt".
  const parallelSlotsBusy = __WORKFLOW_PARALLEL_AGENTS__ !== null && stages.agents.status === 'running'
    && Object.values(snapshot.tasks).filter(({ agent }) => agent.status === 'running').length >= __WORKFLOW_PARALLEL_AGENTS__;
  // Mỗi nhiệm vụ backend lưu tương ứng một ô Research Agent.
  const agents = tasks.map((task, index): WorkflowNode => {
    const state = snapshot.tasks[task.id];
    const sourceIds = new Set(task.retrievedSourceIds ?? task.sourceIds);
    const sources = run.report.sources.filter((source) => sourceIds.has(source.id));
    const calls = state?.search.calls;
    const search = workflowMetrics(run, task.id);
    const hasCurrentBudget = __WORKFLOW_SEARCH_LIMIT__ !== null
      && (search.providerCalls === undefined || search.providerCalls <= __WORKFLOW_SEARCH_LIMIT__);
    return {
      id: task.id, kind: 'agent', title: 'Research Agent ' + (index + 1),
      role: task.role, state: recorded(state?.agent), input: task.question,
      output: task.summary || undefined, summary: classified ? task.topic : undefined, sources, search, calls,
      searchEndReason: state?.agent.searchEndReason,
      queued: snapshot.status === 'running' && parallelSlotsBusy && state?.agent.status === 'waiting',
      tool: {
        id: 'search-' + task.id, kind: 'tool', title: 'Tavily', role: 'Tìm kiếm web cho nhánh ' + (index + 1),
        state: recorded(state?.search), calls, sources, search,
        searchLimit: hasCurrentBudget ? __WORKFLOW_SEARCH_LIMIT__ ?? undefined : undefined,
        searchEndReason: state?.agent.searchEndReason,
        output: !calls
          ? 'Phiên này chưa ghi nhận riêng từng lần gọi công cụ.'
          : !calls.length && state?.search.status === 'skipped' ? 'Agent kết thúc mà không gọi công cụ.' : undefined,
      },
    };
  });
  const plan = stages.plan;
  const query: WorkflowNode = {
    id: 'query', kind: 'input', title: 'Câu hỏi', role: 'User input', input: run.query,
    state: { status: 'done', elapsed: null, startedAt: run.startedAt },
  };
  const planning: WorkflowNode[] = [
    { id: 'planner', kind: 'llm', title: 'LLM Planner', role: 'Phân tích yêu cầu',
      state: plan, input: run.query, output: questions || undefined },
    { id: 'questions', kind: 'data', title: 'Câu hỏi con', role: 'Đầu ra của bước lập kế hoạch',
      output: questions || undefined, summary: plan.status === 'done' ? tasks.length + ' câu hỏi' : undefined,
      state: plan.status === 'done' ? { status: 'done', elapsed: null, endedAt: plan.endedAt }
        : recorded(plan.status === 'cancelled' || plan.status === 'skipped' ? skipped : undefined) },
  ];
  const embedding: WorkflowNode = {
    id: 'embedding', kind: 'ml', title: 'Embedding', role: 'Jina chuyển câu hỏi thành vector',
    state: stages.embedding, input: english || undefined,
  };
  const classification: WorkflowNode = {
    id: 'classification', kind: 'ml', title: 'SVM', role: 'Phân loại chủ đề để định hướng từng Research Agent',
    state: stages.classify, input: 'Vector embedding của từng câu hỏi con.',
    predictions: classified ? agents.map((agent, index) => ({
      agent: agent.title, question: tasks[index].question, topic: tasks[index].topic,
    })) : undefined,
  };
  const report: WorkflowNode[] = [
    { id: 'aggregation', kind: 'data', title: 'Gộp kết quả', role: 'Dữ liệu các nhánh',
      state: recorded(snapshot.aggregation), output: snapshot.aggregation?.status === 'done' ? tasks.length + ' kết quả đã gộp.' : undefined },
    { id: 'report', kind: 'agent', title: 'Report Agent', role: 'Tổng hợp nội dung',
      state: stages.report, input: 'Câu hỏi gốc và kết quả nghiên cứu đã gộp.' },
    { id: 'final', kind: 'output', title: 'Báo cáo cuối', role: 'Markdown và nguồn',
      state: snapshot.status === 'done' ? { status: 'done', elapsed: null, endedAt: stages.report.endedAt } : recorded(),
      output: snapshot.status === 'done' ? run.report.title : undefined, sources: snapshot.status === 'done' ? run.report.sources : undefined },
  ];
  return { query, planning, embedding, classification, agents, report };
}

type Point = { x: number; y: number };
export type NetworkCard = Point & { width: number; height: number };
export type NetworkEdge = {
  id: string; source: string; target: string;
  direction: 'input' | 'embedding' | 'classification' | 'artifact' | 'outbound' | 'return';
  from: Point; to: Point; path: string;
};

export function workflowLayout(cards: Map<string, NetworkCard>, agentIds: string[]) {
  const port = (card: NetworkCard, side: 'left' | 'right', branch = 0, total = 1): Point => ({
    x: card.x + (side === 'right' ? card.width : 0),
    y: card.y + card.height / 2 + (branch - (total - 1) / 2) * Math.min(38, (card.height - 32) / Math.max(1, total - 1)),
  });
  const edge = (source: string, target: string, direction: NetworkEdge['direction'], branch = 0): NetworkEdge[] => {
    const start = cards.get(source);
    const end = cards.get(target);
    if (!start || !end) return [];
    const artifact = direction === 'artifact';
    const from = artifact ? { x: start.x + start.width / 2, y: start.y + start.height }
      : direction === 'outbound' ? port(start, 'right', branch, agentIds.length) : port(start, 'right');
    const to = artifact ? { x: end.x + end.width / 2, y: end.y }
      : direction === 'return' ? port(end, 'left', branch, agentIds.length) : port(end, 'left');
    const reach = artifact ? (to.y - from.y) * .57 : (to.x - from.x) * .57;
    const controls = artifact ? `${from.x},${from.y + reach} ${to.x},${to.y - reach}`
      : `${from.x + reach},${from.y} ${to.x - reach},${to.y}`;
    return [{ id: source + ':' + target, direction, source, target, from, to,
      path: `M${from.x},${from.y} C${controls} ${to.x},${to.y}` }];
  };

  return [
    ...edge('query', 'planning', 'input'),
    ...edge('planning', 'embedding', 'embedding'),
    ...edge('embedding', 'classification', 'classification'),
    ...edge('model-artifact', 'classification', 'artifact'),
    ...agentIds.flatMap((id, index) => [
      ...edge('classification', id, 'outbound', index),
      ...edge(id, 'report-studio', 'return', index),
    ]),
  ];
}
