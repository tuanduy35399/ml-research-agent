import { exampleTasks, sources, suggestions } from '../data/researchExamples';
import type { ResearchReport, ResearchRun, ResearchService, ResearchSnapshot, ResearchTask, StageId, StepState } from '../types';

export const stages: { id: StageId; title: string; detail: string; mockOnly?: boolean }[] = [
  { id: 'plan', title: 'Phân tích yêu cầu', detail: 'Lập kế hoạch và tách câu hỏi' },
  { id: 'embedding', title: 'Tạo embedding', detail: 'Chuyển câu hỏi con thành vector', mockOnly: true },
  { id: 'classify', title: 'Phân loại chủ đề', detail: 'Gắn nhãn cho từng câu hỏi', mockOnly: true },
  { id: 'agents', title: 'Nghiên cứu theo nhánh', detail: 'Tối đa hai Agent chạy song song' },
  { id: 'report', title: 'Tổng hợp báo cáo', detail: 'Kết hợp phát hiện và nguồn tham khảo' },
];

const timings = { plan: 1550, embedding: 1050, classify: 1100, task: 2350, report: 1700 };
const agentStart = timings.plan + timings.embedding + timings.classify;
const parallelLimit = 2;

function exampleIndex(query: string) {
  const normalized = query.toLocaleLowerCase('vi');
  if (normalized.includes('giáo dục') && normalized.includes('y tế') && normalized.includes('kinh tế')) return 0;
  if (normalized.includes('chăm sóc khách hàng') && normalized.includes('agent')) return 1;
  if (/ai engineer/u.test(normalized)) return 2;
  return null;
}

function customTasks(query: string): ResearchTask[] {
  return [
    { id: 'sub_agent_1', topic: 'Phạm vi', role: 'Chuyên gia xác định phạm vi', question: `Cần định nghĩa thuật ngữ, đối tượng và phạm vi nào cho yêu cầu “${query}”?`, summary: 'Ghi lại đối tượng, thời gian và phạm vi địa lý trước khi thu thập dữ liệu. Các giả định cần được lưu cùng kế hoạch.', sourceIds: [] },
    { id: 'sub_agent_2', topic: 'Bằng chứng', role: 'Chuyên gia đánh giá nguồn', question: `Loại bằng chứng nào có thể trả lời yêu cầu “${query}”, và cần kiểm tra giới hạn gì?`, summary: 'Tìm nguồn gốc của dữ liệu, kiểm tra phương pháp thu thập và đối chiếu các kết luận khác nhau trước khi viết báo cáo.', sourceIds: [] },
  ];
}

function makeReport(title: string, tasks: ResearchTask[], isExample: boolean): ResearchReport {
  const sourceIds = new Set(tasks.flatMap((task) => task.sourceIds));
  return {
    title,
    sources: sources.filter((source) => sourceIds.has(source.id)),
    sections: [
      {
        id: 'summary', title: 'Tóm tắt', sourceIds: [],
        paragraphs: [isExample
          ? `Báo cáo minh họa cách chia câu hỏi thành ${tasks.length} nhánh và tổ chức phát hiện theo từng chủ đề. Các đoạn dưới đây là gợi ý phân tích để trình diễn quy trình đọc và đối chiếu nguồn.`
          : 'Báo cáo này lưu lại đề cương và tiêu chí tìm bằng chứng cho câu hỏi đã nhập. Phiên mô phỏng chưa thu thập tài liệu cho đề tài này.'],
      },
      ...tasks.map((task) => ({ id: task.id, title: task.topic, paragraphs: [task.question, task.summary], sourceIds: task.sourceIds })),
      { id: 'limitations', title: 'Giới hạn và kiểm chứng', paragraphs: [
        isExample ? 'Các liên kết dẫn đến trang của tổ chức như ví dụ định dạng trích dẫn. Để sử dụng trong bài nghiên cứu, cần xác định tài liệu gốc và đối chiếu nội dung trước khi trích dẫn.'
          : 'Khi có dữ liệu tìm kiếm, hãy ghi tên tài liệu, ngày công bố và phương pháp. Giữ các kết quả chưa kiểm chứng trong phần ghi chú cho đến khi đối chiếu được nguồn gốc.',
      ], sourceIds: [] },
    ],
  };
}

function makeRun(query: string, startedAt: number, id: string, simulateSearchError: boolean): ResearchRun {
  const example = exampleIndex(query);
  const isExample = example !== null;
  const tasks = example === null ? customTasks(query) : exampleTasks[example];
  const title = example === null ? query : `${suggestions[example].title}${example === 0 ? ' đối với giáo dục, y tế và kinh tế' : ''}`;
  return { id, startedAt, query, title, tasks, report: makeReport(title, tasks, isExample), simulateSearchError, isExample };
}

export function seedRuns(): ResearchRun[] {
  const day = 86_400_000;
  return [1, 2].map((index) => makeRun(suggestions[index].query, Date.now() - day * index, `demo-${index}`, false));
}

export const researchService: ResearchService = {
  start(query, options) {
    const id = typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : Math.random().toString(36).slice(2);
    return makeRun(query.trim(), Date.now(), id, options?.simulateSearchError ?? false);
  },
  snapshot(run, now) {
    const failAt = agentStart + 1300;
    const age = Math.max(0, now - run.startedAt);
    const failed = run.simulateSearchError && age >= failAt;
    const elapsed = failed ? failAt : age;
    const reportStart = agentStart + Math.ceil(run.tasks.length / parallelLimit) * timings.task;
    const duration = reportStart + timings.report;
    const step = (start: number, end: number): StepState => {
      if (elapsed < start) return { status: 'waiting', elapsed: null };
      if (elapsed >= end) return { status: 'done', elapsed: end - start };
      return { status: 'running', elapsed: elapsed - start };
    };
    const stageStates = {
      plan: step(0, timings.plan),
      embedding: step(timings.plan, timings.plan + timings.embedding),
      classify: step(timings.plan + timings.embedding, agentStart),
      agents: step(agentStart, reportStart),
      report: step(reportStart, duration),
    };
    const tasks: ResearchSnapshot['tasks'] = Object.fromEntries(run.tasks.map((task, index): [string, { agent: StepState; search: StepState }] => {
      const start = agentStart + Math.floor(index / parallelLimit) * timings.task;
      const primary = step(start, start + timings.task);
      const search = step(start + 400, start + timings.task - 250);
      if (!failed || index !== 0) return [task.id, { agent: primary, search }];
      return [task.id, { agent: { ...primary, status: 'error' }, search: { ...search, status: 'error' } }];
    }));
    if (failed) {
      stageStates.agents.status = 'error';
      for (const task of Object.values(tasks)) {
        if (task.agent.status === 'running') task.agent = { status: 'waiting', elapsed: null };
        if (task.search.status === 'running') task.search = { status: 'waiting', elapsed: null };
      }
    }
    return {
      status: failed ? 'error' : elapsed >= duration ? 'done' : 'running',
      activeStage: stages.find(({ id }) => ['running', 'error'].includes(stageStates[id].status))?.id ?? null,
      progress: Math.min(Math.floor(elapsed / duration * 100), 100),
      stages: stageStates,
      tasks,
    };
  },
};
