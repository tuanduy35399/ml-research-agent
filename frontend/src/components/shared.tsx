import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { AlertCircle, Check, Circle, LoaderCircle, SkipForward } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Status } from '../types';

export function MarkdownContent({ children, compact = false }: { children: string; compact?: boolean }) {
  return <div className={compact ? 'markdown-content markdown-compact' : 'markdown-content'}>
    <ReactMarkdown remarkPlugins={[remarkGfm]} skipHtml components={{ img: ({ alt }) => alt ? <span>{alt}</span> : null }}>{children}</ReactMarkdown>
  </div>;
}

export const statusLabels = { waiting: 'Đang chờ', running: 'Đang xử lý', done: 'Hoàn thành', error: 'Có lỗi', skipped: 'Bỏ qua' };
const statusIcons = { waiting: Circle, running: LoaderCircle, done: Check, error: AlertCircle, skipped: SkipForward };

export function StatusLabel({ status, compact = false }: { status: Status; compact?: boolean }) {
  const Icon = statusIcons[status];
  return <span className={`status status-${status}${compact ? ' status-compact' : ''}`}>
    <Icon size={14} aria-hidden="true" />{statusLabels[status]}
  </span>;
}

export function PageHeading({ title, detail, action }: { title: string; detail: string; action?: ReactNode }) {
  return <header className="page-heading"><div><h1>{title}</h1><p>{detail}</p></div>{action}</header>;
}

const dateFormat = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium', timeZone: 'Asia/Ho_Chi_Minh' });
export function formatDate(timestamp: number) { return dateFormat.format(timestamp); }

export function RunCode({ id }: { id: string }) {
  return <span className="run-code" title={id}>Phiên <span>{id.slice(0, 8)}</span></span>;
}

export function formatDuration(duration: number | null) {
  return duration === null ? '—' : duration < 1000 ? `${duration} ms` : `${(duration / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} giây`;
}
