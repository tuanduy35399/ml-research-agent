import { ArrowRight, Braces, ChartNoAxesColumnIncreasing, ChevronDown, FileText, Focus, GitBranch, Globe, List, Maximize, Minus, Network, Plus, ScanText, Workflow as WorkflowIcon } from 'lucide-react';
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { workflowGroups, type WorkflowGroup, type WorkflowNode } from '../services/workflowModel';
import { hrefFor } from '../state/useRoute';
import type { ResearchRun } from '../types';
import { formatDuration, MarkdownContent, PageHeading, RunCode, StatusLabel, statusLabels } from './shared';

const icons = { input: ScanText, llm: Braces, data: FileText, ml: ChartNoAxesColumnIncreasing, agent: GitBranch, tool: Globe, output: FileText };
const clock = new Intl.DateTimeFormat('vi-VN', { timeStyle: 'medium', timeZone: 'Asia/Ho_Chi_Minh' });
const nodeWidth = 192;
const nodeHeight = 78;
const rowGap = 22;
const laneGap = 18;

function layout(groups: WorkflowGroup[]) {
  const lanes = Math.max(1, ...groups.flatMap(({ rows }) => rows.map((row) => row.length)));
  const width = Math.max(530, lanes * (nodeWidth + laneGap) + 30);
  const positioned: { node: WorkflowNode; x: number; y: number; height: number }[] = [];
  const edges: { x: number; y: number; endX: number; endY: number; active: boolean }[] = [];
  const bands: { title: string; y: number; end: number; empty?: string }[] = [];
  let previous: typeof positioned = [];
  let y = 12;

  for (const group of groups) {
    const start = y;
    y += 30;
    if (!group.rows.length) y += 56;
    for (const row of group.rows) {
      const height = row.some((node) => node.tool) ? nodeHeight + 49 : nodeHeight;
      const current = row.map((node, index) => ({
        node, x: width / 2 + (index - (row.length - 1) / 2) * (nodeWidth + laneGap) - nodeWidth / 2, y, height,
      }));
      for (const to of current) {
        for (const from of previous) {
          edges.push({
            x: from.x + nodeWidth / 2, y: from.y + from.height, endX: to.x + nodeWidth / 2, endY: to.y,
            active: to.node.state?.status === 'running' && (from.node.state?.status === 'done' || from.node.state?.status === 'skipped'),
          });
        }
      }
      positioned.push(...current);
      previous = current;
      y += height + rowGap;
    }
    bands.push({ title: group.title, y: start, end: y - 9, empty: group.empty });
    y += 5;
  }
  return { width, height: y, positioned, edges, bands };
}

function NodeDetails({ node, run }: { node: WorkflowNode; run?: ResearchRun }) {
  const state = node.state;
  return <div className="trace-details">
    <dl className="trace-facts">
      {state?.startedAt !== undefined && <div><dt>Bắt đầu</dt><dd>{clock.format(state.startedAt)}</dd></div>}
      {state?.endedAt !== undefined && <div><dt>Kết thúc</dt><dd>{clock.format(state.endedAt)}</dd></div>}
      {state?.elapsed != null && <div><dt>Thời lượng</dt><dd>{formatDuration(state.elapsed)}</dd></div>}
      {state?.model && <div><dt>Mô hình</dt><dd>{state.model}</dd></div>}
      {state?.batchSize !== undefined && <div><dt>Kích thước lô</dt><dd>{state.batchSize} câu hỏi</dd></div>}
      {state?.dimensions && <div><dt>Số chiều</dt><dd>{state.dimensions.toLocaleString('vi-VN')}</dd></div>}
      {node.id.startsWith('sub_agent_') && node.summary && <div><dt>Nhãn chủ đề</dt><dd>{node.summary}</dd></div>}
    </dl>
    {state?.status === 'error' && <p className="trace-error">{state.error ?? run?.error ?? 'Không hoàn thành bước này.'}</p>}
    {node.input && <details className="trace-field" open><summary>Đầu vào</summary><p>{node.input}</p></details>}
    {(node.output || !!state?.preview?.length) && <details className="trace-field" open><summary>Đầu ra</summary>
      {node.output && (node.kind === 'agent' ? <MarkdownContent compact>{node.output}</MarkdownContent> : <p>{node.output}</p>)}
      {!!state?.preview?.length && <p>Mẫu vector đầu tiên <code>[{state.preview.map((value) => value.toFixed(3)).join(', ')}, …]</code></p>}
    </details>}
    {!!node.calls?.length && <details className="trace-field" open><summary>Lượt gọi công cụ tìm kiếm ({node.calls.length})</summary>
      <ol className="trace-calls">{node.calls.map((call) => <li key={call.id}>
        <div><strong>Lượt {call.id}</strong><StatusLabel status={call.status} compact /></div>
        <p>{call.startedAt !== undefined && clock.format(call.startedAt)}{call.elapsed != null && ' · ' + formatDuration(call.elapsed)}{call.resultCount !== undefined && ' · ' + call.resultCount + ' kết quả'}</p>
        {call.error && <p className="trace-error">{call.error}</p>}
      </li>)}</ol>
    </details>}
    {!!node.sources?.length && <details className="trace-field"><summary>Nguồn đã truy xuất ({node.sources.length})</summary>
      <ul className="trace-sources">{node.sources.map((source) => <li key={source.id}><a href={source.url} target="_blank" rel="noreferrer">{source.title}</a><small>{source.publisher}</small></li>)}</ul>
    </details>}
    {node.id === 'final' && run?.snapshot.status === 'done' && <a className="text-link" href={hrefFor('reports', run.id)}>Đọc báo cáo <ArrowRight size={16} aria-hidden="true" /></a>}
  </div>;
}

function GraphCanvas({ groups, selected, onSelect }: { groups: WorkflowGroup[]; selected: string; onSelect: (id: string) => void }) {
  const { width, height, positioned, edges, bands } = layout(groups);
  const viewport = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const interacted = useRef(false);
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    const box = viewport.current;
    if (!box) return;
    const observer = new ResizeObserver(() => {
      if (!interacted.current && box.clientWidth) setZoom(Math.min(1, Math.max(.58, (box.clientWidth - 16) / width)));
    });
    observer.observe(box);
    return () => observer.disconnect();
  }, [width]);

  function changeZoom(value: number) {
    interacted.current = true;
    setZoom(Math.min(1.5, Math.max(.24, value)));
  }

  function startPan(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== 'mouse' || event.button !== 0 || (event.target as Element).closest('button')) return;
    const box = event.currentTarget;
    interacted.current = true;
    drag.current = { x: event.clientX, y: event.clientY, left: box.scrollLeft, top: box.scrollTop };
    box.setPointerCapture(event.pointerId);
  }

  function pan(event: PointerEvent<HTMLDivElement>) {
    if (!drag.current) return;
    const { x, y, left, top } = drag.current;
    event.currentTarget.scrollTo(left + x - event.clientX, top + y - event.clientY);
  }

  function select(id: string) {
    interacted.current = true;
    onSelect(id);
  }

  function fit() {
    const box = viewport.current;
    if (!box) return;
    changeZoom(Math.min(1, (box.clientWidth - 8) / width, (box.clientHeight - 8) / height));
    box.scrollTo(0, 0);
  }

  async function toggleFullscreen() {
    const grid = panel.current?.closest('.trace-grid');
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await grid?.requestFullscreen();
    } catch {
      // The normal workspace remains available when fullscreen is denied.
    }
  }

  return <div className="graph-panel" ref={panel}>
    <div className="trace-graph-bar">
      <span>Kéo hoặc cuộn để xem sơ đồ</span>
      <div className="trace-zoom" role="group" aria-label="Điều khiển sơ đồ">
        <button className="icon-button" type="button" aria-label="Thu nhỏ" onClick={() => changeZoom(zoom / 1.2)} disabled={zoom <= .24}><Minus size={16} /></button>
        <output aria-label="Tỷ lệ hiển thị">{Math.round(zoom * 100)}%</output>
        <button className="icon-button" type="button" aria-label="Phóng to" onClick={() => changeZoom(zoom * 1.2)} disabled={zoom >= 1.5}><Plus size={16} /></button>
        <button className="icon-button" type="button" aria-label="Vừa khung nhìn" onClick={fit}><Focus size={17} /></button>
        {document.fullscreenEnabled && <button className="icon-button" type="button" aria-label="Bật hoặc tắt toàn màn hình" onClick={toggleFullscreen}><Maximize size={15} /></button>}
      </div>
    </div>
    <div ref={viewport} className="graph-viewport trace-viewport" tabIndex={0} aria-label="Sơ đồ có thể cuộn" role="region"
      onPointerDown={startPan} onPointerMove={pan} onLostPointerCapture={() => { drag.current = null; }}>
      <div className="trace-world-size" style={{ width: width * zoom, height: height * zoom }}>
        <div className="graph-world" style={{ width, height, transform: 'scale(' + zoom + ')' }}>
          {bands.map((band) => <div key={band.title} className="trace-band" style={{ top: band.y, height: band.end - band.y }}>
            <span>{band.title}</span>{band.empty && <p>{band.empty}</p>}
          </div>)}
          <svg viewBox={'0 0 ' + width + ' ' + height} className="graph-edges" aria-hidden="true">
            <defs><marker id="trace-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M1,1 L7,4 L1,7" /></marker></defs>
            {edges.map(({ x, y, endX, endY, active }, i) => {
              const middle = (y + endY) / 2;
              const path = x === endX ? 'M' + x + ',' + y + ' V' + endY : 'M' + x + ',' + y + ' V' + middle + ' H' + endX + ' V' + endY;
              return <path className={active ? 'edge-active' : undefined} key={i} d={path} markerEnd="url(#trace-arrow)" />;
            })}
          </svg>
          {positioned.map(({ node, x, y, height }) => {
            const Icon = icons[node.kind];
            const tool = node.tool;
            return <div key={node.id} className={'graph-node trace-node kind-' + node.kind + (node.state ? ' node-' + node.state.status : '')}
              style={{ left: x, top: y, width: nodeWidth, height }} data-node-id={node.id}>
              <button type="button" className="trace-node-main" aria-pressed={selected === node.id} onClick={() => select(node.id)}>
                <span className="node-icon"><Icon size={18} aria-hidden="true" /></span>
                <span className="trace-node-title"><strong>{node.title}</strong><small>{node.summary ?? node.role}</small></span>
                {node.state && <span className="trace-node-status"><StatusLabel status={node.state.status} compact />{node.state.elapsed != null && <small>{formatDuration(node.state.elapsed)}</small>}</span>}
              </button>
              {tool && <button className="graph-tool" type="button" aria-pressed={selected === tool.id} onClick={() => select(tool.id)}>
                <Globe size={14} aria-hidden="true" />{tool.title}
                {tool.state && <span className={'tool-state status-' + tool.state.status}>{statusLabels[tool.state.status]}</span>}
              </button>}
            </div>;
          })}
        </div>
      </div>
    </div>
  </div>;
}


function TimelineStep({ node, run, onSelect }: { node: WorkflowNode; run?: ResearchRun; onSelect: (id: string) => void }) {
  const Icon = icons[node.kind];
  return <details className="timeline-step">
    <summary onClick={() => onSelect(node.id)}>
      <span className={'node-icon kind-' + node.kind}><Icon size={17} aria-hidden="true" /></span>
      <span><strong>{node.title}</strong><small>{node.summary ?? node.role}</small></span>
      {node.state && <StatusLabel status={node.state.status} compact />}
      <ChevronDown size={15} aria-hidden="true" />
    </summary>
    <NodeDetails node={node} run={run} />
  </details>;
}

function Timeline({ groups, run, onSelect }: { groups: WorkflowGroup[]; run?: ResearchRun; onSelect: (id: string) => void }) {
  return <ol className="workflow-timeline" aria-label="Timeline của phiên">{groups.map((group) => <li key={group.title}>
    <h2>{group.title}</h2>
    {group.empty && <p className="timeline-empty">{group.empty}</p>}
    {group.rows.flat().map((node) => <div className={node.tool ? 'timeline-branch' : undefined} key={node.id}>
      <TimelineStep node={node} run={run} onSelect={onSelect} />
      {node.tool && <TimelineStep node={node.tool} run={run} onSelect={onSelect} />}
    </div>)}
  </li>)}</ol>;
}

export function Workflow({ run }: { run?: ResearchRun }) {
  const [view, setView] = useState<'graph' | 'timeline' | 'architecture'>(() => run && matchMedia('(max-width: 600px)').matches ? 'timeline' : run ? 'graph' : 'architecture');
  const [selection, setSelection] = useState('query');
  const currentRun = view === 'architecture' ? undefined : run;
  const groups = workflowGroups(currentRun);
  const nodes = groups.flatMap((group) => group.rows.flat().flatMap((node) => node.tool ? [node, node.tool] : [node]));
  const selected = nodes.find((node) => node.id === selection) ?? nodes[0];
  const Icon = icons[selected.kind];

  return <div className="page-width page-standard workflow-page">
    <PageHeading title="Agent Workflow" detail="Theo dõi từng bước xử lý và kết quả của phiên nghiên cứu." action={run && <a className="button button-secondary" href={hrefFor('research', run.id)}>Về phiên nghiên cứu <ArrowRight size={17} aria-hidden="true" /></a>} />
    <div className="trace-run">
      {run ? <>
        <div className="trace-run-meta"><RunCode id={run.id} /><span>{run.mode === 'live' ? 'API thật' : 'Demo'}</span><StatusLabel status={run.snapshot.status} />{run.tasks.length > 0 && <span>{run.tasks.length} nhánh</span>}</div>
        <p>{run.query}</p>
      </> : <p>Chưa chọn phiên. Mở một phiên từ lịch sử để theo dõi quá trình thực thi.</p>}
    </div>
    {currentRun?.error && <p className="notice notice-error" role="alert">{currentRun.error}</p>}
    <div className="trace-toolbar">
      {run && <div className="segmented" aria-label="Chế độ xem workflow" role="group">
        <button type="button" aria-pressed={view === 'graph'} onClick={() => setView('graph')}><WorkflowIcon size={15} aria-hidden="true" />Sơ đồ</button>
        <button type="button" aria-pressed={view === 'timeline'} onClick={() => setView('timeline')}><List size={16} aria-hidden="true" />Timeline</button>
        <button type="button" aria-pressed={view === 'architecture'} onClick={() => setView('architecture')}><Network size={15} aria-hidden="true" />Kiến trúc</button>
      </div>}
      {currentRun && <span>{currentRun.mode === 'demo' ? 'Demo bỏ qua Jina và Tavily' : 'Tối đa hai Agent chạy song song'}</span>}
      {view === 'architecture' && <span>Sơ đồ tĩnh của pipeline Python</span>}
    </div>
    {view === 'architecture' && <p className="workflow-note">LLM lập kế hoạch. Jina tạo vector theo lô, SVM gán nhãn, rồi các Research Agent có thể gọi Tavily trước khi gộp kết quả.</p>}
    {currentRun?.snapshot.status === 'done' && <a className="text-link trace-report-link" href={hrefFor('reports', currentRun.id)}>Đọc báo cáo <ArrowRight size={16} aria-hidden="true" /></a>}
    {view === 'timeline' && <Timeline groups={groups} run={currentRun} onSelect={setSelection} />}
    <div className="workflow-grid trace-grid" hidden={view === 'timeline'}>
      <GraphCanvas groups={groups} selected={selected.id} onSelect={setSelection} />
      <aside className="node-panel trace-inspector" aria-label="Chi tiết bước">
        <div className="node-picker"><label htmlFor="node-selection">Chọn bước để xem chi tiết</label><select id="node-selection" value={selected.id} onChange={(event) => {
          const id = event.target.value;
          setSelection(id);
          const grid = event.currentTarget.closest('.trace-grid');
          const step = Array.from(grid?.querySelectorAll<HTMLElement>('.trace-node') ?? []).find((node) => node.dataset.nodeId === id || 'search-' + node.dataset.nodeId === id);
          const viewport = step?.closest<HTMLElement>('.trace-viewport');
          if (step && viewport) {
            const nodeBox = step.getBoundingClientRect();
            const viewBox = viewport.getBoundingClientRect();
            if (nodeBox.top < viewBox.top || nodeBox.bottom > viewBox.bottom || nodeBox.left < viewBox.left || nodeBox.right > viewBox.right) {
              viewport.scrollBy(nodeBox.left - viewBox.left - 18, nodeBox.top - viewBox.top - 18);
            }
          }
        }}>{nodes.map((node) => <option value={node.id} key={node.id}>{node.kind === 'tool' ? 'Tavily · ' + node.role : node.title}</option>)}</select></div>
        <div className={'node-panel-title kind-' + selected.kind}><span className="node-icon"><Icon size={19} aria-hidden="true" /></span><div><h2>{selected.title}</h2><p>{selected.role}</p></div></div>
        {selected.state && <div className="node-meta"><StatusLabel status={selected.state.status} /></div>}
        <NodeDetails key={selected.id} node={selected} run={currentRun} />
      </aside>
    </div>
  </div>;
}
