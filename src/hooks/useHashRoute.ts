import { useCallback, useEffect, useState } from 'react';

export const VIEW_IDS = ['overview', 'tasks', 'gantt', 'timeline', 'milestones', 'inserts', 'risks', 'issues', 'report', 'decisions', 'data'] as const;
export type ViewId = (typeof VIEW_IDS)[number];

function readRoute(): ViewId {
  const raw = window.location.hash.replace(/^#\/?/, '').split('?')[0];
  return (VIEW_IDS as readonly string[]).includes(raw) ? (raw as ViewId) : 'overview';
}

export function useHashRoute(): [ViewId, (next: ViewId) => void] {
  const [route, setRoute] = useState<ViewId>(readRoute);
  useEffect(() => {
    const onChange = () => setRoute(readRoute());
    window.addEventListener('hashchange', onChange);
    if (!window.location.hash) window.history.replaceState(null, '', '#/overview');
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  const navigate = useCallback((next: ViewId) => {
    window.location.hash = `/${next}`;
  }, []);
  return [route, navigate];
}
