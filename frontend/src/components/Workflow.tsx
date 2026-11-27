import { ArrowRight, Braces, ChartNoAxesColumnIncreasing, ChevronDown, FileText, Focus, GitBranch, Globe, List, Maximize, Minimize, Minus, Network, PanelRight, Plus, ScanText, Workflow as WorkflowIcon } from 'lucide-react';
import { useEffect, useId, useRef, useState, type PointerEvent } from 'react';
import { workflowGroups, workflowLayout, workflowMetrics, workflowNodeWidth, type WorkflowGroup, type WorkflowNode } from '../services/workflowModel';
import { hrefFor } from '../state/useRoute';
import type { ResearchRun } from '../types';
import { formatDuration, MarkdownContent, PageHeading, RunCode, SessionStopButton, StatusLabel, statusLabels } from './shared';

const icons = { input: ScanText, llm: Braces, data: FileText, ml: ChartNoAxesColumnIncreasing, agent: GitBranch, tool: Globe, output: FileText };
const clock = new Intl.DateTimeFormat('vi-VN', { timeStyle: 'medium', timeZone: 'Asia/Ho_Chi_Minh' });
const integer = new Intl.NumberFormat('vi-VN');
const searchEndLabels: Record<string, string> = {
  sufficient: 'Đã đủ thông tin',
  insufficient: 'Nguồn hiện có chưa đủ căn cứ',
  completed: 'Agent đã kết thúc tìm kiếm',
  budget: 'Đạt giới hạn tìm kiếm',
  no_new_results: 'Không tìm thấy thông tin mới',
  timeout: 'Hết thời gian',
  provider_error: 'Nhà cung cấp tìm kiếm gặp lỗi',
  cancelled: 'Người dùng yêu cầu dừng',
};

function SearchFacts({ metrics }: { metrics: ReturnType<typeof workflowMetrics> }) {
  return <>
    {metrics.providerCalls !== undefined
      ? <div><dt>Lượt gọi Tavily</dt><dd>{integer.format(metrics.providerCalls)}</dd></div>
      : metrics.invocations !== undefined && <div><dt>Lượt dùng công cụ đã ghi</dt><dd>{integer.format(metrics.invocations)}</dd></div>}
    {metrics.rawResults !== undefined && <div><dt>Kết quả thô</dt><dd>{integer.format(metrics.rawResults)}</dd></div>}
    <div><dt>URL duy nhất</dt><dd>{integer.format(metrics.uniqueUrls)}</dd></div>
    {metrics.selectedSources !== undefined && <div><dt>Nguồn được chọn</dt><dd>{integer.format(metrics.selectedSources)}</dd></div>}
    {metrics.citedSources !== undefined && <div><dt>Nguồn được trích dẫn</dt><dd>{integer.format(metrics.citedSources)}</dd></div>}
  </>;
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
      {node.kind === 'agent' && node.tool && node.summary && <div><dt>Nhãn chủ đề</dt><dd>{node.summary}</dd></div>}
      {node.queued && <div><dt>Đang chờ lượt</dt><dd>Các nhánh khác đang xử lý</dd></div>}
      {node.search && <SearchFacts metrics={node.search} />}
      {node.searchEndReason && searchEndLabels[node.searchEndReason] && <div><dt>Kết thúc tìm kiếm</dt><dd>{searchEndLabels[node.searchEndReason]}</dd></div>}
    </dl>
    {state?.status === 'error' && <p className="trace-error">{state.error ?? run?.error ?? 'Không hoàn thành bước này.'}</p>}
    {node.input && <details className="trace-field" open><summary>Đầu vào</summary><p>{node.input}</p></details>}
    {(node.output || !!state?.preview?.length) && <details className="trace-field" open><summary>Đầu ra</summary>
      {node.output && (node.kind === 'agent' ? <MarkdownContent compact>{node.output}</MarkdownContent> : <p>{node.output}</p>)}
      {!!state?.preview?.length && <p>Mẫu vector đầu tiên <code>[{state.preview.map((value) => value.toFixed(3)).join(', ')}, …]</code></p>}
    </details>}
    {!!node.calls?.length && <details className="trace-field" open><summary>Hoạt động Tavily ({node.calls.length})</summary>
      <ol className="trace-calls">{node.calls.map((call) => <li key={call.id}>
        <div><strong>Lượt {call.id}</strong><StatusLabel status={call.status} compact /></div>
        <p>{[
          call.startedAt !== undefined && clock.format(call.startedAt),
          call.elapsed != null && formatDuration(call.elapsed),
          call.providerCalls !== undefined && integer.format(call.providerCalls) + ' lượt gọi Tavily',
          call.rawResultCount !== undefined && integer.format(call.rawResultCount) + ' kết quả thô',
          call.uniqueResultCount !== undefined && integer.format(call.uniqueResultCount) + ' URL duy nhất',
          call.rawResultCount === undefined && call.resultCount !== undefined && integer.format(call.resultCount) + ' kết quả đã ghi',
        ].filter(Boolean).join(' · ')}</p>
        {call.error && <p className="trace-error">{call.error}</p>}
      </li>)}</ol>
    </details>}
    {!!node.sources?.length && <details className="trace-field"><summary>Nguồn đã truy xuất ({node.sources.length})</summary>
      <ul className="trace-sources">{node.sources.map((source) => <li key={source.id}><a href={source.url} target="_blank" rel="noreferrer">{source.title}</a><small>{source.publisher}</small></li>)}</ul>
    </details>}
    {node.id === 'final' && run?.snapshot.status === 'done' && <a className="text-link" href={hrefFor('reports', run.id)}>Đọc báo cáo <ArrowRight size={16} aria-hidden="true" /></a>}
  </div>;
}

function GraphCanvas({ groups, selected, live, inspector, inspectorId, onSelect, onToggleInspector }: {
  groups: WorkflowGroup[]; selected?: string; live: boolean; inspector: boolean; inspectorId: string;
  onSelect: (id: string) => void; onToggleInspector: () => void;
}) {
  const { width, height, positioned, edges, bands } = workflowLayout(groups, live);
  const arrowId = useId();
  const viewport = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const interacted = useRef(false);
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [fullscreen, setFullscreen] = useState(false);

  useEffect(() => {
    const box = viewport.current;
    if (!box) return;
    const observer = new ResizeObserver(() => {
      if (!interacted.current && box.clientWidth) setZoom(Math.min(1, Math.max(.78, (box.clientWidth - 8) / width)));
    });
    observer.observe(box);
    return () => observer.disconnect();
  }, [width]);

  useEffect(() => {
    function syncFullscreen() {
      setFullscreen(document.fullscreenElement === panel.current?.closest('.trace-grid'));
    }
    document.addEventListener('fullscreenchange', syncFullscreen);
    return () => document.removeEventListener('fullscreenchange', syncFullscreen);
  }, []);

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
      <button className="trace-inspector-toggle" type="button" aria-expanded={inspector} aria-controls={inspectorId} onClick={onToggleInspector}>
        <PanelRight size={16} aria-hidden="true" />{inspector ? 'Ẩn chi tiết' : 'Mở chi tiết'}
      </button>
      <div className="trace-zoom" role="group" aria-label="Điều khiển sơ đồ">
        <button className="icon-button" type="button" aria-label="Thu nhỏ" title="Thu nhỏ" onClick={() => changeZoom(zoom / 1.2)} disabled={zoom <= .24}><Minus size={16} /></button>
        <output aria-label="Tỷ lệ hiển thị">{Math.round(zoom * 100)}%</output>
        <button className="icon-button" type="button" aria-label="Phóng to" title="Phóng to" onClick={() => changeZoom(zoom * 1.2)} disabled={zoom >= 1.5}><Plus size={16} /></button>
        <button className="icon-button" type="button" aria-label="Vừa khung nhìn" title="Vừa khung nhìn" onClick={fit}><Focus size={17} /></button>
        {document.fullscreenEnabled && <button className="icon-button" type="button" aria-label={fullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình'}
          title={fullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình'} onClick={toggleFullscreen}>
          {fullscreen ? <Minimize size={16} /> : <Maximize size={16} />}
        </button>}
      </div>
    </div>
    <div ref={viewport} className="graph-viewport trace-viewport" tabIndex={0} aria-label="Sơ đồ có thể cuộn" role="region"
      onPointerDown={startPan} onPointerMove={pan} onLostPointerCapture={() => { drag.current = null; }}>
      <div className="trace-world-size" style={{ width: width * zoom, height: height * zoom }}>
        <div className="graph-world" style={{ width, height, transform: 'scale(' + zoom + ')' }}>
          {bands.map((band) => <div key={band.title} className="trace-band" style={{ top: band.y, height: band.height }}>
            <span>{band.title}</span>{band.empty && <p>{band.empty}</p>}
          </div>)}
          <svg viewBox={'0 0 ' + width + ' ' + height} className="graph-edges" aria-hidden="true">
            <defs><marker id={arrowId} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M1,1 L7,4 L1,7" /></marker></defs>
            {edges.map(({ path, active, arrow }) => <path key={path} className={active ? 'edge-active' : undefined}
              d={path} markerEnd={arrow ? 'url(#' + arrowId + ')' : undefined} />)}
          </svg>
          {positioned.map(({ node, x, y, height }) => {
            const Icon = icons[node.kind];
            const tool = node.tool;
            return <div key={node.id} className={'graph-node trace-node kind-' + node.kind + (node.state ? ' node-' + node.state.status : '')}
              style={{ left: x, top: y, width: workflowNodeWidth, height }} data-node-id={node.id}>
              <button type="button" className="trace-node-main" aria-pressed={selected === node.id} onClick={() => onSelect(node.id)}>
                <span className="node-icon"><Icon size={16} aria-hidden="true" /></span>
                <span className="trace-node-title"><strong>{node.title}</strong><small title={node.summary ?? node.role}>{node.summary ?? node.role}</small></span>
                {node.state && <span className="trace-node-status">
                  {node.queued ? <small className="trace-queue">Đang chờ lượt</small> : <StatusLabel status={node.state.status} compact />}
                  {node.state.elapsed != null && <small>{formatDuration(node.state.elapsed)}</small>}
                </span>}
              </button>
              {tool && <button className="graph-tool" type="button" aria-pressed={selected === tool.id} onClick={() => onSelect(tool.id)}>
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
  const startedAt = node.state?.startedAt;
  const endedAt = node.state?.endedAt;
  const time = startedAt !== undefined
    ? clock.format(startedAt) + (endedAt !== undefined ? ' – ' + clock.format(endedAt) : '')
    : endedAt !== undefined ? 'Kết thúc lúc ' + clock.format(endedAt) : undefined;
  return <details className="timeline-step">
    <summary onClick={() => onSelect(node.id)}>
      <span className={'node-icon kind-' + node.kind}><Icon size={17} aria-hidden="true" /></span>
      <span><strong>{node.title}</strong><small>{node.summary ?? node.role}</small>
        {time && <small className="timeline-time">{time}</small>}
        {node.queued && <small>Đang chờ lượt chạy</small>}
      </span>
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
    {group.nodes.map((node) => <div className={node.tool ? 'timeline-branch' : undefined} key={node.id}>
      <TimelineStep node={node} run={run} onSelect={onSelect} />
      {node.tool && <TimelineStep node={node.tool} run={run} onSelect={onSelect} />}
    </div>)}
  </li>)}
    {(run?.snapshot.status === 'cancelled' || run?.snapshot.status === 'cancelling') && <li className="timeline-stop">
      <h2>{run.snapshot.status === 'cancelled' ? 'Đã dừng nghiên cứu' : 'Đang dừng nghiên cứu'}</h2>
      {run.snapshot.cancelRequestedAt !== undefined && <p>Yêu cầu dừng lúc {clock.format(run.snapshot.cancelRequestedAt)}</p>}
      {run.snapshot.endedAt !== undefined && <p>Kết thúc lúc {clock.format(run.snapshot.endedAt)}</p>}
    </li>}
  </ol>;
}

function RunSummary({ run }: { run: ResearchRun }) {
  const metrics = workflowMetrics(run);
  const agentsDone = run.tasks.filter((task) => run.snapshot.tasks[task.id]?.agent.status === 'done').length;
  const calls = metrics.providerCalls ?? metrics.invocations;
  return <dl className="trace-run-summary">
    <div><dt>Trạng thái</dt><dd><StatusLabel status={run.snapshot.status} compact /></dd></div>
    <div><dt>Agent hoàn thành</dt><dd>{agentsDone}/{run.tasks.length}</dd></div>
    {calls !== undefined && <div><dt>{metrics.providerCalls !== undefined ? 'Lượt gọi Tavily' : 'Lượt dùng công cụ đã ghi'}</dt><dd>{integer.format(calls)}</dd></div>}
    {metrics.rawResults !== undefined && <div><dt>Kết quả thô</dt><dd>{integer.format(metrics.rawResults)}</dd></div>}
    <div><dt>URL duy nhất</dt><dd>{integer.format(metrics.uniqueUrls)}</dd></div>
    {metrics.citedSources !== undefined && <div><dt>Nguồn được trích dẫn</dt><dd>{integer.format(metrics.citedSources)}</dd></div>}
    {metrics.duration !== undefined && <div><dt>Thời gian thực thi</dt><dd>{formatDuration(metrics.duration)}</dd></div>}
  </dl>;
}

export function Workflow({ run, onStop }: { run?: ResearchRun; onStop: (id: string) => void }) {
  const [view, setView] = useState<'graph' | 'timeline' | 'architecture'>(() => run && matchMedia('(max-width: 600px)').matches ? 'timeline' : run ? 'graph' : 'architecture');
  const [selection, setSelection] = useState('query');
  const [inspector, setInspector] = useState(false);
  const inspectorId = useId();
  const currentRun = view === 'architecture' ? undefined : run;
  const groups = workflowGroups(currentRun);
  const nodes = groups.flatMap((group) => group.nodes.flatMap((node) => node.tool ? [node, node.tool] : [node]));
  const selected = nodes.find((node) => node.id === selection) ?? nodes[0];
  const Icon = icons[selected.kind];

  return <div className="page-width page-standard workflow-page">
    <PageHeading title="Agent Workflow" detail={run ? 'Chọn một bước để xem đầu vào, đầu ra và thời gian xử lý.' : 'Mở một phiên từ lịch sử để theo dõi quá trình thực thi.'}
      action={run && <a className="button button-secondary" href={hrefFor('research', run.id)}>Về phiên nghiên cứu <ArrowRight size={17} aria-hidden="true" /></a>} />
    {run && <div className="trace-run">
      <div className="trace-run-header">
        <div className="trace-run-caption">
          <p title={run.query}>{run.query}</p>
          <div className="trace-run-meta"><RunCode id={run.id} /><span>{run.mode === 'live' ? 'API thật' : 'Demo'}</span></div>
        </div>
        <SessionStopButton run={run} onStop={onStop} />
      </div>
      <RunSummary run={run} />
    </div>}
    {currentRun?.error && <p className="notice notice-error" role="alert">{currentRun.error}</p>}
    <div className="trace-toolbar">
      {run && <div className="segmented" aria-label="Chế độ xem workflow" role="group">
        <button type="button" aria-pressed={view === 'graph'} onClick={() => setView('graph')}><WorkflowIcon size={15} aria-hidden="true" />Sơ đồ</button>
        <button type="button" aria-pressed={view === 'timeline'} onClick={() => setView('timeline')}><List size={16} aria-hidden="true" />Timeline</button>
        <button type="button" aria-pressed={view === 'architecture'} onClick={() => setView('architecture')}><Network size={15} aria-hidden="true" />Kiến trúc</button>
      </div>}
      {view === 'architecture' && <span>Pipeline Python</span>}
      {currentRun?.snapshot.status === 'done' && <a className="text-link" href={hrefFor('reports', currentRun.id)}>Đọc báo cáo <ArrowRight size={16} aria-hidden="true" /></a>}
    </div>
    {view === 'timeline' && <Timeline groups={groups} run={currentRun} onSelect={setSelection} />}
    <div className={'workflow-grid trace-grid' + (inspector ? ' trace-grid-inspecting' : '')} hidden={view === 'timeline'}>
      <GraphCanvas groups={groups} selected={inspector ? selected.id : undefined} live={currentRun?.snapshot.status === 'running'}
        inspector={inspector} inspectorId={inspectorId}
        onSelect={(id) => { setSelection(id); setInspector(true); }} onToggleInspector={() => setInspector(!inspector)} />
      <aside id={inspectorId} className="node-panel trace-inspector" aria-label="Chi tiết bước" hidden={!inspector}>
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
