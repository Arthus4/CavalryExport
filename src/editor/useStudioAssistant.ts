import { useEffect, useRef, useState } from 'react';
import type { Project } from './projectStore';
import type { Composition } from './types';
import { api } from '../templates/Catalog';
import { studioCommand } from './studioCommands';
export function useStudioAssistant(
  project: Project,
  library: Composition[],
  apply: (project: Project) => void,
  owner: string | null,
) {
  const [error, setError] = useState('');
  const latest = useRef({ project, library, apply });
  latest.current = { project, library, apply };
  const state = useRef({ json: '', revision: '' }),
    undo = useRef<{ project: Project; after: string }[]>([]);
  const snapshot = () => {
    const { project, library } = latest.current;
    const clean = JSON.parse(
      JSON.stringify({ ...project, updatedAt: 0, library }, (key, value) =>
        key === 'file' ? undefined : value,
      ),
    );
    const json = JSON.stringify(clean);
    if (state.current.json !== json) state.current = { json, revision: crypto.randomUUID() };
    return { ...clean, revision: state.current.revision };
  };
  useEffect(() => {
    if (!owner) return;
    let stopped = false,
      timer: ReturnType<typeof setTimeout>,
      result: unknown;
    const clientId = crypto.randomUUID(),
      controller = new AbortController();
    const poll = async () => {
      try {
        const { command } = await api<{
          command?: { id: string; args: Record<string, unknown> };
        }>('/api/hermes/studio', {
          method: 'POST',
          signal: controller.signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ clientId, snapshot: snapshot(), result }),
        });
        result = undefined;
        if (stopped) return;
        setError('');
        if (command) {
          const { id, args } = command;
          try {
            const before = snapshot(),
              { project, library, apply } = latest.current;
            if (args.projectId !== project.id || args.revision !== before.revision)
              throw Error('The project changed. Read it again.');
            const previous = undo.current[undo.current.length - 1];
            if (args.action === 'undo' && (!previous || previous.after !== state.current.json))
              throw Error('Cannot undo after another project change.');
            const next =
              args.action === 'undo' ? previous.project : studioCommand(project, library, args);
            // Same state change and autosave path as manual edits.
            latest.current = { ...latest.current, project: next };
            apply(next);
            snapshot();
            if (args.action === 'undo') undo.current.pop();
            else {
              undo.current.push({ project, after: state.current.json });
              if (undo.current.length > 20) undo.current.shift();
            }
            result = {
              id,
              ok: true,
              save: 'autosave pending',
              revision: state.current.revision,
            };
          } catch (e) {
            result = {
              id,
              error: e instanceof Error ? e.message : 'Modification impossible.',
            };
          }
        }
      } catch (e) {
        if (!stopped) {
          setError(e instanceof Error ? e.message : 'Hermes indisponible.');
          timer = setTimeout(poll, 5000);
        }
        return;
      }
      if (!stopped) timer = setTimeout(poll, 1000);
    };
    void poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
      controller.abort();
      void fetch('/api/hermes/studio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientId, action: 'disconnect' }),
        keepalive: true,
      });
    };
  }, [owner, project.id]);
  return { error };
}
