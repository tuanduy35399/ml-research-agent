import { ArrowRight, ArrowUpRight, BrainCircuit, BriefcaseBusiness, ChartNoAxesColumnIncreasing, ChevronDown, CircleHelp, Download, FileText, GitBranch, ListTree, Network, ScanText, Search } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { suggestions } from '../data/researchExamples';
import { downloadReport } from '../services/reportExport';
import { stages } from '../services/researchService';
import { hrefFor } from '../state/useRoute';
import type { ResearchRun, ResearchSnapshot } from '../types';
import { sessionTitle } from './SessionHistory';
import { formatDate, MarkdownContent, RunCode, SessionStopButton, StatusLabel } from './shared';

const maxQuery = 1200;
const suggestionIcons = { network: Network, agent: BrainCircuit, career: BriefcaseBusiness };

export function ResearchComposer({ onStart, unavailable, busy }: { onStart: (query: string) => Promise<void>; unavailable: boolean; busy: boolean }) {
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const input = useRef<HTMLTextAreaElement>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = query.trim();
    if (trimmed.length < 8) {
      setError('Nhập câu hỏi nghiên cứu có ít nhất 8 ký tự.');
      input.current?.focus();
      return;
    }
    if (!busy) await onStart(trimmed);
  }

  return <div className="research-home page-width">
    <section aria-labelledby="research-heading">
      <header className="research-intro">
        <h1 id="research-heading">Bạn muốn nghiên cứu điều gì?</h1>
        <p>Đặt câu hỏi để theo dõi cách các Agent phân tích đề tài và tổng hợp báo cáo.</p>
      </header>
      {unavailable && <p className="notice" role="status">Không tìm thấy phiên này. Bạn có thể bắt đầu phiên mới bên dưới.</p>}
      <form className="composer" onSubmit={submit}>
        <label className="sr-only" htmlFor="research-query">Câu hỏi nghiên cứu</label>
        <textarea ref={input} id="research-query" value={query} aria-invalid={error ? true : undefined} aria-describedby={error ? 'research-error' : undefined} maxLength={maxQuery} placeholder="Nhập một câu hỏi hoặc đề tài bạn muốn tìm hiểu…" onChange={(event) => { setQuery(event.target.value); setError(''); }} onKeyDown={(event) => {
          if (!busy && (event.ctrlKey || event.metaKey) && event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); }
        }} />
        <div className="composer-footer">
          <a className="text-link composer-workflow" href={hrefFor('workflow')}><GitBranch size={16} aria-hidden="true" />Xem quy trình</a>
          <button className="button button-primary" type="submit" disabled={busy}>{busy ? "Đang tạo phiên…" : "Bắt đầu nghiên cứu"}<ArrowRight size={18} aria-hidden="true" /></button>
        </div>
      </form>
      {error && <p className="form-error" id="research-error" role="alert">{error}</p>}
    </section>
    <section className="suggestions" aria-labelledby="suggestions-heading">
      <h2 id="suggestions-heading">Chủ đề gợi ý</h2>
      <div className="suggestion-list">{suggestions.map(({ title, detail, query, icon }) => {
        const Icon = suggestionIcons[icon];
        return <button className="suggestion" key={title} onClick={() => { setQuery(query); setError(''); input.current?.focus(); }}>
          <Icon className="suggestion-icon" size={19} aria-hidden="true" />
          <span><strong>{title}</strong><small>{detail}</small></span><ArrowUpRight className="suggestion-arrow" size={16} aria-hidden="true" />
        </button>;
      })}</div>
    </section>
  </div>;
}

const stageIcons = [ListTree, Network, ChartNoAxesColumnIncreasing, Search, FileText];
const demoStageDetails = { embedding: 'Chỉ dùng Jina ở chế độ API thật', classify: 'Gán nhãn demo bằng từ khóa' };

export function ResearchSession({ run, snapshot, retry, retrying, onStop }: { run: ResearchRun; snapshot: ResearchSnapshot; retry: () => Promise<void>; retrying: boolean; onStop: (id: string) => void }) {
  const demo = run.mode === 'demo';
  const planReady = snapshot.stages.plan.status === 'done';
  const topicsReady = snapshot.stages.classify.status === 'done';
  const reportReady = snapshot.status === 'done';
  const canRetry = snapshot.status === 'error' || snapshot.status === 'cancelled';
  const title = sessionTitle(run);
  const activeTitle = stages.find((stage) => stage.id === snapshot.activeStage)?.title;
  const completedStages = Math.round(snapshot.progress * stages.length / 100) + 1;

  return <div className="page-width page-standard research-session" data-status={snapshot.status}>
    <header className="session-header">
      <div className="run-meta"><StatusLabel status={snapshot.status} /><span>{formatDate(run.startedAt)}</span><RunCode id={run.id} /><span>{demo ? 'Demo · không gọi API' : 'API thật'}</span></div>
      <h1>{title}</h1>
      {title !== run.query && <details className="original-question"><summary>Câu hỏi ban đầu</summary><p>{run.query}</p></details>}
      <div className="actions">
        {reportReady && <a className="button button-primary" href={hrefFor('reports', run.id)}>Đọc báo cáo<ArrowRight size={17} aria-hidden="true" /></a>}
        <a className="button button-secondary" href={hrefFor('workflow', run.id)}><GitBranch size={17} aria-hidden="true" />Xem workflow</a>
        <SessionStopButton run={run} onStop={onStop} />
        {canRetry && <button className="button button-primary" type="button" onClick={retry} disabled={retrying}>{retrying ? 'Đang tạo phiên…' : 'Chạy lại'}</button>}
        {reportReady && <button className="button button-secondary" type="button" onClick={() => downloadReport(run)}><Download size={17} aria-hidden="true" />Tải Markdown</button>}
      </div>
    </header>
    {snapshot.status === 'error' && <p className="notice notice-error" role="alert">{run.error ?? 'Phiên nghiên cứu gặp lỗi. Hãy thử lại.'}</p>}
    {snapshot.status === 'cancelled' && <p className="notice" role="status">Đã giữ kết quả và nguồn thu thập được trước khi dừng. Chạy lại sẽ tạo phiên mới.</p>}
    {snapshot.status === 'cancelling' && <p className="notice" role="status">Đang dừng phiên nghiên cứu…</p>}
    <div className="session-grid">
      <section className="session-tasks" aria-labelledby="tasks-heading">
        {reportReady && <div className="session-summary">
          <h2>Kết quả phiên</h2>
          <p>{run.tasks.length} nhánh hoàn thành · {run.report.sources.length} nguồn đã truy xuất</p>
          <p>{demo ? 'Báo cáo demo chưa thu thập bằng chứng trên web.' : 'Báo cáo tổng hợp kết quả nghiên cứu và nguồn web từ từng nhánh.'}</p>
        </div>}
        <div className="section-head"><h2 id="tasks-heading">Câu hỏi nghiên cứu</h2>{planReady && <span>{run.tasks.length} câu hỏi</span>}</div>
        {!planReady ? <div className="empty-inline"><CircleHelp size={19} aria-hidden="true" /><p>{canRetry ? 'Chưa có câu hỏi con cho phiên này.' : 'Các câu hỏi con sẽ xuất hiện sau khi lập kế hoạch.'}</p></div> : <div className="task-list">
          {run.tasks.map((task, index) => {
            const { agent, search } = snapshot.tasks[task.id];
            const sources = run.report.sources.filter((source) => (task.retrievedSourceIds ?? task.sourceIds).includes(source.id));
            return <details className="task-row" key={task.id}>
              <summary>
                <span className="task-index">{index + 1}</span>
                <span><strong className="task-question">{task.question}</strong><span className="task-meta">Agent {index + 1}{topicsReady && <span className="tag">{task.topic} · {demo ? "Nhãn demo" : "Nhãn SVM"}</span>}</span></span>
                <StatusLabel status={agent.status} compact /><ChevronDown className="task-chevron" size={17} aria-hidden="true" />
              </summary>
              <div className="task-details">
                <p>{task.role}</p>
                <div className="task-meta">Tìm kiếm Tavily {demo ? <StatusLabel status="skipped" compact /> : search.calls ? <StatusLabel status={search.status} compact /> : '· Phiên cũ chưa ghi trạng thái riêng'}</div>
                {agent.status === 'done' && task.summary && <MarkdownContent compact>{task.summary}</MarkdownContent>}
                {agent.status === 'error' && <p>{agent.error ?? 'Nhánh nghiên cứu gặp lỗi.'}</p>}
                {sources.length > 0 && <div className="task-sources">
                  <strong id={`sources-${task.id}`}>Nguồn đã truy xuất</strong>
                  <ul className="inline-sources" aria-labelledby={`sources-${task.id}`}>{sources.map((source) => <li key={source.id}><a href={source.url} target="_blank" rel="noreferrer">{source.publisher}<ArrowUpRight size={14} aria-hidden="true" /></a></li>)}</ul>
                </div>}
              </div>
            </details>;
          })}
        </div>}
      </section>
      <aside className="progress-panel" aria-label="Tiến độ phiên">
        <div className="section-head"><h2>Tiến độ xử lý</h2><strong>{completedStages}/{stages.length + 1} bước</strong></div>
        <progress aria-label="Số bước đã hoàn thành" max={stages.length + 1} value={completedStages} />
        <span className="sr-only" role="status">{reportReady ? 'Báo cáo đã sẵn sàng.' : canRetry ? '' : snapshot.activeStage === 'aggregation' ? 'Đang gộp kết quả.' : activeTitle}</span>
        <ol className="stage-list"><li><ScanText size={17} aria-hidden="true" /><div><strong>Nhận câu hỏi</strong><StatusLabel compact status="done" /></div></li>{stages.map((stage, index) => {
          const Icon = stageIcons[index];
          const state = snapshot.stages[stage.id];
          return <li key={stage.id} aria-current={snapshot.activeStage === stage.id ? 'step' : undefined} className={state.status === 'running' ? 'stage-current' : ''}>
            <Icon size={17} aria-hidden="true" /><div><strong>{stage.title}</strong><small>{demo && (stage.id === 'embedding' || stage.id === 'classify') ? demoStageDetails[stage.id] : stage.detail}</small><StatusLabel compact status={state.status} /></div>
          </li>;
        })}</ol>
      </aside>
    </div>
  </div>;
}
