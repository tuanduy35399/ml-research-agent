import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AppShell } from './components/AppShell';
import { MLDashboard } from './components/MLDashboard';
import { Reports } from './components/Reports';
import { ResearchComposer, ResearchSession } from './components/Research';
import { Workflow } from './components/Workflow';
import { researchService } from './services/researchService';
import { hrefFor, useRoute } from './state/useRoute';
import { useWorkspace } from './state/useWorkspace';
import './styles.css';

function App() {
  const { page, runId } = useRoute();
  const { runs, now, start } = useWorkspace();
  const [composerKey, setComposerKey] = useState(0);
  const run = runs.find((item) => item.id === runId);
  const activeRun = run ?? (page === 'workflow' && !runId ? runs.find((item) => !item.id.startsWith('demo-')) : undefined);
  const snapshot = activeRun ? researchService.snapshot(activeRun, now) : undefined;
  const reports = runs.filter((item) => researchService.snapshot(item, now).status === 'done');

  function newResearch() {
    setComposerKey((key) => key + 1);
    window.location.hash = hrefFor('research');
    requestAnimationFrame(() => document.getElementById('research-query')?.focus());
  }

  function startRun(query: string, retry = false) {
    window.location.hash = hrefFor('research', start(query, retry).id);
    requestAnimationFrame(() => document.getElementById('main-content')?.focus());
  }

  return <AppShell page={page} run={activeRun} recent={runs} onNew={newResearch}>
    {page === 'research' && (run && snapshot ? <ResearchSession run={run} snapshot={snapshot} retry={() => startRun(run.query, true)} /> : <ResearchComposer key={composerKey} onStart={startRun} unavailable={!!runId && !run} />)}
    {page === 'workflow' && <Workflow key={activeRun?.id ?? 'overview'} run={activeRun} snapshot={snapshot} />}
    {page === 'ml' && <MLDashboard />}
    {page === 'reports' && <Reports reports={reports} runId={runId} />}
  </AppShell>;
}

const root = document.getElementById('root');
if (!root) throw new Error('Không tìm thấy điểm khởi tạo giao diện.');
createRoot(root).render(<StrictMode><App /></StrictMode>);
