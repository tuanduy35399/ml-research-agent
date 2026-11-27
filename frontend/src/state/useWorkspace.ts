import { useEffect, useState } from 'react';
import { researchService } from '../services/researchService';
import type { Health, ResearchRun, RunMode } from '../types';

export function useWorkspace() {
  const [runs, setRuns] = useState<ResearchRun[]>([]);
  const [health, setHealth] = useState<Health | null>(null);
  const [mode, setMode] = useState<RunMode>('demo');
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');
  const running = runs.some((run) => run.snapshot.status === 'running');

  useEffect(() => {
    let active = true;
    Promise.all([researchService.health(), researchService.list()])
      .then(([status, history]) => {
        if (!active) return;
        setHealth(status);
        setMode(status.defaultMode);
        setRuns(history);
      })
      .catch(() => {
        if (active) setError('Không kết nối được backend. Hãy khởi động FastAPI ở cổng 8000 rồi tải lại trang.');
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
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
            const receivedIds = new Set(history.map((run) => run.id));
            const newRuns = current.filter((run) => !receivedIds.has(run.id));
            return [...newRuns, ...history];
          });
          setError('');
        }
      } catch {
        if (!controller.signal.aborted) setError('Mất kết nối khi cập nhật tiến độ. Ứng dụng sẽ thử lại.');
      } finally {
        refreshing = false;
      }
    }
    const timer = window.setInterval(refresh, 1000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [running]);

  async function start(query: string, selectedMode: RunMode = mode) {
    setStarting(true);
    setError('');
    try {
      const run = await researchService.start(query, selectedMode);
      setRuns((current) => [run, ...current]);
      return run;
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Không tạo được phiên nghiên cứu.');
      return null;
    } finally {
      setStarting(false);
    }
  }

  return { runs, health, mode, setMode, loading, starting, error, start };
}
