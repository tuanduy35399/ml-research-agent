import type { ResearchRun, SearchCall, Source, StepState } from '../types';

type Kind = 'input' | 'llm' | 'data' | 'ml' | 'agent' | 'tool' | 'output';

export type WorkflowNode = {
  id: string;
  kind: Kind;
  title: string;
  role: string;
  state?: StepState;
  input?: string;
  output?: string;
  summary?: string;
  sources?: Source[];
  calls?: SearchCall[];
  search?: ReturnType<typeof workflowMetrics>;
  searchEndReason?: string;
  queued?: boolean;
  tool?: WorkflowNode;
};

export type WorkflowGroup = { title: string; nodes: WorkflowNode[]; empty?: string };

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

export function workflowGroups(run?: ResearchRun): WorkflowGroup[] {
  const snapshot = run?.snapshot;
  const stages = snapshot?.stages;
  const tasks = run?.tasks ?? [];
  const demo = run?.mode === 'demo';
  const recorded = (step?: StepState) => snapshot ? step ?? (snapshot.status === 'cancelled' ? skipped : waiting) : undefined;
  const questions = tasks.map((task, i) => (i + 1) + '. ' + task.question).join('\n\n');
  const english = tasks.map((task, i) => (i + 1) + '. ' + (task.englishQuestion ?? task.question)).join('\n\n');
  const labels = stages?.classify.status === 'done' ? tasks.map((task, i) => (i + 1) + '. ' + task.topic).join('\n') : undefined;
  const parallelSlotsBusy = stages?.agents.status === 'running'
    && Object.values(snapshot?.tasks ?? {}).filter(({ agent }) => agent.status === 'running').length >= 2;
  const channels = tasks.map((task, index): WorkflowNode => {
    const state = snapshot?.tasks[task.id];
    const sourceIds = new Set(task.retrievedSourceIds ?? task.sourceIds);
    const sources = run?.report.sources.filter((source) => sourceIds.has(source.id));
    const calls = state?.search.calls;
    const search = run ? workflowMetrics(run, task.id) : undefined;
    return {
      id: task.id, kind: 'agent', title: 'Research Agent ' + (index + 1),
      role: task.role, state: recorded(state?.agent), input: task.question,
      output: task.summary || undefined, summary: labels ? task.topic : undefined, sources, search,
      searchEndReason: state?.agent.searchEndReason,
      queued: snapshot?.status === 'running' && parallelSlotsBusy && state?.agent.status === 'waiting',
      tool: {
        id: 'search-' + task.id, kind: 'tool', title: 'Tavily', role: 'Tìm kiếm web cho nhánh ' + (index + 1),
        state: demo ? skipped : state?.search,
        calls, sources, search,
        searchEndReason: state?.agent.searchEndReason,
        output: demo ? 'Phiên demo bỏ qua tìm kiếm web.' : !calls
          ? 'Phiên cũ chưa ghi nhận riêng từng lần gọi công cụ.'
          : !calls.length && state?.search.status === 'skipped' ? 'Agent kết thúc mà không gọi công cụ.' : undefined,
      },
    };
  });
  if (!run) channels.push({
    id: 'agent', kind: 'agent', title: 'Research Agents', role: 'Các nhánh chạy song song',
    input: 'Câu hỏi được phân công, vai trò và nhãn chủ đề.', output: 'Tóm tắt và tệp nghiên cứu của từng nhánh.',
    tool: { id: 'search-agent', kind: 'tool', title: 'Tavily', role: 'Công cụ tìm kiếm web',
      input: 'Truy vấn do Research Agent tạo.', output: 'Kết quả tìm kiếm và URL trả về cho Agent.' },
  });
  const plan = stages?.plan;
  return [
    { title: 'Lập kế hoạch và phân loại', nodes: [
      { id: 'query', kind: 'input', title: 'Câu hỏi', role: 'Yêu cầu từ người dùng', output: run?.query,
        state: run ? { status: 'done', elapsed: null, startedAt: run.startedAt } : undefined },
      { id: 'planner', kind: 'llm', title: demo ? 'Lập kế hoạch demo' : 'LLM Planner', role: 'Tách câu hỏi và giao vai trò',
        state: recorded(plan), input: run?.query, output: questions || undefined },
      { id: 'questions', kind: 'data', title: 'Câu hỏi con', role: 'Đầu ra của bước lập kế hoạch', output: questions || undefined,
        summary: tasks.length ? tasks.length + ' câu hỏi' : undefined,
        state: plan?.status === 'done' ? { status: 'done', elapsed: null, endedAt: plan.endedAt }
          : recorded(plan?.status === 'cancelled' || plan?.status === 'skipped' ? skipped : undefined) },
      { id: 'embedding', kind: 'ml', title: 'Embedding', role: demo ? 'Demo bỏ qua Jina' : 'Jina · vector theo lô',
        state: demo ? skipped : recorded(stages?.embedding), input: demo ? undefined : english || undefined,
        summary: stages?.embedding.dimensions ? stages.embedding.dimensions.toLocaleString('vi-VN') + ' chiều' : undefined },
      { id: 'classification', kind: 'ml', title: demo ? 'Phân loại từ khóa' : 'Phân loại SVM', role: 'Gán nhãn chủ đề theo lô',
        state: recorded(stages?.classify), input: demo ? questions || undefined : 'Vector của từng câu hỏi trong lô.', output: labels },
    ] },
    { title: 'Nghiên cứu theo nhánh', nodes: channels,
      empty: run && !channels.length ? snapshot?.status === 'error' || snapshot?.status === 'cancelled'
        ? 'Phiên chưa tạo nhánh.' : 'Nhánh xuất hiện sau khi có kế hoạch.' : undefined },
    { title: 'Tổng hợp và báo cáo', nodes: [
      { id: 'aggregation', kind: 'data', title: 'Gộp kết quả', role: 'Tóm tắt và tệp từ các Agent',
        state: recorded(snapshot?.aggregation), output: snapshot?.aggregation?.status === 'done' ? tasks.length + ' kết quả đã gộp.' : undefined },
      { id: 'report', kind: 'agent', title: demo ? 'Tạo báo cáo demo' : 'Report Agent', role: 'Research Lead tổng hợp phát hiện',
        state: recorded(stages?.report), input: 'Câu hỏi gốc và kết quả nghiên cứu đã gộp.' },
      { id: 'final', kind: 'output', title: 'Báo cáo cuối', role: 'Markdown và nguồn tham khảo',
        state: snapshot?.status === 'done' ? { status: 'done', elapsed: null, endedAt: stages?.report.endedAt } : recorded(),
        output: snapshot?.status === 'done' ? run?.report.title : undefined, sources: snapshot?.status === 'done' ? run?.report.sources : undefined },
    ] },
  ];
}

export const workflowNodeWidth = 164;
type Position = { node: WorkflowNode; x: number; y: number; height: number };
type Edge = { path: string; active: boolean; arrow?: boolean };

export function workflowLayout(groups: WorkflowGroup[], live: boolean) {
  const gap = 21;
  const width = Math.max(...groups.map(({ nodes }) => nodes.length)) * (workflowNodeWidth + gap) - gap + 40;
  const bands = groups.map(({ title, nodes, empty }, index) => ({
    title, empty, y: [10, 143, 308][index], height: index === 1 ? 137 : 105, nodes,
  }));
  const rows = bands.map(({ nodes, y }) => nodes.map((node, index): Position => ({
    node, x: width / 2 + (index - (nodes.length - 1) / 2) * (workflowNodeWidth + gap) - workflowNodeWidth / 2,
    y: y + 27, height: node.tool ? 103 : 70,
  })));
  const edges: Edge[] = [];
  const center = ({ x }: Position) => x + workflowNodeWidth / 2;
  const moving = (from: Position, to: Position) => live && to.node.state?.status === 'running'
    && (from.node.state?.status === 'done' || from.node.state?.status === 'skipped');

  for (const [index, row] of rows.entries()) {
    if (index !== 1) row.slice(1).forEach((to, i) => {
      const from = row[i];
      const y = from.y + from.height / 2;
      edges.push({ path: `M${from.x + workflowNodeWidth},${y} H${to.x - 2}`, active: moving(from, to), arrow: true });
    });
  }

  for (const [from, to] of [[rows[0].slice(-1), rows[1]], [rows[1], rows[2].slice(0, 1)]]) {
    if (!from.length || !to.length) continue;
    const startY = from[0].y + from[0].height;
    const endY = to[0].y - 2;
    const busY = (startY + endY) / 2;
    const transfers = from.flatMap((source) => to.map((target) => ({ source, target, active: moving(source, target) })));
    from.forEach((source) => edges.push({
      path: `M${center(source)},${startY} V${busY}`, active: transfers.some((edge) => edge.source === source && edge.active),
    }));
    to.forEach((target) => edges.push({
      path: `M${center(target)},${busY} V${endY}`, active: transfers.some((edge) => edge.target === target && edge.active), arrow: true,
    }));
    const stops = [...new Set([...from, ...to].map(center))].sort((a, b) => a - b);
    stops.slice(1).forEach((right, i) => {
      const left = stops[i];
      const crossing = transfers.filter(({ source, target }) => Math.min(center(source), center(target)) <= left
        && Math.max(center(source), center(target)) >= right);
      const forward = center(crossing[0].source) < center(crossing[0].target);
      edges.push({ path: `M${forward ? left : right},${busY} H${forward ? right : left}`, active: crossing.some((edge) => edge.active) });
    });
  }

  return { width, height: 423, positioned: rows.flat(), edges, bands };
}
