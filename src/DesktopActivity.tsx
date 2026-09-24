import { EmptyState } from './UI';
import Toast from './Toast';
import { useContext, useEffect, useState } from 'react';
import { AccountContext } from './AccountContext';
import { api } from './templates/Catalog';
import I from './editor/Icons';
import { ProgressRing } from './UI';
type ExportJob = {
  kind?: 'export' | 'import';
  fileName?: string;
  id: string;
  name: string;
  format: string;
  status: string;
  progress: number;
  receivedAt: string | null;
  file: string | null;
  error: string | null;
};
type Activity = { jobs: ExportJob[] };
export default function DesktopActivity({
  onReveal,
  busy,
}: {
  onReveal: (id: string) => void;
  busy: boolean;
}) {
  const account = useContext(AccountContext);
  const historyKey = 'cavalry-dismissed-exports:' + account.email;
  const [dismissed, setDismissed] = useState<Record<string, number>>(() => {
    try {
      const entries = JSON.parse(localStorage.getItem(historyKey) || '{}');
      return Object.fromEntries(
        Object.entries(entries).filter(
          ([, expires]) => typeof expires === 'number' && expires > Date.now(),
        ),
      ) as Record<string, number>;
    } catch {
      return {};
    }
  });
  const [clearError, setClearError] = useState('');
  const [activity, setActivity] = useState<Activity | null>(null),
    [error, setError] = useState<'connection' | 'update' | null>(null);
  useEffect(() => {
    let stopped = false,
      running = false;
    const controller = new AbortController();
    async function refresh() {
      if (document.hidden || running) return;
      running = true;
      try {
        const result = await api<Activity>('/api/exports', {
          cache: 'no-store',
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
        });
        if (!Array.isArray(result.jobs)) throw Error('Activity unavailable.');
        if (!stopped) {
          setActivity(result);
          setError(null);
        }
      } catch (e) {
        if (!stopped)
          setError(
            e instanceof Error && 'status' in e && e.status === 404 ? 'update' : 'connection',
          );
      } finally {
        running = false;
      }
    }
    void refresh();
    const timer = setInterval(() => void refresh(), 2000),
      visible = () => void refresh();
    window.addEventListener('focus', visible);
    document.addEventListener('visibilitychange', visible);
    return () => {
      stopped = true;
      controller.abort();
      clearInterval(timer);
      window.removeEventListener('focus', visible);
      document.removeEventListener('visibilitychange', visible);
    };
  }, []);
  const jobs = (activity?.jobs ?? []).filter(
      (job) =>
        job.status === 'rendering' ||
        (!dismissed[job.id] && Date.parse(job.receivedAt || '') > Date.now() - 48 * 60 * 60 * 1000),
    ),
    active = jobs.filter((job) => job.status === 'rendering').length;
  function clearHistory() {
    const now = Date.now();
    const next = Object.fromEntries(
      Object.entries(dismissed).filter(([, expires]) => expires > now),
    );
    for (const job of jobs) {
      if (job.status !== 'rendering') next[job.id] = now + 48 * 60 * 60 * 1000;
    }
    try {
      localStorage.setItem(historyKey, JSON.stringify(next));
      setDismissed(next);
      setClearError('');
    } catch {
      setClearError('Could not clear activity. Please try again.');
    }
  }
  return (
    <section className="desktop-activity" aria-label="File activity">
      <div className="desktop-section-heading">
        <h2>Activity</h2>
        <div className="desktop-activity-actions">
          <span role="status">
            {error === 'update'
              ? 'Update required'
              : error
                ? 'Connection unavailable'
                : !activity
                  ? 'Connecting…'
                  : active
                    ? `${active} rendering`
                    : ''}
          </span>
          <button
            className="desktop-text-button"
            disabled={!jobs.some((job) => job.status !== 'rendering')}
            title="Clear finished activity; exported files are kept"
            onClick={clearHistory}
          >
            Clear all
          </button>
        </div>
      </div>
      {clearError && <Toast message={clearError} onDismiss={() => setClearError('')} />}
      {error && (
        <Toast
          message={
            (error === 'update'
              ? 'Update Cavalry Export to view render activity. This installed version does not support activity tracking.'
              : 'Activity could not be refreshed. Retrying automatically.') +
            (jobs.length > 0 ? ' Last known status shown.' : '')
          }
        />
      )}
      {!jobs.length && (
        <EmptyState
          className="desktop-activity-empty"
          icon={<I.Vid />}
          title={
            error === 'update'
              ? 'Companion update required'
              : error
                ? 'Waiting for the companion'
                : !activity
                  ? 'Loading activity…'
                  : 'Ready for your next export'
          }
          description={
            error === 'update'
              ? 'Your completed downloads remain available in Studio.'
              : 'Imports and exports from Studio appear here for 48 hours.'
          }
        />
      )}
      <ol className="desktop-activity-list">
        {jobs.map((job) => {
          const status =
            job.status === 'complete'
              ? job.kind === 'import'
                ? 'Import complete'
                : 'Export complete'
              : job.status === 'failed'
                ? 'Render failed'
                : job.progress > 0
                  ? `Rendering · ${Math.floor(job.progress)}%`
                  : 'Preparing render…';
          return (
            <li key={job.id} className="desktop-export" data-state={job.status}>
              <button
                className="desktop-export-row"
                disabled={busy || !job.file}
                aria-label={job.file ? 'Show file for ' + job.name : undefined}
                title={[
                  job.name,
                  job.format,
                  job.fileName,
                  status,
                  job.receivedAt && new Date(job.receivedAt).toLocaleString(),
                  job.file,
                ]
                  .filter(Boolean)
                  .join('\n')}
                onClick={() => job.file && onReveal(job.id)}
              >
                {job.kind === 'import' ? <I.Upload /> : <I.Vid />}
                <strong>{job.name}</strong>
                <span className="desktop-export-status">{status}</span>
                {job.status === 'rendering' ? (
                  <ProgressRing
                    label={`${job.name} · ${status}`}
                    value={job.progress > 0 ? job.progress : undefined}
                  />
                ) : job.file ? (
                  <I.Folder />
                ) : null}
              </button>
              {job.error && <p className="desktop-activity-notice">{job.error}</p>}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
