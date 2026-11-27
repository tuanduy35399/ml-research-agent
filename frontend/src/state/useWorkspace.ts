import { useEffect, useRef, useState } from 'react';
import { researchService } from '../services/researchService';
import type { Health, ResearchRun, RunMode } from '../types';

export function useWorkspace() {
  const [runs, setRuns] = useState<ResearchRun[]>([]);
  const [health, setHealth] = useState<Health | null>(null);
  const [mode, setMode] = useState<RunMode>('demo');
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [connectionError, setConnectionError] = useState('');
  const [startError, setStartError] = useState('');
  const posting = useRef(false);
  const pending = useRef<{ query: string; mode: RunMode; id?: string }>(null);
  const running = runs.some((run) => run.snapshot.status === 'running');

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
          setRuns((current) => {
            // Có thể vừa tạo phiên mới khi request lấy tiến độ cũ đang trên đường về.
            const merged = new Map(current.map((run) => [run.id, run]));
            for (const run of history) {
              const previous = merged.get(run.id);
              if (!previous || (run.snapshot.revision ?? 0) >= (previous.snapshot.revision ?? 0)) merged.set(run.id, run);
            }
            return [...merged.values()].sort((a, b) => b.startedAt - a.startedAt);
          });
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
      setRuns((current) => current.some((item) => item.id === run.id) ? current : [run, ...current]);
      return run;
    } catch (error) {
      setStartError(error instanceof Error ? error.message : 'Không tạo được phiên nghiên cứu.');
      return null;
    } finally {
      posting.current = false;
      setStarting(false);
    }
  }

  return { runs, health, mode, setMode, loading, starting, error: startError || connectionError, start };
}
