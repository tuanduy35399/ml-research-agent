import { AlertCircle, ArrowRight, Braces, ChartNoAxesColumnIncreasing, Check, Circle, Clock3, FileText, Focus, GitBranch, Globe, ListTree, Minus, Network, Plus, ScanText, Workflow as WorkflowIcon } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { exampleTasks, suggestions } from '../data/researchExamples';
import { hrefFor } from '../state/useRoute';
import type { ResearchRun, ResearchSnapshot, StepState } from '../types';
import { formatDuration, MarkdownContent, PageHeading, RunCode, StatusLabel, statusLabels } from './shared';

type Kind = 'input' | 'llm' | 'ml' | 'agent' | 'tool' | 'data';
type GraphNode = { id: string; title: string; detail: string; kind: Kind; x: number; y: number; in: string; out: string; state: StepState; topic?: string; sourceIds?: string[]; isDemo?: boolean };
type Connection = { from: string; to: string; path?: 'branch' | 'tool' | 'join' | 'reverse' };
type GraphView = { scale: number; x: number; y: number };
const labels: Record<Kind, string> = { input: 'Đầu vào', llm: 'LLM', ml: 'Machine Learning', agent: 'Agent', tool: 'Tool', data: 'Dữ liệu' };
const icons = { input: ScanText, llm: Braces, ml: ChartNoAxesColumnIncreasing, agent: GitBranch, tool: Globe, data: FileText };
const nodeWidth = 190;
const nodeHeight = 64;
const graphWidth = 680;
const waiting: StepState = { status: 'waiting', elapsed: null };
const received: StepState = { status: 'done', elapsed: 0 };
const textIfDone = (step: StepState, text: string) => step.status === 'done' ? text : 'Đang chờ kết quả của node.';

function workflowGraph(showProgress: boolean, run: ResearchRun | undefined, snapshot: ResearchSnapshot | undefined) {
  const question = run?.query ?? suggestions[0].query;
  const tasks = run ? run.tasks : exampleTasks[0];
  const plan = snapshot?.stages.plan ?? waiting;
  const embedding = snapshot?.stages.embedding ?? waiting;
  const classify = snapshot?.stages.classify ?? waiting;
  const agents = snapshot?.stages.agents ?? waiting;
  const report = snapshot?.stages.report ?? waiting;
  const columns = [22, 245, 468];
  const branches = tasks.length === 1 ? [245] : tasks.length === 2 ? [134, 357] : columns;
  const topics = tasks.map((task) => task.topic).join(' · ');
  const plannedQuestions = tasks.map((task) => '• ' + task.question).join('\n');
  const branchY = 232;
  const finalY = branchY + 214;

  const nodes: GraphNode[] = [
    { id: 'query', title: 'Câu hỏi', detail: 'Yêu cầu nghiên cứu', kind: 'input', x: columns[0], y: 18, in: 'Văn bản do người dùng nhập.', out: showProgress ? question : 'Yêu cầu được chuẩn hóa thành trường user_question.', state: run ? received : waiting },
    { id: 'analysis', title: 'Phân tích bằng LLM', detail: 'Lập kế hoạch', kind: 'llm', x: columns[1], y: 18, in: showProgress ? question : 'Câu hỏi gốc và chỉ dẫn lập kế hoạch.', out: showProgress ? textIfDone(plan, 'ResearchPlan · ' + tasks.length + ' nhiệm vụ') : 'ResearchPlan gồm câu hỏi gốc và danh sách nhiệm vụ kèm vai trò.', state: plan },
    { id: 'chunks', title: showProgress ? 'Câu hỏi con' : 'Chuẩn bị nhiệm vụ', detail: showProgress ? 'Từ kế hoạch LLM' : 'prepare_plan', kind: 'data', x: columns[2], y: 18, in: 'ResearchPlan với câu hỏi gốc và danh sách nhiệm vụ.', out: showProgress ? textIfDone(plan, plannedQuestions) : 'Mỗi nhiệm vụ có agent_id, role, sub_query, english_query, original_question và đường dẫn tệp ảo.', state: plan },
  ];
  const edges: Connection[] = [{ from: 'query', to: 'analysis' }, { from: 'analysis', to: 'chunks' }];

  {
    nodes.push(
      { id: 'embedding', title: 'Embedding', detail: 'Jina v5 · 1.024 chiều', kind: 'ml', x: columns[2], y: 113, in: showProgress ? textIfDone(plan, tasks[0]?.englishQuestion ?? tasks[0]?.question ?? question) : 'Các câu hỏi con đã chuyển sang tiếng Anh.', out: showProgress && embedding.status !== 'done' ? 'Chưa có vector.' : run?.mode === 'demo' ? 'Demo: không gọi Jina API.' : 'Mỗi câu hỏi là một vector Jina chuẩn hóa có 1.024 chiều.', state: embedding, isDemo: run?.mode === 'demo' },
      { id: 'classification', title: 'ML Classification', detail: 'Gắn nhãn chủ đề', kind: 'ml', x: columns[1], y: 113, in: textIfDone(embedding, run?.mode === 'demo' ? 'Demo dùng từ khóa trong câu hỏi, không tạo vector Jina.' : 'Vector Jina cho từng câu hỏi tiếng Anh.'), out: showProgress ? textIfDone(classify, topics) : 'Nhãn chủ đề do SVM dự đoán cho từng câu hỏi.', state: classify, topic: classify.status === 'done' ? topics : undefined, isDemo: run?.mode === 'demo' },
    );
    edges.push({ from: 'chunks', to: 'embedding', path: 'branch' }, { from: 'embedding', to: 'classification', path: 'reverse' });
  }

  for (const [index, task] of tasks.entries()) {
    const searchId = 'search-' + task.id;
    const { agent, search } = snapshot?.tasks[task.id] ?? { agent: waiting, search: waiting };
    const x = branches[index];
    const topic = showProgress && classify.status === 'done' ? task.topic : undefined;
    const input = textIfDone(plan, task.question);
    nodes.push(
      { id: task.id, title: 'Research Agent ' + (index + 1), detail: topic ?? (showProgress ? 'Nhánh nghiên cứu' : 'Vai trò từ LLM'), kind: 'agent', x, y: branchY, in: showProgress ? input : 'Câu hỏi con, vai trò, câu hỏi gốc và đường dẫn tệp ảo.', out: showProgress ? textIfDone(agent, task.summary) : 'Tóm tắt và tệp ảo chứa kết quả nghiên cứu của nhánh.', state: agent, topic, sourceIds: showProgress && agent.status === 'done' ? task.sourceIds : undefined },
      { id: searchId, title: 'Tìm kiếm Tavily', detail: run?.mode === 'demo' ? 'Demo · không gọi API' : 'research_web', kind: 'tool', x, y: branchY + 99, in: showProgress ? input : 'Truy vấn tìm kiếm do Agent tạo khi gọi research_web.', out: !showProgress ? 'Kết quả tìm kiếm Tavily trả về Agent đã gọi công cụ.' : search.status === 'error' ? 'Nhánh nghiên cứu gặp lỗi. Có thể chạy lại từ Research.' : textIfDone(search, task.sourceIds.length ? task.sourceIds.length + ' nguồn đã truy xuất' : 'Chưa có nguồn cho câu hỏi này.'), state: search, sourceIds: showProgress && search.status === 'done' ? task.sourceIds : undefined },
    );
    edges.push({ from: 'classification', to: task.id, path: 'branch' }, { from: task.id, to: searchId, path: 'tool' }, { from: task.id, to: 'merge', path: 'join' });
  }
  nodes.push(
    { id: 'merge', title: 'Gộp kết quả', detail: 'Tệp ảo và tóm tắt', kind: 'data', x: columns[0], y: finalY, in: 'Tóm tắt và tệp ảo do các Agent trả về.', out: showProgress ? textIfDone(agents, tasks.length + ' kết quả nghiên cứu để tổng hợp.') : 'Gộp tệp ảo và tóm tắt các nhánh vào đầu vào của Research Lead.', state: agents.status === 'done' ? agents : waiting },
    { id: 'lead', title: 'Report Agent', detail: 'Research Lead', kind: 'agent', x: columns[1], y: finalY, in: showProgress ? textIfDone(agents, 'Phát hiện và tệp từ các nhánh nghiên cứu.') : 'Câu hỏi gốc, tóm tắt và tệp ảo đã gộp.', out: showProgress ? textIfDone(report, 'Nội dung Markdown và danh mục tham khảo.') : 'Research Lead đọc và đối chiếu tệp ảo. Công cụ create_report ghi nội dung vào thư mục reports/ trên máy chạy pipeline.', state: report },
    { id: 'final', title: 'Báo cáo cuối', detail: 'Tài liệu Markdown', kind: 'data', x: columns[2], y: finalY, in: 'Nội dung do Research Lead tổng hợp.', out: showProgress ? textIfDone(report, run?.report.title ?? question) : 'extract_final_report lấy nội dung final_report.md trong tệp ảo nếu có. Nếu thiếu tệp, hàm trả tin nhắn cuối của Agent.', state: report.status === 'done' ? report : waiting },
  );
  edges.push({ from: 'merge', to: 'lead' }, { from: 'lead', to: 'final' });
  return { nodes, edges, taskCount: tasks.length, height: finalY + nodeHeight + 18 };
}

function connectionPath(from: GraphNode, to: GraphNode, path: Connection['path']) {
  if (path === 'reverse') return `M ${from.x} ${from.y + nodeHeight / 2} H ${to.x + nodeWidth}`;
  if (!path) return `M ${from.x + nodeWidth} ${from.y + nodeHeight / 2} H ${to.x}`;
  if (path === 'join') {
    const lane = from.x + nodeWidth + 11;
    return `M ${from.x + nodeWidth} ${from.y + nodeHeight - 15} H ${lane} V ${to.y - 24} H ${to.x + nodeWidth / 2} V ${to.y}`;
  }
  const x1 = from.x + nodeWidth / 2;
  const x2 = to.x + nodeWidth / 2;
  const y1 = from.y + nodeHeight;
  const y2 = to.y;
  const mid = Math.round((y1 + y2) / 2);
  return x1 === x2 ? `M ${x1} ${y1} V ${y2}` : `M ${x1} ${y1} V ${mid} H ${x2} V ${y2}`;
}

function viewContainingNode(view: GraphView, node: Pick<GraphNode, 'x' | 'y'>, width: number, height: number): GraphView {
  const margin = 14;
  const left = view.x + node.x * view.scale;
  const top = view.y + node.y * view.scale;
  const right = left + nodeWidth * view.scale;
  const bottom = top + nodeHeight * view.scale;
  const dx = left < margin ? margin - left : Math.min(0, width - margin - right);
  const dy = top < margin ? margin - top : Math.min(0, height - 50 - margin - bottom);
  return dx || dy ? { ...view, x: view.x + dx, y: view.y + dy } : view;
}

function GraphCanvas({ nodes, edges, height, selected, onSelect, showProgress }: { nodes: GraphNode[]; edges: Connection[]; height: number; selected: string; onSelect: (id: string) => void; showProgress: boolean }) {
  const viewport = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const [view, setView] = useState<GraphView>({ scale: 0.75, x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const selectedNode = nodes.find((node) => node.id === selected);
  const selectedX = selectedNode?.x;
  const selectedY = selectedNode?.y;
  const selection = useRef<Pick<GraphNode, 'x' | 'y'>>(null);

  function fit() {
    const box = viewport.current;
    if (!box) return;
    const scale = Math.min(1, (box.clientWidth - 16) / graphWidth, (box.clientHeight - 56) / height);
    const usableScale = Math.max(0.28, scale);
    setView({ scale: usableScale, x: (box.clientWidth - graphWidth * usableScale) / 2, y: Math.max(5, (box.clientHeight - 56 - height * usableScale) / 2) });
  }

  function reveal(node: Pick<GraphNode, 'x' | 'y'>) {
    const box = viewport.current;
    if (box) setView((current) => viewContainingNode(current, node, box.clientWidth, box.clientHeight));
  }

  useEffect(() => {
    if (selectedX === undefined || selectedY === undefined) return;
    const position = { x: selectedX, y: selectedY };
    selection.current = position;
    reveal(position);
  }, [selectedX, selectedY, height]);

  useEffect(() => {
    const box = viewport.current;
    if (!box) return;
    function setInitialView() {
      if (box && box.clientWidth < 450) {
        const initial = { scale: 0.84, x: 8, y: 9 };
        const node = selection.current;
        setView(node ? viewContainingNode(initial, node, box.clientWidth, box.clientHeight) : initial);
      } else fit();
    }
    const observer = new ResizeObserver(setInitialView);
    observer.observe(box);
    return () => observer.disconnect();
  }, [height]);

  function zoom(factor: number) {
    const box = viewport.current;
    if (!box) return;
    setView((current) => {
      const scale = Math.max(0.28, Math.min(1.7, current.scale * factor));
      const centerX = box.clientWidth / 2;
      const centerY = box.clientHeight / 2;
      return { scale, x: centerX - (centerX - current.x) * scale / current.scale, y: centerY - (centerY - current.y) * scale / current.scale };
    });
  }

  function pan(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || (event.target as HTMLElement).closest('button')) return;
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const current = drag.current;
    if (current?.id !== event.pointerId) return;
    const dx = event.clientX - current.x;
    const dy = event.clientY - current.y;
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
    setView((previous) => ({ ...previous, x: previous.x + dx, y: previous.y + dy }));
  }

  function endPan() { drag.current = null; setDragging(false); }

  return <div ref={viewport} className={`graph-viewport${dragging ? ' is-dragging' : ''}`} onPointerDown={pan} onPointerMove={move} onLostPointerCapture={endPan}>
    <div className="graph-world" style={{ width: graphWidth, height, transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}>
      <svg viewBox={`0 0 ${graphWidth} ${height}`} className="graph-edges" aria-hidden="true">
        <defs><marker id="workflow-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M1,1 L7,4 L1,7" /></marker></defs>
        {edges.map((edge) => {
          const from = nodes.find((node) => node.id === edge.from);
          const to = nodes.find((node) => node.id === edge.to);
          if (!from || !to) return null;
          const active = showProgress && (to.state.status === 'running' || (edge.path === 'tool' && to.state.status === 'done' && from.state.status === 'running'));
          return <path key={`${from.id}-${to.id}`} data-from={from.id} data-to={to.id} className={active ? 'edge-active' : ''} d={connectionPath(from, to, edge.path)} markerStart={edge.path === 'tool' ? 'url(#workflow-arrow)' : undefined} markerEnd="url(#workflow-arrow)" />;
        })}
      </svg>
      {nodes.map((node) => {
        const Icon = node.id === 'chunks' ? ListTree : node.id === 'embedding' ? Network : icons[node.kind];
        const StateIcon = { waiting: Circle, running: Clock3, done: Check, error: AlertCircle }[node.state.status];
        return <button className={`graph-node kind-${node.kind}${showProgress ? ` node-${node.state.status}` : ''}${node.id === selected ? ' node-selected' : ''}`} key={node.id} type="button" aria-pressed={node.id === selected} onFocus={() => reveal(node)} onClick={() => onSelect(node.id)} style={{ left: node.x, top: node.y, width: nodeWidth, height: nodeHeight }}>
          <span className="node-icon"><Icon size={19} aria-hidden="true" /></span><span><strong>{node.title}</strong><small>{node.detail}</small></span>{showProgress && <><StateIcon className="node-state-icon" size={13} aria-hidden="true" /><span className="sr-only">{statusLabels[node.state.status]}</span></>}
        </button>;
      })}
    </div>
    <div className="graph-controls" role="group" aria-label="Điều khiển sơ đồ">
      <button className="icon-button" type="button" aria-label="Thu nhỏ" title="Thu nhỏ" onClick={() => zoom(1 / 1.23)} disabled={view.scale <= 0.28}><Minus size={16} /></button>
      <output aria-label="Tỷ lệ hiển thị">{Math.round(view.scale * 100)}%</output>
      <button className="icon-button" type="button" aria-label="Phóng to" title="Phóng to" onClick={() => zoom(1.23)} disabled={view.scale >= 1.7}><Plus size={16} /></button>
      <button className="icon-button graph-fit" type="button" aria-label="Vừa khung nhìn" title="Vừa khung nhìn" onClick={fit}><Focus size={17} /></button>
    </div>
  </div>;
}

export function Workflow({ run, snapshot }: { run?: ResearchRun; snapshot?: ResearchSnapshot }) {
  const showProgress = Boolean(run && snapshot);
  const [selection, setSelection] = useState('query');
  const { nodes, edges, height, taskCount } = useMemo(() => workflowGraph(showProgress, run, snapshot), [showProgress, run, snapshot]);
  const selected = nodes.find((node) => node.id === selection) ?? nodes[0];
  const hasAgentSummary = showProgress && selected.state.status === 'done' && run?.tasks.some((task) => task.id === selected.id);
  const Icon = icons[selected.kind];
  const relatedSources = run?.report.sources.filter((source) => selected.sourceIds?.includes(source.id)) ?? [];

  return <div className="page-width page-standard workflow-page">
    <PageHeading title="Agent Workflow" detail="Theo dõi cách yêu cầu được phân tích, phân công và tổng hợp thành báo cáo." action={run && <a className="button button-secondary" href={hrefFor('research', run.id)}>Về phiên nghiên cứu <ArrowRight size={17} aria-hidden="true" /></a>} />
    <div className="workflow-toolbar">
      <div className="workflow-context"><WorkflowIcon size={16} aria-hidden="true" />{showProgress && run && <RunCode id={run.id} />}<span className="workflow-run-title" title={showProgress ? run?.title : undefined}>{showProgress ? run?.title : 'Sơ đồ pipeline Python'}{taskCount > 0 && ' · ' + taskCount + ' nhánh'}</span></div>
    </div>
    <p className="workflow-note">{run?.mode === 'demo' ? 'Phiên demo: các bước API được mô phỏng, nhãn lấy từ từ khóa.' : 'LLM tách tối đa ba câu hỏi; Jina và SVM phân loại trước khi nghiên cứu.'} Các Agent chạy tối đa hai nhánh cùng lúc.</p>
    <div className="workflow-grid">
      <div className="graph-panel">
        <p className="graph-gesture">Kéo để di chuyển sơ đồ. Dùng nút Vừa khung nhìn để xem toàn bộ.</p>
        <GraphCanvas nodes={nodes} edges={edges} selected={selected.id} onSelect={setSelection} height={height} showProgress={showProgress} />
        <div className="graph-legend" role="group" aria-label="Chú giải nhóm node">{(['input', 'llm', 'data', 'ml', 'agent', 'tool'] as Kind[]).map((kind) => {
          const LegendIcon = icons[kind];
          return <span key={kind} className={`kind-${kind}`}><LegendIcon size={14} aria-hidden="true" />{labels[kind]}</span>;
        })}</div>
      </div>
      <aside className="node-panel" aria-label="Thuộc tính của node">
        <div className="node-picker"><label htmlFor="node-selection">Chi tiết node</label><select id="node-selection" value={selected.id} onChange={(event) => setSelection(event.target.value)}>{nodes.map((node) => <option value={node.id} key={node.id}>{node.title}{node.id.startsWith('search-') ? ` · Agent ${node.id.at(-1)}` : ''}</option>)}</select></div>
        <div className={`node-panel-title kind-${selected.kind}`}><span className="node-icon"><Icon size={19} aria-hidden="true" /></span><div><h2>{selected.title}</h2><small>{labels[selected.kind]} · {selected.detail}{selected.isDemo ? ' · Demo' : ''}</small></div></div>
        <div className="node-meta">{showProgress && run ? <><StatusLabel status={selected.state.status} />{selected.state.elapsed !== null && selected.state.elapsed > 0 && <span>{formatDuration(selected.state.elapsed)}{selected.id.startsWith('search-') ? ' · thời gian nhánh' : ''}</span>}</> : <span>Sơ đồ kiến trúc · chưa có phiên để theo dõi</span>}</div>
        <dl className="node-data"><div><dt>Đầu vào</dt><dd>{selected.in}</dd></div><div><dt>Đầu ra</dt><dd>{hasAgentSummary ? <MarkdownContent compact>{selected.out}</MarkdownContent> : selected.out}</dd></div>{selected.topic && <div><dt>Chủ đề</dt><dd>{selected.topic}</dd></div>}</dl>
        {relatedSources.length > 0 && <div className="node-source"><h3>Nguồn đã truy xuất</h3><ul>{relatedSources.map((source) => <li key={source.id}><a href={source.url} target="_blank" rel="noreferrer">{source.publisher}</a></li>)}</ul></div>}
        {showProgress && selected.id === 'final' && run && snapshot?.status === 'done' && <a className="text-link" href={hrefFor('reports', run.id)}>Đọc báo cáo <ArrowRight size={16} aria-hidden="true" /></a>}
      </aside>
    </div>
  </div>;
}
