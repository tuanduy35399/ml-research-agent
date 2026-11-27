import { ArrowRight, MoreHorizontal, Pencil, Search, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { hrefFor } from '../state/useRoute';
import { isActive, type ResearchRun } from '../types';
import { formatDate, StatusLabel } from './shared';

export type SessionAction =
  | { kind: 'stop'; ids: [string] }
  | { kind: 'rename'; ids: [string] }
  | { kind: 'delete'; ids: string[]; all?: boolean };

export function sessionTitle(run: ResearchRun) {
  if (run.title !== run.query || run.title.length <= 76) return run.title;
  const prefix = run.title.slice(0, 75);
  const space = prefix.lastIndexOf(' ');
  return (space > 52 ? prefix.slice(0, space) : prefix) + '…';
}

export function SessionOptions({ run, onAction }: { run: ResearchRun; onAction: (action: SessionAction) => void }) {
  const details = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      if (event.target instanceof Node && !details.current?.contains(event.target)) {
        setOpen(false);
      }
    }
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  function select(kind: 'rename' | 'delete') {
    setOpen(false);
    trigger.current?.focus();
    onAction({ kind, ids: [run.id] });
  }

  return <details ref={details} className="session-options" open={open} onBlur={(event) => {
    if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }} onKeyDown={(event) => {
    if (event.key === 'Escape' && open) {
      event.stopPropagation();
      setOpen(false);
      trigger.current?.focus();
    }
  }}>
    <summary ref={trigger} className="icon-button" aria-label={`Thao tác cho ${run.title}`} onClick={(event) => {
      event.preventDefault();
      setOpen(!open);
    }}><MoreHorizontal size={17} aria-hidden="true" /></summary>
    {open && <div className="session-popover">
      <button type="button" onClick={() => select('rename')}><Pencil size={15} aria-hidden="true" />Đổi tên phiên</button>
      <button className="danger-text" type="button" onClick={() => select('delete')}><Trash2 size={15} aria-hidden="true" />Xóa phiên</button>
    </div>}
  </details>;
}

export function SessionHistory({ runs, onAction }: { runs: ResearchRun[]; onAction: (action: SessionAction) => void }) {
  const [filter, setFilter] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const query = filter.trim().toLocaleLowerCase('vi');
  const visible = runs.filter((run) => `${run.title} ${run.query}`.toLocaleLowerCase('vi').includes(query));
  const activeSelection = selected.filter((id) => runs.some((run) => run.id === id));
  const eligible = visible.filter((run) => !isActive(run.snapshot.status)).map((run) => run.id);
  const allEligible = eligible.length > 0 && eligible.every((id) => activeSelection.includes(id));

  return <div className="page-width page-standard history-page">
    <header className="page-heading"><div><h1>Lịch sử nghiên cứu</h1><p>Tìm, mở và quản lý các phiên đã lưu.</p></div></header>
    {runs.length > 0 ? <>
      <div className="history-tools">
        <div className="report-search"><Search size={17} aria-hidden="true" /><input type="search" aria-label="Tìm phiên nghiên cứu" placeholder="Tìm theo tên hoặc câu hỏi…" value={filter} onChange={(event) => setFilter(event.target.value)} /></div>
        <button className="button button-stop" type="button" onClick={() => onAction({ kind: 'delete', ids: runs.map((run) => run.id), all: true })}>Xóa toàn bộ lịch sử</button>
      </div>
      <div className="history-selection">
        <label><input type="checkbox" checked={allEligible} disabled={!eligible.length} onChange={(event) => {
          const checked = event.currentTarget.checked;
          setSelected((current) => checked ? [...new Set([...current, ...eligible])] : current.filter((id) => !eligible.includes(id)));
        }} />Chọn các phiên đã kết thúc{query ? ' trong kết quả' : ''}</label>
        <span role="status">{activeSelection.length} phiên đã chọn</span>
        {activeSelection.length > 0 && <button className="button button-stop" type="button" onClick={() => onAction({ kind: 'delete', ids: activeSelection })}>Xóa các phiên đã chọn</button>}
      </div>
      {visible.length ? <ul className="history-list">{visible.map((run) => <li key={run.id}>
        <input type="checkbox" aria-label={`Chọn phiên ${run.title}`} checked={activeSelection.includes(run.id)} onChange={(event) => setSelected((current) => event.target.checked ? [...current, run.id] : current.filter((id) => id !== run.id))} />
        <a href={hrefFor('research', run.id)}><strong title={run.title}>{sessionTitle(run)}</strong><small>{formatDate(run.startedAt)} · {run.mode === 'demo' ? 'Demo' : 'API thật'}</small></a>
        <StatusLabel status={run.snapshot.status} compact />
        <SessionOptions run={run} onAction={onAction} />
      </li>)}</ul> : <p className="notice" role="status">Không có phiên nào khớp từ khóa.</p>}
    </> : <div className="empty-block"><h2>Chưa có phiên nghiên cứu</h2><p>Khi bắt đầu nghiên cứu, phiên sẽ được lưu tại đây.</p><a className="text-link" href={hrefFor('research')}>Bắt đầu nghiên cứu <ArrowRight size={16} aria-hidden="true" /></a></div>}
  </div>;
}

export function SessionDialog({ action, runs, onClose, onConfirm }: { action: SessionAction; runs: ResearchRun[]; onClose: () => void; onConfirm: (action: SessionAction, title: string) => Promise<void> }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const submitting = useRef(false);
  const firstRun = runs.find((run) => run.id === action.ids[0]);
  const [title, setTitle] = useState(firstRun ? sessionTitle(firstRun) : '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const running = runs.filter((run) => action.ids.includes(run.id) && isActive(run.snapshot.status));
  const activeCount = running.length;
  const providerNotice = running.some((run) => run.mode === 'live') ? ' Lời gọi API đã gửi có thể vẫn hoàn tất và phát sinh chi phí.' : '';
  const rename = action.kind === 'rename';
  const stopping = action.kind === 'stop';
  const heading = rename ? 'Đổi tên phiên' : stopping ? 'Dừng nghiên cứu?' : action.all ? 'Xóa toàn bộ lịch sử?' : `Xóa ${action.ids.length === 1 ? 'phiên này' : `${action.ids.length} phiên`}?`;
  const confirm = rename ? 'Lưu tên' : stopping ? 'Dừng nghiên cứu' : activeCount ? 'Dừng và xóa' : 'Xóa';

  useEffect(() => {
    const modal = dialog.current;
    modal?.showModal();
    modal?.querySelector<HTMLElement>('input, .dialog-cancel')?.focus();
    return () => modal?.close();
  }, []);

  return <dialog className="session-dialog" ref={dialog} aria-labelledby="session-dialog-title" aria-describedby="session-dialog-copy" onCancel={(event) => {
    event.preventDefault();
    if (!submitting.current) onClose();
  }}>
    <form onSubmit={async (event) => {
      event.preventDefault();
      if (submitting.current) return;
      submitting.current = true;
      setBusy(true);
      setError('');
      try {
        await onConfirm(action, title.trim());
        onClose();
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : 'Không thực hiện được thao tác. Hãy thử lại.');
      } finally {
        setBusy(false);
        submitting.current = false;
      }
    }}>
      <h2 id="session-dialog-title">{heading}</h2>
      <p id="session-dialog-copy">{rename ? 'Tên hiển thị sẽ đổi. Câu hỏi ban đầu vẫn được lưu.' : stopping ? `Kết quả đã có sẽ được giữ lại.${providerNotice}` : `${action.ids.length === 1 ? 'Phiên này và báo cáo liên quan' : `${action.ids.length} phiên và các báo cáo liên quan`} sẽ bị xóa vĩnh viễn.${activeCount ? ` Có ${activeCount} phiên đang thực thi. Hệ thống sẽ dừng các phiên này trước khi xóa.${providerNotice}` : ''}`}</p>
      {rename ? <label className="session-name">Tên hiển thị<input value={title} onChange={(event) => setTitle(event.target.value)} disabled={busy} maxLength={100} required /></label> : action.ids.length === 1 && firstRun && <p className="dialog-session-title">{firstRun.title}</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="dialog-actions">
        <button type="button" className="button button-secondary dialog-cancel" disabled={busy} onClick={onClose}>Hủy</button>
        <button type="submit" className={`button ${rename ? 'button-primary' : 'button-danger'}`} disabled={busy || (rename && !title.trim())}>{busy ? 'Đang xử lý…' : confirm}</button>
      </div>
    </form>
  </dialog>;
}
