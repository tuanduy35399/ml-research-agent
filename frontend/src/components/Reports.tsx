import { ArrowRight, ArrowUpRight, BookOpenText, Check, Clipboard, Download, FileText, Search } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { downloadReport, reportMarkdown } from '../services/reportExport';
import { hrefFor } from '../state/useRoute';
import type { ResearchRun } from '../types';
import { formatDate, PageHeading, RunCode } from './shared';

function goTo(id: string) {
  const target = document.getElementById(id);
  target?.focus({ preventScroll: true });
  target?.scrollIntoView({ block: 'start' });
}

function ReportReader({ run }: { run: ResearchRun }) {
  const [copyStatus, setCopyStatus] = useState<'idle' | 'done' | 'error'>('idle');
  const { report } = run;

  async function copy() {
    try {
      await navigator.clipboard.writeText(reportMarkdown(run));
      setCopyStatus('done');
    } catch { setCopyStatus('error'); }
  }

  return <div className="report-reader">
    <div className="reader-actions">
      <span className="reader-provenance"><FileText size={16} aria-hidden="true" />Báo cáo mô phỏng</span>
      <div className="actions"><button className="button button-secondary" onClick={copy}>{copyStatus === 'done' ? <Check size={16} aria-hidden="true" /> : <Clipboard size={16} aria-hidden="true" />}{copyStatus === 'done' ? 'Đã sao chép' : 'Sao chép'}</button><button className="button button-primary" onClick={() => downloadReport(run)}><Download size={16} aria-hidden="true" />Tải Markdown</button></div>
    </div>
    <span className="sr-only" role="status">{copyStatus === 'done' ? 'Đã sao chép báo cáo Markdown.' : ''}</span>
    {copyStatus === 'error' && <p className="form-error" role="alert">Trình duyệt chưa cho phép sao chép. Bạn có thể tải báo cáo Markdown.</p>}
    <article className="report-document" aria-labelledby="report-title">
      <header><h2 id="report-title" tabIndex={-1}>{report.title}</h2><p className="report-date">{formatDate(run.startedAt)} <span className="meta-separator" aria-hidden="true">·</span> <RunCode id={run.id} /> <span className="meta-separator" aria-hidden="true">·</span> {report.sources.length} nguồn minh họa</p>
        <div className="report-prompt"><strong>Câu hỏi ban đầu</strong><p>{run.query}</p></div>
      </header>
      <nav className="report-toc" aria-label="Mục lục báo cáo"><h3>Mục lục</h3><ol>{report.sections.map((section) => <li key={section.id}><button type="button" className="text-link" onClick={() => goTo(`section-${section.id}`)}>{section.title}</button></li>)}<li><button type="button" className="text-link" onClick={() => goTo('report-references')}>Nguồn tham khảo</button></li></ol></nav>
      <div className="report-body">
      {report.sections.map((section) => <section className="report-section" key={section.id} aria-labelledby={`section-${section.id}`}>
        <h3 id={`section-${section.id}`} tabIndex={-1}>{section.title}</h3>
        {section.paragraphs.map((paragraph, index) => <p key={index}>{paragraph}{index === section.paragraphs.length - 1 && section.sourceIds.map((id) => {
          const number = report.sources.findIndex((source) => source.id === id) + 1;
          if (!number) return null;
          return <button type="button" className="citation" key={id} aria-label={`Xem nguồn minh họa ${number}`} title={report.sources[number - 1].publisher} onClick={() => goTo(`reference-${id}`)}>{number}</button>;
        })}</p>)}
      </section>)}
      <section className="report-section report-references" aria-labelledby="report-references"><h3 id="report-references" tabIndex={-1}>Nguồn tham khảo</h3>
        {report.sources.length ? <><p>Liên kết minh họa. Nội dung trong phiên chưa được đối chiếu với các trang này.</p><ol>{report.sources.map((source) => <li key={source.id} id={`reference-${source.id}`} tabIndex={-1}><a href={source.url} target="_blank" rel="noreferrer"><div><strong>{source.publisher}</strong><span>{source.title}</span></div><ArrowUpRight size={16} aria-hidden="true" /></a></li>)}</ol></> : <p>Chưa có nguồn tham khảo cho đề tài tùy chỉnh trong phiên này.</p>}
      </section>
      <a className="text-link" href={hrefFor('research', run.id)}>Xem phiên nghiên cứu <ArrowRight size={16} aria-hidden="true" /></a>
      </div>
    </article>
  </div>;
}

export function Reports({ reports, runId }: { reports: ResearchRun[]; runId?: string }) {
  const [filter, setFilter] = useState('');
  const openFromLibrary = useRef(false);
  const selected = reports.find((run) => run.id === runId) ?? (!runId ? reports[0] : undefined);
  const normalized = filter.trim().toLocaleLowerCase('vi');
  const visible = reports.filter((run) => `${run.title} ${run.query}`.toLocaleLowerCase('vi').includes(normalized));

  useEffect(() => {
    if (!openFromLibrary.current) return;
    openFromLibrary.current = false;
    const frame = requestAnimationFrame(() => goTo('report-title'));
    return () => cancelAnimationFrame(frame);
  }, [runId]);

  return <div className="page-width page-standard reports-page">
    <PageHeading title="Research Reports" detail="Đọc báo cáo, đối chiếu nguồn và tải bản Markdown của từng phiên." />
    {reports.length ? <div className="reports-grid">
      <section className="report-library" aria-labelledby="report-library-title">
        <div className="section-head"><h2 id="report-library-title">Báo cáo đã lưu</h2><span>{reports.length}</span></div>
        <form className="report-search" role="search" onSubmit={(event: FormEvent<HTMLFormElement>) => event.preventDefault()}><Search size={16} aria-hidden="true" /><input type="search" aria-label="Tìm báo cáo" placeholder="Tìm báo cáo…" value={filter} onChange={(event) => setFilter(event.target.value)} /></form>
        <ul>{visible.map((run) => <li key={run.id}><a href={hrefFor('reports', run.id)} aria-current={selected?.id === run.id ? 'true' : undefined} onClick={(event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          if (run.id === runId) { event.preventDefault(); goTo('report-title'); }
          else openFromLibrary.current = true;
        }}><FileText size={16} aria-hidden="true" /><span><strong>{run.report.title}</strong><small>{formatDate(run.startedAt)}</small></span></a></li>)}</ul>
        {!visible.length && <p className="empty-copy" role="status">Không tìm thấy báo cáo phù hợp.</p>}
      </section>
      {selected ? <ReportReader key={selected.id} run={selected} /> : <div className="empty-block"><BookOpenText size={25} aria-hidden="true" /><h2>Báo cáo chưa sẵn sàng</h2><p>Chọn một báo cáo đã lưu hoặc quay lại theo dõi phiên nghiên cứu.</p>{runId && <a className="text-link" href={hrefFor('research', runId)}>Xem phiên nghiên cứu <ArrowRight size={16} aria-hidden="true" /></a>}</div>}
    </div> : <div className="empty-block"><BookOpenText size={25} aria-hidden="true" /><h2>Chưa có báo cáo</h2><p>Hãy hoàn thành một phiên nghiên cứu để lưu báo cáo đầu tiên.</p><a className="button button-primary" href={hrefFor('research')}>Bắt đầu nghiên cứu <ArrowRight size={16} aria-hidden="true" /></a></div>}
  </div>;
}
