import { useContext, useEffect, useState } from 'react';
import { DeploymentContext } from '../DeploymentContext';
import { api } from '../templates/Catalog';
import type { Source } from './types';

export function useLocalMedia(projectId: string) {
  const deployment = useContext(DeploymentContext);
  const [sources, setSources] = useState<Source[]>([]),
    [error, setError] = useState('');
  useEffect(() => {
    if (deployment.mode !== 'node' && !deployment.cloud) return;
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
            result.errors.length ? 'Could not read local media: ' + result.errors.join(', ') : '',
          );
        }
      } catch (e) {
        // Older companions do not have a folder catalogue yet.
        if (!stopped && (e as { status?: number }).status !== 404)
          setError(e instanceof Error ? e.message : 'Local media unavailable.');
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
  }, [projectId, deployment.mode, deployment.cloud]);
  return { sources, error };
}
