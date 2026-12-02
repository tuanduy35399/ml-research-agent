import { ArrowRight, Braces, ChartNoAxesColumnIncreasing, Check, Cpu, Database, FileText, Focus, GitBranch, Globe, Grid3X3, Hand, Maximize, MessageSquareText, Minimize, Minus, Plus, ScatterChart, X } from 'lucide-react';
import { createElement, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { mlService } from '../services/mlService';
import { workflowGroups, workflowLayout, workflowMetrics, type NetworkEdge, type WorkflowNode } from '../services/workflowModel';
import { hrefFor } from '../state/useRoute';
import { isActive, type MLOverview, type ResearchRun } from '../types';
import { sessionTitle } from './SessionHistory';
import { formatDuration, MarkdownContent, PageHeading, RunCode, SessionStopButton, StatusLabel, statusLabels } from './shared';

type SelectStep = (id: string, button: HTMLButtonElement) => void;
type CanvasPoint = { x: number; y: number };

function limitPan(value: number, viewport: number, canvas: number) {
  const visible = Math.min(96, viewport / 2, canvas / 2);
  return Math.max(visible - canvas, Math.min(value, viewport - visible));
}

const icons = { input: MessageSquareText, llm: Braces, data: FileText, ml: ChartNoAxesColumnIncreasing, agent: GitBranch, tool: Globe, output: FileText };
const clock = new Intl.DateTimeFormat('vi-VN', { timeStyle: 'medium', timeZone: 'Asia/Ho_Chi_Minh' });
const integer = new Intl.NumberFormat('vi-VN');
const percent = new Intl.NumberFormat('vi-VN', { style: 'percent', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const returnPulseMs = 1300;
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

function NodeDetails({ node, run, overview }: { node: WorkflowNode; run: ResearchRun; overview?: MLOverview }) {
  const state = node.state;
  const configuredEmbedding = node.id === 'embedding' ? overview?.embedding : undefined;
  const classification = node.id === 'classification';
  return <div className="trace-details">
    <dl className="trace-facts">
      {state?.startedAt !== undefined && <div><dt>Bắt đầu</dt><dd>{clock.format(state.startedAt)}</dd></div>}
      {state?.endedAt !== undefined && <div><dt>Kết thúc</dt><dd>{clock.format(state.endedAt)}</dd></div>}
      {state?.elapsed != null && <div><dt>Thời lượng</dt><dd>{formatDuration(state.elapsed)}</dd></div>}
      {state?.model && <div><dt>Mô hình</dt><dd>{state.model}</dd></div>}
      {!state.model && configuredEmbedding && <div><dt>Mô hình cấu hình</dt><dd>{configuredEmbedding.model}</dd></div>}
      {classification && <div><dt>Mô hình</dt><dd>SVM đã huấn luyện</dd></div>}
      {classification && !!overview?.distribution.length && <div><dt>Số lớp</dt><dd>{integer.format(overview.distribution.length)}</dd></div>}
      {state?.batchSize !== undefined && <div><dt>Số vector</dt><dd>{integer.format(state.batchSize)}</dd></div>}
      {state?.dimensions && <div><dt>Số chiều</dt><dd>{state.dimensions.toLocaleString('vi-VN')}</dd></div>}
      {!state.dimensions && configuredEmbedding && <div><dt>Số chiều cấu hình</dt><dd>{integer.format(configuredEmbedding.dimensions)}</dd></div>}
      {node.kind === 'agent' && node.tool && node.summary && <div><dt>Nhãn chủ đề</dt><dd>{node.summary}</dd></div>}
      {node.queued && <div><dt>Chờ đến lượt</dt><dd>Các nhánh khác đang xử lý</dd></div>}
      {node.search && <SearchFacts metrics={node.search} />}
      {node.searchLimit !== undefined && <div><dt>Giới hạn mỗi Agent</dt><dd>{integer.format(node.searchLimit)}</dd></div>}
      {node.searchEndReason && searchEndLabels[node.searchEndReason] && <div><dt>Kết thúc tìm kiếm</dt><dd>{searchEndLabels[node.searchEndReason]}</dd></div>}
    </dl>
    {state.status === 'error' && <p className="trace-error">{state.error ?? run.error ?? 'Không hoàn thành bước này.'}</p>}
    {node.input && <details className="trace-field" open><summary>Đầu vào</summary><p>{node.input}</p></details>}
    {(node.output || !!state?.preview?.length) && <details className="trace-field" open><summary>Đầu ra</summary>
      {node.output && (node.kind === 'agent' ? <MarkdownContent compact>{node.output}</MarkdownContent> : <p>{node.output}</p>)}
      {!!state?.preview?.length && <p>Mẫu vector đầu tiên <code>[{state.preview.map((value) => value.toFixed(3)).join(', ')}, …]</code></p>}
    </details>}
    {!!node.predictions?.length && <details className="trace-field" open>
      <summary>Đầu ra · {integer.format(node.predictions.length)} nhãn dự đoán</summary>
      <ol className="trace-predictions">{node.predictions.map(({ agent, question, topic }) => <li key={agent}>
        <strong>{topic}</strong><small>{agent}</small><p>{question}</p>
      </li>)}</ol>
    </details>}
    {node.kind === 'tool' && !!node.calls?.length && <p className="trace-query-note">Snapshot chưa ghi nội dung truy vấn Tavily.</p>}
    {!!node.calls?.length && <details className="trace-field" open><summary>Hoạt động Tavily ({node.calls.length})</summary>
      <ol className="trace-calls">{node.calls.map((call) => <li key={call.id}>
        <div><strong>Lượt {call.id}</strong><StatusLabel status={call.status} compact /></div>
        <p>{[
          call.startedAt !== undefined && clock.format(call.startedAt),
          call.endedAt !== undefined && 'Kết thúc ' + clock.format(call.endedAt),
          call.elapsed != null && formatDuration(call.elapsed),
          call.providerCalls !== undefined && integer.format(call.providerCalls) + ' lượt gọi Tavily',
          call.providerCalls !== undefined && call.providerCalls > 1 && integer.format(call.providerCalls - 1) + ' lần thử lại',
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
  </div>;
}

function ModelDetails({ overview, failed }: { overview?: MLOverview; failed: boolean }) {
  const svm = overview?.metrics.find(({ name }) => name === 'SVM');
  // The classification report belongs to the model selected by validation.
  const macro = overview?.selectedModel === 'SVM'
    ? overview.classificationReport.match(/^\s*macro avg\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+\d/m) : undefined;
  return <div className="trace-details trace-model-details">
    <dl className="trace-facts">
      <div><dt>Mô hình</dt><dd>SVM</dd></div>
      <div><dt>Thuật toán</dt><dd>Support Vector Machine</dd></div>
      {overview && <>
        <div><dt>Dataset huấn luyện</dt><dd>{overview.dataset}</dd></div>
        <div><dt>Số chiều đặc trưng</dt><dd>{integer.format(overview.embedding.dimensions)}</dd></div>
        <div><dt>Số lớp</dt><dd>{integer.format(overview.distribution.length)}</dd></div>
        <div><dt>Tệp mô hình</dt><dd>{overview.modelReady ? <code>topic_classifier.joblib</code> : 'Không tìm thấy tệp'}</dd></div>
      </>}
    </dl>
    {svm && <section className="trace-field">
      <h3>Kết quả trên tập test</h3>
      <dl className="trace-facts">
        <div><dt>Accuracy</dt><dd>{percent.format(svm.accuracy)}</dd></div>
        {macro && <>
          <div><dt>Macro Precision</dt><dd>{percent.format(Number(macro[1]))}</dd></div>
          <div><dt>Macro Recall</dt><dd>{percent.format(Number(macro[2]))}</dd></div>
        </>}
        <div><dt>Macro-F1</dt><dd>{percent.format(svm.macroF1)}</dd></div>
      </dl>
    </section>}
    {!overview && <p role="status">{failed ? 'Không tải được thông tin đánh giá mô hình.' : 'Đang tải thông tin mô hình…'}</p>}
    <a className="text-link" href={hrefFor('ml')}>Xem ML Dashboard <ArrowRight size={16} aria-hidden="true" /></a>
  </div>;
}

function CardTitle({ icon: Icon, title, detail }: { icon: typeof Cpu; title: string; detail: string }) {
  return <span className="trace-card-title">
    <span className="node-icon"><Icon size={20} aria-hidden="true" /></span>
    <span><strong>{title}</strong><small title={detail}>{detail}</small></span>
  </span>;
}

function StepRow({ node, selected, onSelect }: { node: WorkflowNode; selected?: string; onSelect: SelectStep }) {
  const status = statusLabels[node.state.status];
  return <button className={'trace-step step-' + node.state.status} type="button" aria-pressed={selected === node.id}
    onClick={(event) => onSelect(node.id, event.currentTarget)}>
    <span>
      <strong>{node.title}</strong><small>{node.summary ?? node.role}</small>
      {node.state.elapsed != null && node.id === 'planner' && <small>{formatDuration(node.state.elapsed)}</small>}
    </span>
    <span className="trace-step-status" title={status}>
      <StatusLabel status={node.state.status} compact />
    </span>
  </button>;
}

function TavilyBudget({ node, selected, onSelect }: { node: WorkflowNode; selected?: string; onSelect: SelectStep }) {
  const used = node.search?.providerCalls;
  const limit = node.searchLimit;
  const amount = used === undefined ? 'Chưa có số lượt' : limit ? `${used}/${limit} lượt` : `${used} lượt`;
  return <button className="trace-tavily" type="button" aria-pressed={selected === node.id}
    onClick={(event) => onSelect(node.id, event.currentTarget)}>
    <span className="trace-tavily-head"><strong><Globe size={12} aria-hidden="true" />Tavily</strong><small>{amount}</small></span>
    {limit !== undefined && used !== undefined && <span className="trace-budget" aria-hidden="true">
      {Array.from({ length: limit }, (_, index) => <span key={index} className={index < used ? 'is-used' : undefined} />)}
    </span>}
  </button>;
}

function AgentCard({ node, selected, focused, muted, now, onSelect }: {
  node: WorkflowNode; selected?: string; focused: boolean; muted: boolean; now: number; onSelect: SelectStep;
}) {
  const elapsed = node.state.elapsed ?? (node.state.status === 'running' && node.state.startedAt !== undefined
    ? Math.max(0, now - node.state.startedAt) : undefined);
  return <article className={`trace-card trace-agent agent-${node.state.status}${focused ? ' agent-selected' : ''}${muted ? ' card-muted' : ''}`}
    data-network-card={node.id} data-node-id={node.id}>
    <button className="trace-agent-main" type="button" aria-pressed={selected === node.id}
      onClick={(event) => onSelect(node.id, event.currentTarget)}>
      <CardTitle icon={GitBranch} title={node.title} detail={node.summary ?? 'Chờ phân loại'} />
      <span className="trace-mission">{node.input}</span>
    </button>
    {node.tool && <TavilyBudget node={node.tool} selected={selected} onSelect={onSelect} />}
    <div className="trace-agent-status">
      <StatusLabel status={node.state.status} compact />
      <small>{node.queued ? 'Chờ đến lượt' : elapsed !== undefined ? formatDuration(elapsed) : null}</small>
    </div>
    {node.state.status === 'error' && node.state.error && <p className="trace-agent-error" title={node.state.error}>{node.state.error}</p>}
  </article>;
}

function FlowPoint({ path, burst }: { path: string; burst: boolean }) {
  const motion = useRef<SVGAnimationElement>(null);
  const fade = useRef<SVGAnimationElement>(null);
  useEffect(() => {
    motion.current?.beginElement();
    fade.current?.beginElement();
  }, []);
  return <circle className="trace-flow-point" r="3.5" opacity={burst ? 0 : 1}>
    <animateMotion ref={motion} path={path} begin="indefinite" dur={burst ? `${returnPulseMs}ms` : '3s'}
      repeatCount={burst ? '1' : 'indefinite'} fill="remove" />
    {burst && <animate ref={fade} attributeName="opacity" from="1" to="0" begin="indefinite" dur={`${returnPulseMs}ms`} />}
  </circle>;
}

function MlStep({ node, selected, muted, live, overview, onSelect }: {
  node: WorkflowNode; selected?: string; muted: boolean; live: boolean; overview?: MLOverview; onSelect: SelectStep;
}) {
  const svm = node.id === 'classification';
  const classes = overview?.distribution.length;
  const dimensions = node.state.dimensions ?? overview?.embedding.dimensions;
  const prediction = node.predictions?.length;
  const running = node.state.status === 'running' && live;
  return <button className={`trace-card trace-ml-step${svm ? ' trace-svm' : ''}${running ? ' ml-running' : ''}${muted ? ' card-muted' : ''}`}
    data-network-card={node.id} type="button" aria-pressed={selected === node.id}
    onClick={(event) => onSelect(node.id, event.currentTarget)}>
    <CardTitle icon={svm ? ScatterChart : Grid3X3} title={node.title} detail={svm ? 'Topic Classifier' : 'Jina'} />
    {svm && <span className="trace-svm-classes">Phân loại chủ đề<strong>{classes ? `${integer.format(classes)} lớp` : 'Chưa có số lớp'}</strong></span>}
    <span className="trace-ml-output">
      {svm && <small>Đầu ra</small>}
      <strong>{svm ? prediction !== undefined ? `${integer.format(prediction)} nhãn` : running ? 'Đang dự đoán' : 'Chưa có nhãn'
        : dimensions ? `${integer.format(dimensions)} chiều` : 'Chưa có số chiều'}</strong>
    </span>
    <span className="trace-ml-status">
      <StatusLabel status={node.state.status} compact />
      {node.state.elapsed != null && <small>{formatDuration(node.state.elapsed)}</small>}
    </span>
  </button>;
}

function GraphCanvas({ groups, selected, focused, live, overview, resultEvent, now, onSelect, onClear }: {
  groups: ReturnType<typeof workflowGroups>; selected?: string; focused?: string; live: boolean;
  overview?: MLOverview; resultEvent?: number; now: number; onSelect: SelectStep; onClear: () => void;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const drag = useRef<{ pointer: number; start: CanvasPoint; origin: CanvasPoint; moved: boolean } | null>(null);
  const suppressClick = useRef(false);
  const lastRevealed = useRef('');
  const [layout, setLayout] = useState({ width: 1060, height: 380, edges: [] as NetworkEdge[] });
  const [available, setAvailable] = useState({ width: 0, height: 0 });
  const [zoomLevel, setZoomLevel] = useState<number | 'fit'>();
  const [position, setPosition] = useState<CanvasPoint>();
  const [dragging, setDragging] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const branchKey = JSON.stringify(groups.agents.map(({ id }) => id));
  const fitZoom = Math.min(1.08, (available.width - 2) / layout.width, (available.height - 2) / layout.height);
  const zoom = typeof zoomLevel === 'number' ? zoomLevel : Math.max(zoomLevel === 'fit' ? .24 : .67, available.width ? fitZoom : 1);
  const width = layout.width * zoom;
  const height = layout.height * zoom;
  const centerX = available.width / 2;
  const centerY = available.height / 2;
  const centeredX = centerX - width / 2;
  const centeredY = centerY - height / 2;
  const offset = position ?? { x: centeredX, y: centeredY };

  const moveView = useCallback((x: number, y: number) => {
    setZoomLevel(zoom);
    setPosition((previous) => ({
      x: limitPan((previous?.x ?? centeredX) + x, available.width, width),
      y: limitPan((previous?.y ?? centeredY) + y, available.height, height),
    }));
  }, [zoom, centeredX, centeredY, available.width, available.height, width, height]);

  const reveal = useCallback((control: HTMLElement) => {
    const frame = viewport.current?.getBoundingClientRect();
    if (!frame) return;
    const card = control.closest('[data-network-card]')?.getBoundingClientRect();
    const bounds = card && card.width < frame.width - 24 && card.height < frame.height - 24 ? card : control.getBoundingClientRect();
    const shift = (start: number, end: number, min: number, max: number) => {
      if (start >= min && end <= max) return 0;
      if (end - start > max - min - 24) return (min + max - start - end) / 2;
      return start < min ? min + 12 - start : max - 12 - end;
    };
    const x = shift(bounds.left, bounds.right, frame.left, frame.right);
    const y = shift(bounds.top, bounds.bottom, frame.top, frame.bottom);
    if (x || y) moveView(x, y);
  }, [moveView]);

  useLayoutEffect(() => {
    const key = `${selected ?? ''}:${available.width}:${available.height}`;
    if (lastRevealed.current === key) return;
    lastRevealed.current = key;
    if (!selected || typeof zoomLevel !== 'number' || drag.current?.moved) return;
    const control = world.current?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]');
    if (control) reveal(control);
  }, [selected, available.width, available.height, zoomLevel, reveal]);

  useLayoutEffect(() => {
    const root = world.current;
    if (!root) return;
    const cards = Array.from(root.querySelectorAll<HTMLElement>('[data-network-card]'));
    function measure() {
      if (!root) return;
      const bounds = root.getBoundingClientRect();
      const { offsetWidth: width, offsetHeight: height } = root;
      if (!width || !height) return;
      const scale = bounds.width / width;
      const dimensions = new Map(cards.map((card) => {
        const rect = card.getBoundingClientRect();
        const round = (number: number) => Math.round(number / scale * 100) / 100;
        return [card.dataset.networkCard!, {
          x: round(rect.left - bounds.left), y: round(rect.top - bounds.top), width: round(rect.width), height: round(rect.height),
        }] as const;
      }));
      const edges = workflowLayout(dimensions, JSON.parse(branchKey) as string[]);
      setLayout((old) => (
        old.width === width && old.height === height && old.edges.length === edges.length
        && old.edges.every((edge, i) => edge.id === edges[i].id && edge.path === edges[i].path)
          ? old : { width, height, edges }
      ));
    }
    const observer = new ResizeObserver(measure);
    [root, ...cards].forEach((element) => observer.observe(element));
    measure();
    return () => observer.disconnect();
  }, [branchKey]);

  useLayoutEffect(() => {
    const box = viewport.current;
    if (!box) return;
    function measure() {
      if (!box) return;
      const { clientWidth: width, clientHeight: height } = box;
      setAvailable((old) => old.width === width && old.height === height ? old : { width, height });
    }
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    measure();
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const preference = matchMedia('(prefers-reduced-motion: reduce)');
    const syncMotion = (event: MediaQueryListEvent) => setReduceMotion(event.matches);
    const syncFullscreen = () => setFullscreen(document.fullscreenElement === panel.current?.closest('.trace-grid'));
    preference.addEventListener('change', syncMotion);
    document.addEventListener('fullscreenchange', syncFullscreen);
    return () => {
      preference.removeEventListener('change', syncMotion);
      document.removeEventListener('fullscreenchange', syncFullscreen);
    };
  }, []);

  useEffect(() => {
    const box = viewport.current;
    function wheel(event: WheelEvent) {
      if (event.ctrlKey || event.metaKey || (!event.deltaX && !event.deltaY)) return;
      event.preventDefault();
      const horizontal = event.shiftKey && !event.deltaX;
      const units = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? available.height : 1;
      moveView(-(horizontal ? event.deltaY : event.deltaX) * units, horizontal ? 0 : -event.deltaY * units);
    }
    box?.addEventListener('wheel', wheel, { passive: false });
    return () => box?.removeEventListener('wheel', wheel);
  }, [moveView, available.height]);

  function changeZoom(value: number) {
    const nextZoom = Math.min(1.5, Math.max(.24, value));
    const ratio = nextZoom / zoom;
    setPosition({
      x: limitPan(centerX - (centerX - offset.x) * ratio, available.width, layout.width * nextZoom),
      y: limitPan(centerY - (centerY - offset.y) * ratio, available.height, layout.height * nextZoom),
    });
    setZoomLevel(nextZoom);
  }

  function startPan(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    suppressClick.current = false;
    drag.current = { pointer: event.pointerId, start: { x: event.clientX, y: event.clientY }, origin: offset, moved: false };
  }

  function pan(event: PointerEvent<HTMLDivElement>) {
    const gesture = drag.current;
    if (!gesture || gesture.pointer !== event.pointerId) return;
    const dx = event.clientX - gesture.start.x;
    const dy = event.clientY - gesture.start.y;
    if (!gesture.moved) {
      if (Math.hypot(dx, dy) < 5) return;
      gesture.moved = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      setZoomLevel(zoom);
      setDragging(true);
    }
    setPosition({
      x: limitPan(gesture.origin.x + dx, available.width, width),
      y: limitPan(gesture.origin.y + dy, available.height, height),
    });
  }

  function finishPan(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.pointer !== event.pointerId) return;
    suppressClick.current = drag.current.moved;
    drag.current = null;
    setDragging(false);
  }

  function fit() {
    setZoomLevel('fit');
    setPosition(undefined);
  }

  async function toggleFullscreen() {
    const grid = panel.current?.closest('.trace-grid');
    try {
      if (document.fullscreenElement === grid) await document.exitFullscreen();
      else await grid?.requestFullscreen();
    } catch {
      // The browser can deny fullscreen when the window is inactive.
    }
  }

  const agents = new Map(groups.agents.map((node) => [node.id, node]));
  const related = new Set(focused ? [focused] : []);
  for (const edge of layout.edges) {
    if (edge.source === focused || edge.target === focused) {
      related.add(edge.source);
      related.add(edge.target);
    }
  }
  const muted = (id: string) => !!focused && !related.has(id);
  const cardTone = (id: string) => muted(id) ? ' card-muted' : '';
  const stageActivity = {
    input: groups.planning[0].state.status === 'running',
    embedding: groups.embedding.state.status === 'running',
    classification: groups.classification.state.status === 'running',
  };

  return <div className="graph-panel" ref={panel}>
    <div className="trace-graph-bar">
      <span className="trace-pan-hint"><Hand size={15} aria-hidden="true" />Kéo để di chuyển</span>
      <div className="trace-zoom" role="group" aria-label="Điều khiển sơ đồ">
        <button className="icon-button" type="button" aria-label="Thu nhỏ" title="Thu nhỏ" onClick={() => changeZoom(zoom / 1.2)} disabled={zoom <= .24}><Minus size={16} /></button>
        <output aria-label="Tỷ lệ hiển thị">{Math.round(zoom * 100)}%</output>
        <button className="icon-button" type="button" aria-label="Phóng to" title="Phóng to" onClick={() => changeZoom(zoom * 1.2)} disabled={zoom >= 1.5}><Plus size={16} /></button>
        <button className="icon-button" type="button" aria-label="Vừa khung" title="Vừa khung" onClick={fit}><Focus size={17} /></button>
        {document.fullscreenEnabled && <button className="icon-button" type="button" aria-label={fullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình'}
          title={fullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình'} onClick={toggleFullscreen}>
          {fullscreen ? <Minimize size={16} /> : <Maximize size={16} />}
        </button>}
      </div>
    </div>
    <div ref={viewport} className="graph-viewport trace-viewport" tabIndex={0} aria-label="Sơ đồ thực thi có thể kéo" role="region"
      data-dragging={dragging || undefined} onPointerDown={startPan} onPointerMove={pan} onPointerUp={finishPan}
      onPointerCancel={finishPan}
      onLostPointerCapture={(event) => { if (event.target === event.currentTarget) finishPan(event); }}
      onPointerLeave={(event) => { if (!drag.current?.moved) finishPan(event); }}
      onFocusCapture={(event) => {
        if (event.target instanceof HTMLButtonElement && event.target.matches(':focus-visible')) reveal(event.target);
      }}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget || event.ctrlKey || event.metaKey || event.altKey) return;
        const steps: Record<string, CanvasPoint> = {
          ArrowLeft: { x: 56, y: 0 }, ArrowRight: { x: -56, y: 0 },
          ArrowUp: { x: 0, y: 56 }, ArrowDown: { x: 0, y: -56 },
        };
        const step = steps[event.key];
        if (!step) return;
        event.preventDefault();
        moveView(step.x, step.y);
      }}
      onClickCapture={(event) => {
        if (!suppressClick.current || event.detail === 0) return;
        suppressClick.current = false;
        event.preventDefault();
        event.stopPropagation();
      }}
      onClick={(event) => { if (event.target instanceof Element && !event.target.closest('button')) onClear(); }}>
      <div className="trace-world-size" style={{ width, height, transform: `translate(${offset.x}px, ${offset.y}px)` }}>
        <div className="graph-world" ref={world} style={{ transform: `scale(${zoom})` }}>
          <svg viewBox={`0 0 ${layout.width} ${layout.height}`} className="graph-edges" aria-hidden="true">
            {layout.edges.map((edge) => {
              const agent = edge.direction === 'outbound' ? agents.get(edge.target) : agents.get(edge.source);
              const activity = live && (edge.direction === 'outbound'
                ? groups.classification.state.status === 'done' && agent?.state.status === 'running'
                : edge.direction !== 'artifact' && edge.direction !== 'return' && stageActivity[edge.direction]);
              const burst = live && edge.direction === 'return' && resultEvent !== undefined && agent?.state.status === 'done';
              const focus = focused && (edge.source === focused || edge.target === focused ? ' edge-focused' : ' edge-muted');
              const completed = edge.direction === 'return' && agent?.state.status === 'done';
              const artifact = edge.direction === 'artifact';
              return <g key={edge.id} className={'trace-edge' + (artifact ? ' edge-artifact' : '') + (activity ? ' edge-active' : '') + (completed ? ' edge-complete' : '') + (focus || '')}
                data-source={edge.source} data-target={edge.target} data-agent={agent?.id} data-direction={edge.direction} data-flow={activity ? 'activity' : burst ? 'result' : undefined}>
                <path className="trace-connection" d={edge.path} />
                {[edge.from, edge.to].map(({ x, y }, index) => <circle key={index} className="trace-port" cx={x} cy={y} r={artifact ? 2.75 : 4.25} />)}
                {!reduceMotion && (activity || burst) && <FlowPoint key={activity ? 'activity' : resultEvent} path={edge.path} burst={burst} />}
              </g>;
            })}
          </svg>
          <div className="trace-column">
            <h2>01 Đầu vào</h2>
            <button className={'trace-card trace-input' + cardTone('query')} data-network-card="query" data-node-id="query" type="button"
              aria-pressed={selected === 'query'} onClick={(event) => onSelect('query', event.currentTarget)}>
              <CardTitle icon={MessageSquareText} title={groups.query.title} detail={groups.query.role} />
              <span className="trace-received"><Check size={13} aria-hidden="true" />Đã nhận</span>
            </button>
          </div>
          <div className="trace-column">
            <h2>02 Lập kế hoạch</h2>
            <section className={'trace-card trace-cluster trace-planning' + cardTone('planning')} data-network-card="planning" aria-label="Planning">
              <CardTitle icon={Braces} title="Planning" detail="LLM" />
              <div className="trace-steps">{groups.planning.map((node) => <StepRow key={node.id} node={node} selected={selected} onSelect={onSelect} />)}</div>
            </section>
          </div>
          <div className="trace-column">
            <h2>03 Phân loại ML</h2>
            <div className="trace-ml-nodes">
              <MlStep node={groups.embedding} selected={selected} muted={muted('embedding')} live={live} overview={overview} onSelect={onSelect} />
              <div className="trace-svm-stack">
                <button className={'trace-card trace-model-artifact' + cardTone('model-artifact')} data-network-card="model-artifact" type="button"
                  aria-pressed={selected === 'model-artifact'} onClick={(event) => onSelect('model-artifact', event.currentTarget)}>
                  <CardTitle icon={Database} title="Trained Model" detail="SVM đã huấn luyện" />
                </button>
                <MlStep node={groups.classification} selected={selected} muted={muted('classification')} live={live} overview={overview} onSelect={onSelect} />
              </div>
            </div>
          </div>
          <div className="trace-column">
            <h2>04 Research Agents</h2>
            <div className="trace-agents">
              {groups.agents.map((node) => <AgentCard key={node.id} node={node} selected={selected} focused={focused === node.id}
                muted={muted(node.id)} now={now} onSelect={onSelect} />)}
              {!groups.agents.length && <p className="trace-no-agents">{live ? 'Các nhánh xuất hiện sau khi có kế hoạch.' : 'Phiên chưa tạo nhánh nghiên cứu.'}</p>}
            </div>
          </div>
          <div className="trace-column">
            <h2>05 Tổng hợp</h2>
            <section className={'trace-card trace-cluster trace-report' + cardTone('report-studio')} data-network-card="report-studio" aria-label="Report Studio">
              <CardTitle icon={FileText} title="Report Studio" detail="Tổng hợp báo cáo" />
              <div className="trace-steps">{groups.report.map((node) => <StepRow key={node.id} node={node} selected={selected} onSelect={onSelect} />)}</div>
            </section>
          </div>
        </div>
      </div>
    </div>
  </div>;
}

function RunSummary({ run, now }: { run: ResearchRun; now: number }) {
  const metrics = workflowMetrics(run);
  const agentsDone = run.tasks.filter((task) => run.snapshot.tasks[task.id]?.agent.status === 'done').length;
  const calls = metrics.providerCalls ?? metrics.invocations;
  const duration = metrics.duration ?? (isActive(run.snapshot.status) ? Math.max(0, now - run.startedAt) : undefined);
  return <dl className="trace-run-summary">
    <div><dt>Trạng thái</dt><dd><StatusLabel status={run.snapshot.status} compact /></dd></div>
    <div><dt>Agent hoàn thành</dt><dd>{agentsDone}/{run.tasks.length}</dd></div>
    {calls !== undefined && <div><dt>{metrics.providerCalls !== undefined ? 'Lượt gọi Tavily' : 'Lượt dùng công cụ đã ghi'}</dt><dd>{integer.format(calls)}</dd></div>}
    {metrics.rawResults !== undefined && <div><dt>Kết quả thô</dt><dd>{integer.format(metrics.rawResults)}</dd></div>}
    <div><dt>URL duy nhất</dt><dd>{integer.format(metrics.uniqueUrls)}</dd></div>
    {metrics.citedSources !== undefined && <div><dt>Nguồn được trích dẫn</dt><dd>{integer.format(metrics.citedSources)}</dd></div>}
    {duration !== undefined && <div><dt>Thời gian thực thi</dt><dd>{formatDuration(duration)}</dd></div>}
  </dl>;
}

function WorkflowSession({ run, onStop }: { run: ResearchRun; onStop: (id: string) => void }) {
  const [selection, setSelection] = useState<string>();
  const [overview, setOverview] = useState<MLOverview>();
  const [modelError, setModelError] = useState(false);
  const [now, setNow] = useState(Date.now);
  const [resultEvent, setResultEvent] = useState<number>();
  const aggregationAt = run.snapshot.aggregation?.startedAt;
  const previousAggregation = useRef(aggregationAt);
  const selectedControl = useRef<HTMLButtonElement | null>(null);
  const inspectorClose = useRef<HTMLButtonElement>(null);
  const live = run.snapshot.status === 'running';
  const active = isActive(run.snapshot.status);
  const groups = useMemo(() => workflowGroups(run), [run]);
  const nodes = [groups.query, ...groups.planning, groups.embedding, groups.classification,
    ...groups.agents.flatMap((node) => node.tool ? [node, node.tool] : [node]), ...groups.report];
  const selected = nodes.find((node) => node.id === selection);
  const artifactSelected = selection === 'model-artifact';
  const inspectorOpen = !!selected || artifactSelected;
  const focused = artifactSelected || selection === 'embedding' || selection === 'classification' ? selection
    : groups.agents.find((node) => node.id === selection || node.tool?.id === selection)?.id;
  const inspectorIcon = artifactSelected ? Database : selection === 'embedding' ? Grid3X3
    : selection === 'classification' ? ScatterChart : selected ? icons[selected.kind] : FileText;

  useEffect(() => {
    let mounted = true;
    mlService.overview()
      .then((data) => { if (mounted) setOverview(data); })
      .catch(() => { if (mounted) setModelError(true); });
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [active]);

  useEffect(() => {
    const changed = previousAggregation.current !== aggregationAt;
    previousAggregation.current = aggregationAt;
    if (!live || aggregationAt === undefined || !changed) return;
    // Replay only aggregation events observed while this session is open.
    setResultEvent(aggregationAt);
    const timer = window.setTimeout(() => setResultEvent(undefined), returnPulseMs);
    return () => window.clearTimeout(timer);
  }, [aggregationAt, live]);

  useEffect(() => {
    if (inspectorOpen) inspectorClose.current?.focus({ preventScroll: true });
  }, [inspectorOpen, selection]);

  function clearSelection(restoreFocus = false) {
    setSelection(undefined);
    if (!restoreFocus) return;
    const control = selectedControl.current;
    const frame = control?.closest<HTMLElement>('.trace-viewport');
    if (!control || !frame) return;
    const { left, right, top, bottom } = control.getBoundingClientRect();
    const visible = frame.getBoundingClientRect();
    const target = left >= visible.left && right <= visible.right && top >= visible.top && bottom <= visible.bottom ? control : frame;
    target.focus({ preventScroll: true });
  }

  const title = sessionTitle(run);
  return <>
    <section className="trace-run" aria-label="Phiên nghiên cứu">
      <div className="trace-run-header">
        <div className="trace-run-caption"><h2 title={title}>{title}</h2><RunCode id={run.id} /></div>
        <div className="trace-run-actions">
          <a className="button button-secondary" href={hrefFor('research', run.id)}>Về phiên nghiên cứu</a>
          <SessionStopButton run={run} onStop={onStop} />
          {run.snapshot.status === 'done' && <a className="button button-primary" href={hrefFor('reports', run.id)}>Đọc báo cáo <ArrowRight size={16} aria-hidden="true" /></a>}
        </div>
      </div>
      <RunSummary run={run} now={now} />
    </section>
    {run.error && <p className="notice notice-error trace-run-error" role="alert">{run.error}</p>}
    <div className={'trace-grid' + (inspectorOpen ? ' trace-grid-inspecting' : '')}
      onKeyDown={(event) => { if (event.key === 'Escape' && inspectorOpen && !document.fullscreenElement) clearSelection(true); }}>
      <GraphCanvas groups={groups} selected={selection} focused={focused} live={live} overview={overview} resultEvent={resultEvent} now={now}
        onSelect={(id, button) => { selectedControl.current = button; setSelection(id); }} onClear={() => clearSelection()} />
      {inspectorOpen && <aside className="node-panel trace-inspector" aria-label="Chi tiết bước">
        <div className="trace-inspector-header">
          <div className={'node-panel-title kind-' + (selected?.kind ?? 'ml')}>
            <span className="node-icon">{createElement(inspectorIcon, { size: 19, 'aria-hidden': true })}</span>
            <div><h2>{selected?.title ?? 'Trained Model'}</h2><p>{selected?.role ?? 'SVM đã huấn luyện, dùng để dự đoán chủ đề'}</p></div>
          </div>
          <button ref={inspectorClose} className="icon-button" type="button" aria-label="Đóng chi tiết" title="Đóng chi tiết" onClick={() => clearSelection(true)}><X size={19} /></button>
        </div>
        {selected ? <>
          <div className="node-meta"><StatusLabel status={selected.state.status} /></div>
          <NodeDetails key={selected.id} node={selected} run={run} overview={overview} />
        </> : <ModelDetails overview={overview} failed={modelError} />}
      </aside>}
    </div>
  </>;
}

export function Workflow({ run, onStop }: { run?: ResearchRun; onStop: (id: string) => void }) {
  return <div className="page-width page-standard workflow-page">
    <PageHeading title="Agent Workflow" detail={run ? 'Ocean Blue · Live Agent Network' : 'Theo dõi quá trình thực thi của phiên nghiên cứu.'} />
    {run ? <WorkflowSession run={run} onStop={onStop} /> : <section className="trace-empty">
      <span className="node-icon"><GitBranch size={22} aria-hidden="true" /></span>
      <h2>Chưa có phiên để hiển thị</h2>
      <p>Chọn một phiên trong lịch sử hoặc bắt đầu nghiên cứu mới.</p>
      <div>
        <a className="button button-secondary" href={hrefFor('history')}>Chọn phiên</a>
        <a className="button button-primary" href={hrefFor('research')}>Nghiên cứu mới</a>
      </div>
    </section>}
  </div>;
}
