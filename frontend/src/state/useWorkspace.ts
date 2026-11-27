import { useEffect, useRef, useState } from 'react';
import { researchService } from '../services/researchService';
import { isActive, type Health, type ResearchRun, type RunMode } from '../types';

function mergeRuns(current: ResearchRun[], updates: ResearchRun[], deleted: Set<string>) {
  const merged = new Map(current.map((run) => [run.id, run]));
  for (const run of updates) {
    if (deleted.has(run.id)) continue;
    const previous = merged.get(run.id);
    if (!previous || (run.snapshot.revision ?? 0) >= (previous.snapshot.revision ?? 0)) merged.set(run.id, run);
  }
  return [...merged.values()].sort((a, b) => b.startedAt - a.startedAt);
}

export function useWorkspace() {
  const [runs, setRuns] = useState<ResearchRun[]>([]);
  const [health, setHealth] = useState<Health | null>(null);
  const [mode, setMode] = useState<RunMode>('demo');
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [connectionError, setConnectionError] = useState('');
  const [startError, setStartError] = useState('');
  const posting = useRef(false);
  const deleted = useRef(new Set<string>());
  const pending = useRef<{ query: string; mode: RunMode; id?: string }>(null);
  const running = runs.some((run) => isActive(run.snapshot.status));

  useEffect(() => {
    let active = true;
    let retry: number | undefined;
    function connect() {
      Promise.all([researchService.health(), researchService.list()])
        .then(([status, history]) => {
          if (!active) return;
          setHealth(status);
          setMode(status.defaultMode);
          setRuns(history);
          setConnectionError('');
        })
        .catch(() => {
          if (!active) return;
          setConnectionError('Không kết nối được backend. Ứng dụng sẽ thử lại.');
          retry = window.setTimeout(connect, 2500);
        })
        .finally(() => { if (active) setLoading(false); });
    }
    connect();
    return () => { active = false; window.clearTimeout(retry); };
  }, []);

  useEffect(() => {
    if (!running) return;
    const controller = new AbortController();
    let refreshing = false;
    async function refresh() {
      if (refreshing) return;
      refreshing = true;
      try {
        const history = await researchService.list(controller.signal);
        if (!controller.signal.aborted) {
          setRuns((current) => mergeRuns(current, history, deleted.current));
          setConnectionError('');
        }
      } catch {
        if (!controller.signal.aborted) setConnectionError('Mất kết nối khi cập nhật tiến độ. Ứng dụng sẽ thử lại.');
      } finally {
        refreshing = false;
      }
    }
    const timer = window.setInterval(refresh, 1000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [running]);

  async function start(query: string, selectedMode: RunMode = mode) {
    if (posting.current) return null;
    if (!health) {
      setConnectionError('Chưa kết nối được backend. Ứng dụng sẽ thử lại.');
      return null;
    }
    posting.current = true;
    if (pending.current?.query !== query || pending.current.mode !== selectedMode) {
      pending.current = { query, mode: selectedMode, id: crypto.randomUUID?.() };
    }
    setStarting(true);
    setStartError('');
    try {
      const run = await researchService.start(query, selectedMode, pending.current.id);
      pending.current = null;
      setRuns((current) => mergeRuns(current, [run], deleted.current));
      return run;
    } catch (error) {
      setStartError(error instanceof Error ? error.message : 'Không tạo được phiên nghiên cứu.');
      return null;
    } finally {
      posting.current = false;
      setStarting(false);
    }
  }

  function applyRun(run: ResearchRun) {
    setRuns((current) => mergeRuns(current, [run], deleted.current));
    return run;
  }

  async function stop(id: string) {
    return applyRun(await researchService.cancel(id));
  }

  async function rename(id: string, title: string) {
    applyRun(await researchService.rename(id, title));
  }

  async function remove(ids: string[], activeIds: string[]) {
    await Promise.all(activeIds.map(async (id) => {
      let run = await stop(id);
      const deadline = Date.now() + 15000;
      while (isActive(run.snapshot.status) && Date.now() < deadline) {
        await new Promise((resolve) => window.setTimeout(resolve, 400));
        run = applyRun(await researchService.get(id));
      }
      if (isActive(run.snapshot.status)) throw new Error('Phiên vẫn đang dừng. Hãy thử xóa lại khi đã dừng.');
    }));

    function forget(removed: string[]) {
      for (const id of removed) deleted.current.add(id);
      setRuns((current) => current.filter((run) => !deleted.current.has(run.id)));
    }

    try {
      forget((await researchService.delete(ids)).deletedIds);
    } catch (error) {
      // A response can be lost after the backend has already deleted the files.
      const history = await researchService.list().catch(() => null);
      if (history) {
        const remaining = new Set(history.map((run) => run.id));
        const removed = ids.filter((id) => !remaining.has(id));
        forget(removed);
        if (removed.length === ids.length) return;
      }
      throw error;
    }
  }

  return { runs, health, mode, setMode, loading, starting, error: startError || connectionError, start, stop, rename, remove };
}
