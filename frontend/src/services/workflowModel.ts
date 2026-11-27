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
  tool?: WorkflowNode;
};

export type WorkflowGroup = { title: string; rows: WorkflowNode[][]; empty?: string };

const waiting: StepState = { status: 'waiting', elapsed: null };
const skipped: StepState = { status: 'skipped', elapsed: null };

export function workflowGroups(run?: ResearchRun): WorkflowGroup[] {
  const snapshot = run?.snapshot;
  const stages = snapshot?.stages;
  const tasks = run?.tasks ?? [];
  const demo = run?.mode === 'demo';
  const recorded = (step?: StepState) => snapshot ? step ?? waiting : undefined;
  const questions = tasks.map((task, i) => (i + 1) + '. ' + task.question).join('\n\n');
  const english = tasks.map((task, i) => (i + 1) + '. ' + (task.englishQuestion ?? task.question)).join('\n\n');
  const labels = stages?.classify.status === 'done' ? tasks.map((task, i) => (i + 1) + '. ' + task.topic).join('\n') : undefined;
  const channels = tasks.map((task, index): WorkflowNode => {
    const state = snapshot?.tasks[task.id];
    const sources = run?.report.sources.filter((source) => task.sourceIds.includes(source.id));
    const calls = state?.search.calls;
    return {
      id: task.id, kind: 'agent', title: 'Research Agent ' + (index + 1),
      role: task.role, state: recorded(state?.agent), input: task.question,
      output: task.summary || undefined, summary: labels ? task.topic : undefined, sources,
      tool: {
        id: 'search-' + task.id, kind: 'tool', title: 'Tavily', role: 'Tìm kiếm web cho nhánh ' + (index + 1),
        state: demo ? skipped : calls ? recorded(state?.search) : undefined,
        calls,
        output: demo ? 'Phiên demo bỏ qua tìm kiếm web.' : !calls
          ? 'Phiên cũ chưa ghi nhận riêng từng lần gọi công cụ.'
          : calls?.length ? calls.length + ' lượt gọi công cụ đã ghi nhận.' : state?.search.status === 'skipped' ? 'Agent kết thúc mà không gọi công cụ.' : undefined,
        sources,
      },
    };
  });
  if (!run) channels.push({
    id: 'agent', kind: 'agent', title: 'Research Agents', role: 'Các nhánh chạy song song',
    input: 'Câu hỏi được phân công, vai trò và nhãn chủ đề.', output: 'Tóm tắt và tệp nghiên cứu của từng nhánh.',
    tool: { id: 'search-agent', kind: 'tool', title: 'Tavily', role: 'Công cụ tìm kiếm web',
      input: 'Truy vấn do Research Agent tạo.', output: 'Kết quả tìm kiếm và URL trả về cho Agent.' },
  });
  return [
    { title: 'Phân tích yêu cầu', rows: [
      [{ id: 'query', kind: 'input', title: 'Câu hỏi', role: 'Yêu cầu từ người dùng', output: run?.query,
        state: run ? { status: 'done', elapsed: null, startedAt: run.startedAt } : undefined }],
      [{ id: 'planner', kind: 'llm', title: demo ? 'Lập kế hoạch demo' : 'LLM Planner', role: 'Tách câu hỏi và giao vai trò',
        state: recorded(stages?.plan), input: run?.query, output: questions || undefined, summary: tasks.length ? tasks.length + ' câu hỏi con' : undefined }],
    ] },
    { title: 'Machine Learning', rows: [
      [{ id: 'embedding', kind: 'ml', title: 'Embedding theo lô', role: demo ? 'Demo bỏ qua Jina' : 'Jina · câu hỏi tiếng Anh',
        state: demo ? skipped : recorded(stages?.embedding), input: demo ? undefined : english || undefined,
        summary: stages?.embedding.dimensions ? stages.embedding.dimensions.toLocaleString('vi-VN') + ' chiều' : undefined }],
      [{ id: 'classification', kind: 'ml', title: demo ? 'Phân loại từ khóa' : 'Phân loại SVM theo lô', role: 'Chủ đề định hướng nguồn tìm kiếm',
        state: recorded(stages?.classify), input: demo ? questions || undefined : 'Vector của từng câu hỏi trong lô.', output: labels }],
    ] },
    { title: 'Nghiên cứu theo nhánh', rows: channels.length ? [channels] : [],
      empty: run && !channels.length ? snapshot?.status === 'error' ? 'Chưa tạo được nhánh cho phiên này.' : 'Nhánh xuất hiện sau khi có kế hoạch.' : undefined },
    { title: 'Tổng hợp và báo cáo', rows: [
      [{ id: 'aggregation', kind: 'data', title: 'Gộp kết quả', role: 'Tóm tắt và tệp từ các Agent',
        state: snapshot?.aggregation, output: snapshot?.aggregation?.status === 'done' ? tasks.length + ' kết quả đã gộp.' : undefined }],
      [{ id: 'report', kind: 'agent', title: demo ? 'Tạo báo cáo demo' : 'Report Agent', role: 'Research Lead tổng hợp phát hiện',
        state: recorded(stages?.report), input: 'Câu hỏi gốc và kết quả nghiên cứu đã gộp.' }],
      [{ id: 'final', kind: 'output', title: 'Báo cáo cuối', role: 'Markdown và nguồn tham khảo',
        state: run ? snapshot?.status === 'done' ? { status: 'done', elapsed: null, endedAt: stages?.report.endedAt } : waiting : undefined,
        output: snapshot?.status === 'done' ? run?.report.title : undefined, sources: snapshot?.status === 'done' ? run?.report.sources : undefined }],
    ] },
  ];
}

