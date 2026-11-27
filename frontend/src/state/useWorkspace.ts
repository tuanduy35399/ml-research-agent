import { useEffect, useState } from 'react';
import { researchService, seedRuns } from '../services/researchService';
import type { ResearchRun } from '../types';

const storageKey = 'ml-research-workspace:v1';

function loadRuns(): ResearchRun[] {
  try {
    const saved = localStorage.getItem(storageKey);
    const runs: unknown = saved ? JSON.parse(saved) : null;
    if (Array.isArray(runs) && runs.every((run) => run && typeof run.id === 'string' && typeof run.query === 'string' && typeof run.startedAt === 'number' && Array.isArray(run.tasks) && Array.isArray(run.report?.sections) && Array.isArray(run.report?.sources))) return runs;
  } catch {
    // An unavailable or invalid local cache falls back to the demo examples.
  }
  return seedRuns();
}

export function useWorkspace() {
  const [runs, setRuns] = useState(loadRuns);
  const [now, setNow] = useState(Date.now);
  const running = runs.some((run) => researchService.snapshot(run, now).status === 'running');

  useEffect(() => {
    try { localStorage.setItem(storageKey, JSON.stringify(runs)); } catch {
      // Sessions can still run in memory in browsing modes without storage.
    }
  }, [runs]);

  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => setNow(Date.now()), 175);
    return () => window.clearInterval(timer);
  }, [running]);

  function start(query: string, retry = false) {
    const simulateSearchError = !retry && new URLSearchParams(window.location.search).get('simulateError') === 'search';
    const run = researchService.start(query, { simulateSearchError });
    setNow(run.startedAt);
    setRuns((current) => [run, ...current]);
    return run;
  }

  return { runs, now, start };
}
