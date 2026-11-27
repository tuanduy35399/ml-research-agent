import { useEffect, useState } from 'react';

export type Page = 'research' | 'workflow' | 'ml' | 'reports' | 'history';

export function hrefFor(page: Page, runId?: string) {
  return `#/${page}${runId ? `/${encodeURIComponent(runId)}` : ''}`;
}

function readRoute(): { page: Page; runId: string | undefined } {
  const [, target, runId] = window.location.hash.split('/');
  const page = target === 'workflow' || target === 'ml' || target === 'reports' || target === 'history' ? target : 'research';
  return { page, runId };
}

export function useRoute() {
  const [route, setRoute] = useState(readRoute);
  useEffect(() => {
    const sync = () => setRoute(readRoute());
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);
  return route;
}
