import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AppShell } from './components/AppShell';
import { MLDashboard } from './components/MLDashboard';
import { Reports } from './components/Reports';
import { ResearchComposer, ResearchSession } from './components/Research';
import { SessionDialog, SessionHistory, type SessionAction } from './components/SessionHistory';
import { Workflow } from './components/Workflow';
import { hrefFor, useRoute } from './state/useRoute';
import { useWorkspace } from './state/useWorkspace';
import { isActive, type RunMode } from './types';
import './styles.css';

function App() {
  const { page, runId } = useRoute();
  const { runs, health, mode, setMode, loading, starting, error, start, stop, rename, remove } = useWorkspace();
  const [composerKey, setComposerKey] = useState(0);
  const [sessionAction, setSessionAction] = useState<SessionAction | null>(null);
  const run = runs.find((item) => item.id === runId);
  const activeRun = run ?? (page === 'workflow' && !runId ? runs[0] : undefined);
  const snapshot = activeRun ? activeRun.snapshot : undefined;
  const reports = runs.filter((item) => item.snapshot.status === 'done');

  function newResearch() {
    setComposerKey((key) => key + 1);
    window.location.hash = hrefFor('research');
    requestAnimationFrame(() => document.getElementById('research-query')?.focus());
  }

  async function startRun(query: string, selectedMode?: RunMode) {
    const from = window.location.hash;
    const created = await start(query, selectedMode);
    if (!created || window.location.hash !== from) return;
    window.location.hash = hrefFor('research', created.id);
    requestAnimationFrame(() => document.getElementById('main-content')?.focus());
  }

  const requestStop = (id: string) => setSessionAction({ kind: 'stop', ids: [id] });

  async function confirmSessionAction(action: SessionAction, title: string) {
    if (action.kind === 'rename') await rename(action.ids[0], title);
    if (action.kind === 'stop') await stop(action.ids[0]);
    if (action.kind === 'delete') {
      const activeIds = runs.filter((item) => action.ids.includes(item.id) && isActive(item.snapshot.status)).map((item) => item.id);
      await remove(action.ids, activeIds);
      if (runId && action.ids.includes(runId)) newResearch();
    }
  }

  return <><AppShell page={page} run={activeRun} recent={runs} onNew={newResearch} onSessionAction={setSessionAction} mode={mode} onModeChange={setMode} health={health}>
    {error && <div className="notice notice-error app-notice" role="alert">{error}</div>}
    {loading && <p className="page-width page-standard" role="status">Đang kết nối backend…</p>}
    {!loading && page === 'research' && (run && snapshot ? <ResearchSession key={run.id} run={run} snapshot={snapshot} retry={() => startRun(run.query, run.mode)} retrying={starting} onStop={requestStop} /> : <ResearchComposer key={composerKey} onStart={startRun} busy={starting} unavailable={!!runId && !run} />)}
    {!loading && page === 'workflow' && <Workflow key={activeRun?.id ?? 'overview'} run={activeRun} onStop={requestStop} />}
    {!loading && page === 'ml' && <MLDashboard mode={mode} />}
    {!loading && page === 'reports' && <Reports reports={reports} runId={runId} />}
    {!loading && page === 'history' && <SessionHistory runs={runs} onAction={setSessionAction} />}
  </AppShell>
  {sessionAction && <SessionDialog action={sessionAction} runs={runs} onClose={() => setSessionAction(null)} onConfirm={confirmSessionAction} />}
  </>;
}

const root = document.getElementById('root');
if (!root) throw new Error('Không tìm thấy điểm khởi tạo giao diện.');
createRoot(root).render(<StrictMode><App /></StrictMode>);
