import { useEffect, useState } from 'react';
import { api } from '../api';
import type { Source } from './types';

export function useProjectMedia(projectId?: string) {
  const [sources, setSources] = useState<Source[]>([]),
    [error, setError] = useState('');
  useEffect(() => {
    setSources([]);
    setError('');
    if (!projectId) return;
    let stopped = false,
      running = false;
    const refresh = async () => {
      if (running || document.hidden) return;
      running = true;
      try {
        const result = await api<{ sources: Source[]; errors: string[]; pending?: boolean }>(
          '/api/projects/' + projectId + '/local-media',
        );
        if (!stopped && !result.pending) {
          setSources(result.sources);
          setError(
            result.errors.length ? 'Could not read project media: ' + result.errors.join(', ') : '',
          );
        }
      } catch (e) {
        if (!stopped) setError(e instanceof Error ? e.message : 'Project media unavailable.');
      } finally {
        running = false;
      }
    };
    void refresh();
    const timer = setInterval(() => void refresh(), 5000);
    window.addEventListener('focus', refresh);
    return () => {
      stopped = true;
      clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, [projectId]);
  return { sources, error };
}
