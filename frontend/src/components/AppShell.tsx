import { BookOpenText, ChevronRight, ClipboardList, FlaskConical, GitBranch, Menu, Plus, Search, Telescope, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { hrefFor, type Page } from '../state/useRoute';
import type { Health, ResearchRun, RunMode } from '../types';
import { sessionTitle, SessionOptions, type SessionAction } from './SessionHistory';

const navigation = [
  { page: 'research', label: 'Research', icon: Search },
  { page: 'workflow', label: 'Agent Workflow', icon: GitBranch },
  { page: 'ml', label: 'ML Dashboard', icon: FlaskConical },
  { page: 'reports', label: 'Reports', icon: BookOpenText },
] as const;

export function AppShell({ page, run, recent, onNew, onSessionAction, children, mode, onModeChange, health }: { page: Page; run?: ResearchRun; recent: ResearchRun[]; onNew: () => void; onSessionAction: (action: SessionAction) => void; children: ReactNode; mode: RunMode; onModeChange: (mode: RunMode) => void; health: Health | null }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuTrigger = useRef<HTMLButtonElement>(null);
  const closeTrigger = useRef<HTMLButtonElement>(null);
  const sidebar = useRef<HTMLElement>(null);
  const pageLabel = page === 'history' ? 'Lịch sử nghiên cứu' : navigation.find((item) => item.page === page)?.label;
  const runId = run?.id;
  const closeMenu = useCallback(() => {
    setMenuOpen(false);
    requestAnimationFrame(() => menuTrigger.current?.focus());
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [page, runId]);

  useEffect(() => {
    if (!menuOpen) return;
    closeTrigger.current?.focus();
    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') closeMenu();
      if (event.key === 'Tab') {
        const items = Array.from(sidebar.current?.querySelectorAll<HTMLElement>('a[href], button:not(:disabled), summary') ?? []).filter((item) => item.offsetWidth && item.offsetHeight);
        const first = items[0];
        const last = items.at(-1);
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    }
    const desktop = window.matchMedia('(width > 800px)');
    function hideOnDesktop(event: MediaQueryListEvent) { if (event.matches) setMenuOpen(false); }
    desktop.addEventListener('change', hideOnDesktop);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('keydown', handleKey);
      desktop.removeEventListener('change', hideOnDesktop);
    };
  }, [menuOpen, closeMenu]);

  const focusMain = () => {
    if (menuOpen) requestAnimationFrame(() => document.getElementById('main-content')?.focus());
    setMenuOpen(false);
  };

  return <div className="app-shell">
    <a className="skip-link" href="#main-content" onClick={(event) => { event.preventDefault(); document.getElementById('main-content')?.focus(); }}>Đến nội dung chính</a>
    {menuOpen && <button className="nav-overlay" tabIndex={-1} aria-label="Đóng điều hướng" onClick={closeMenu} />}
    <aside ref={sidebar} id="workspace-navigation" className={`sidebar${menuOpen ? ' sidebar-open' : ''}`} aria-label="Không gian nghiên cứu" role={menuOpen ? 'dialog' : undefined} aria-modal={menuOpen ? true : undefined}>
      <div className="brand-row">
        <a href={hrefFor('research')} className="brand" onClick={focusMain}>
          <span className="brand-mark"><Telescope size={21} strokeWidth={1.75} aria-hidden="true" /></span>
          <span>ML Research Agent</span>
        </a>
        <button ref={closeTrigger} className="icon-button sidebar-close" aria-label="Đóng điều hướng" onClick={closeMenu}><X size={19} /></button>
      </div>
      <button className="button new-button" onClick={() => { setMenuOpen(false); onNew(); }}><Plus size={18} aria-hidden="true" />Nghiên cứu mới</button>
      <nav className="workspace-nav" aria-label="Điều hướng chính">
        {navigation.map(({ page: item, label, icon: Icon }) => <a key={item} aria-current={item === page ? 'page' : undefined} href={hrefFor(item, item === 'workflow' || item === 'research' ? runId : undefined)} onClick={focusMain}><Icon size={18} aria-hidden="true" />{label}</a>)}
      </nav>
      <section className="recent-list" aria-labelledby="recent-title">
        <h2 id="recent-title">Lịch sử nghiên cứu</h2>
        {recent.slice(0, 5).map((item) => <div key={item.id} className="recent-row">
          <a href={hrefFor('research', item.id)} aria-current={page === 'research' && runId === item.id ? 'true' : undefined} onClick={focusMain}><ClipboardList size={16} aria-hidden="true" /><span title={item.title}>{sessionTitle(item)}</span></a>
          <SessionOptions run={item} onAction={(action) => {
            setMenuOpen(false);
            onSessionAction(action);
          }} />
        </div>)}
        {recent.length > 0 && <a className="text-link recent-toggle" href={hrefFor('history')} aria-current={page === 'history' ? 'page' : undefined} onClick={focusMain}>Xem tất cả phiên</a>}
        {recent.length === 0 && <p>Các phiên sẽ xuất hiện ở đây.</p>}
      </section>
    </aside>
    <div className="workspace" inert={menuOpen}>
      <div className="topbar">
        <button ref={menuTrigger} className="icon-button mobile-menu" aria-label="Mở điều hướng" aria-controls="workspace-navigation" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}><Menu size={21} /></button>
        <div className="breadcrumb"><span>Không gian nghiên cứu</span><ChevronRight size={14} aria-hidden="true" /><strong>{pageLabel}</strong></div>
        <div className="topbar-mode">
          <span className="mode-dot" aria-hidden="true" />
          {run ? <span>{run.mode === 'demo' ? 'Phiên demo' : 'API thật'}</span> : <select aria-label="Chế độ xử lý" value={mode} disabled={!health} onChange={(event) => onModeChange(event.target.value as RunMode)}>
            <option value="demo">Demo · không cần API</option>
            <option value="live">API thật</option>
          </select>}
          {!run && mode === 'live' && health && !health.liveReady && <span title={`Thiếu: ${health.missingKeys.join(', ')}`}>Chưa cấu hình đủ</span>}
        </div>
      </div>
      <main tabIndex={-1} id="main-content">{children}</main>
    </div>
  </div>;
}
