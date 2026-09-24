import Toast from '../Toast';
import { DeploymentContext } from '../DeploymentContext';
import { useEffect, useRef, useState, useContext } from 'react';
import type { Composition, MotionBlock, MediaBlock, Source } from '../editor/types';
import { api } from './Catalog';
import { downloadLocal } from '../localCompanion';
import Dialog from './Dialog';
import { usesNodeStorage, usesCentralStorage } from '../editor/projectStore';
import { readNodeProject } from '../editor/nodeProjectStore';
import { WorkspaceContext } from '../WorkspaceContext';
import { laneOf } from '../editor/utils';
export type MontageExport = {
  motion: MotionBlock[];
  media: MediaBlock[];
  sources: Source[];
  blocks: ExportBlock[];
};
export type ExportBlock = {
  templateId: string;
  format?: Composition['format'];
  values: Record<string, string>;
};
const formats = {
  landscape: 'Landscape · 1920 × 1080',
  portrait: 'Portrait · 1080 × 1920',
  square: 'Square · 1080 × 1080',
};
type Format = keyof typeof formats;
type Job = {
  id: string;
  format: Format;
  status: string;
  progress: number;
  error?: string;
};
export type ExportOptions = {
  comp: Composition | null;
  blocks: ExportBlock[];
  montage?: MontageExport;
  sequence?: { id: string; name: string; montage: MontageExport };
  onSave: () => void;
};
export default function ExportDialog({
  comp,
  blocks,
  montage,
  sequence,
  onSave,
  onClose,
  embedded = false,
}: {
  onClose: () => void;
  embedded?: boolean;
} & ExportOptions) {
  const workspace = useContext(WorkspaceContext);
  const deployment = useContext(DeploymentContext);
  const projectName =
    sequence?.name ||
    workspace.projects.find((p) => p.id === workspace.active)?.name ||
    comp?.name ||
    'Untitled project';
  const [selectedFormats, setFormats] = useState<Format[]>(['landscape', 'portrait', 'square']);
  const [error, setError] = useState(''),
    [jobs, setJobs] = useState<Job[]>([]),
    [busy, setBusy] = useState(false);
  const [synced, setSynced] = useState('');
  const running = jobs.some((j) => j.status === 'rendering');
  useEffect(() => {
    if (!running) return;
    let stopped = false;
    const timer = setTimeout(async () => {
      const updates = await Promise.all(
        jobs
          .filter((j) => j.status === 'rendering')
          .map(async (j) => {
            try {
              return {
                ...j,
                ...(await api<Omit<Job, 'format'>>('/api/exports/' + j.id)),
              };
            } catch (e) {
              return {
                ...j,
                status: 'failed',
                error: e instanceof Error ? e.message : 'Export inaccessible.',
              };
            }
          }),
      );
      if (!stopped) setJobs((prev) => prev.map((j) => updates.find((u) => u.id === j.id) || j));
    }, 1000);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [jobs, running]);
  async function startNode() {
    setError('');
    setBusy(true);
    setJobs([]);
    try {
      const projectId = sequence?.id || workspace.active;
      if (projectId === workspace.active) await workspace.save();
      const project = await readNodeProject(projectId);
      for (const format of selectedFormats) {
        const job = await api<Job>('/api/projects/' + project.id + '/render', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            revision: project.remoteRevision,
            format,
            requestKey: crypto.randomUUID(),
          }),
        });
        setJobs((previous) => [...previous, { ...job, format }]);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Export unavailable.');
    } finally {
      setBusy(false);
    }
  }
  async function start(selected: ExportBlock[]) {
    setError('');
    setBusy(true);
    setJobs([]);
    try {
      for (const format of selectedFormats) {
        const { id } = await api<{ id: string }>('/api/exports', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            blocks: selected.map((b) => ({ ...b, format })),
            name: projectName,
          }),
        });
        setJobs((prev) => [...prev, { id, format, status: 'rendering', progress: 0 }]);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Export impossible.');
    } finally {
      setBusy(false);
    }
  }
  function makeForm(montage: MontageExport) {
    const form = new FormData(),
      files: File[] = [];
    const clips = [
      ...montage.motion.map((b, i) => ({
        ...montage.blocks[i],
        lane: laneOf(b),
        startTime: b.startTime,
        duration: b.duration,
      })),
      ...montage.media.map((b) => {
        const source = b.source ?? montage.sources.find((s) => s.name === b.name),
          file = source?.file;
        if (!source || !file) throw new Error('Import media “' + b.name + '” again to export.');
        let fileIndex = files.indexOf(file);
        if (fileIndex < 0) {
          fileIndex = files.length;
          files.push(file);
        }
        return {
          fileIndex,
          kind: b.track === 'audio' ? 'music' : source.type,
          lane: laneOf(b),
          muted: !!b.muted,
          startTime: b.startTime,
          duration: b.duration,
          sourceOffset: b.sourceOffset ?? 0,
        };
      }),
    ];
    if (files.reduce((sum, file) => sum + file.size, 0) > 249_000_000)
      throw new Error('Media is limited to 250 MB per export.');
    form.append('montage', JSON.stringify({ name: projectName, clips, formats: selectedFormats }));
    files.forEach((file) => form.append('files', file));
    return form;
  }
  async function synchronize() {
    if (!sequence) return;
    setBusy(true);
    setError('');
    setSynced('');
    try {
      const result = await api<{ updatedAt: number }>(
        '/api/sequences/' + sequence.id + '?name=' + encodeURIComponent(sequence.name),
        { method: 'POST', body: makeForm(sequence.montage) },
      );
      setSynced(
        'Server copy synchronized at ' +
          new Date(result.updatedAt).toLocaleTimeString() +
          '. Hermes can export this version with the studio closed.',
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not synchronize.');
    } finally {
      setBusy(false);
    }
  }
  async function startMontage() {
    if (!montage) return;
    setError('');
    setBusy(true);
    setJobs([]);
    try {
      const form = makeForm(montage);
      const result = await api<{ jobs: Job[] }>('/api/montage-exports', {
        method: 'POST',
        body: form,
      });
      setJobs(result.jobs);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Export impossible.');
    } finally {
      setBusy(false);
    }
  }
  const download = useRef<HTMLAnchorElement>(null),
    downloaded = useRef('');
  const complete = !busy && !error && jobs.length > 0 && jobs.every((j) => j.status === 'complete');
  const archiveUrl = '/api/exports/archive?ids=' + jobs.map((j) => j.id).join(',');
  const progress = Math.round(
    jobs.reduce((sum, j) => sum + (j.status === 'complete' ? 100 : j.progress), 0) /
      Math.max(selectedFormats.length, 1),
  );
  useEffect(() => {
    if (complete && downloaded.current !== archiveUrl) {
      downloaded.current = archiveUrl;
      download.current?.click();
    }
  }, [complete, archiveUrl]);
  const disabled = busy || running || !selectedFormats.length || usesCentralStorage();
  const content = (
    <div className="export-layout">
      <p className="export-intro">
        {usesCentralStorage()
          ? 'Connect Cavalry Export to render with your local media. Your montage is saved to your account.'
          : usesNodeStorage()
            ? deployment.cloud
              ? 'Rendered on the server. You can close Studio after the render has started.'
              : 'Rendered on your own Node.'
            : 'Export sends the selected media to the hosted renderer. Your working project stays in this browser.'}
      </p>
      <div className="export-tags">
        <span>MP4</span>
        <span>H.264</span>
        <span>{montage?.media.length ? 'Audio included' : 'No audio'}</span>
      </div>
      <fieldset className="export-formats" disabled={busy || running}>
        <legend>Export formats</legend>
        {(Object.keys(formats) as Format[]).map((format) => (
          <label className="export-format" key={format}>
            <input
              type="checkbox"
              checked={selectedFormats.includes(format)}
              onChange={(e) =>
                setFormats((prev) =>
                  e.target.checked ? [...prev, format] : prev.filter((f) => f !== format),
                )
              }
            />
            <span className={'format-icon ' + format} aria-hidden="true" />
            <strong>{formats[format].split(' · ')[0]}</strong>
            <small>{formats[format].split(' · ')[1]}</small>
          </label>
        ))}
      </fieldset>
      <div className="export-actions">
        <p className="export-count">
          {selectedFormats.length} fichier
          {selectedFormats.length > 1 ? 's' : ''} MP4 · adaptation automatique
        </p>
        <button
          className="primary"
          disabled={
            !(montage ? montage.motion.length + montage.media.length : blocks.length) || disabled
          }
          onClick={() =>
            void (usesNodeStorage() ? startNode() : montage ? startMontage() : start(blocks))
          }
        >
          Export project en MP4
        </button>
        {comp?.imported && (
          <button
            className="secondary"
            disabled={disabled}
            onClick={() =>
              void start([
                {
                  templateId: comp.id,
                  values: Object.fromEntries(comp.fields.map((f) => [f.id, f.value])),
                },
              ])
            }
          >
            Export selected clip
          </button>
        )}
      </div>
      {jobs.length > 0 && (
        <div className="export-job" role="status">
          <p>
            {complete
              ? 'Your videos are ready'
              : 'Preparing ' + selectedFormats.length + ' formats'}{' '}
            <strong>{progress}%</strong>
          </p>
          <progress aria-label="Overall export progress" max={100} value={progress} />
          <p className="hint">
            {jobs.filter((j) => j.status === 'complete').length} / {selectedFormats.length} videos
            complete
          </p>
          {complete && (
            <>
              <p>Your download starts automatically.</p>
              <a
                ref={download}
                className="template-action"
                href={archiveUrl}
                download="cavalry-formats.zip"
                onClick={(event) => void downloadLocal(event)}
              >
                Download videos (.zip)
              </a>
            </>
          )}
          {jobs
            .filter((j) => j.error)
            .map((j) => (
              <p role="alert" key={j.id}>
                {formats[j.format]} : {j.error}
              </p>
            ))}
        </div>
      )}
      {sequence && !usesNodeStorage() && !usesCentralStorage() && (
        <section className="export-options">
          <h3>Hermes · offline export</h3>
          <p className="hint">
            Upload this sequence and its media to your private server space. Hermes exports the last
            synchronized version, not unsynchronized local edits. Synchronize again after changes.
            Up to 20 sequences and 250 MB of media per sequence.
          </p>
          <button disabled={disabled} onClick={() => void synchronize()}>
            Synchronize for Hermes
          </button>
          {synced && <p role="status">{synced}</p>}
        </section>
      )}
      {busy && <p role="status">Uploading and preparing media…</p>}
      {error && <Toast message={error} />}
      <details className="export-options">
        <summary>More options</summary>
        <p className="hint">
          Place overlays on higher video tracks. Transparent areas reveal the tracks below. Clips on
          the same track must not overlap. The final MP4 combines all layers and audio.
        </p>
        <button className="secondary" onClick={onSave}>
          Download project JSON
        </button>
      </details>
    </div>
  );
  return embedded ? (
    content
  ) : (
    <Dialog title="Export video" onClose={onClose} busy={busy}>
      {content}
    </Dialog>
  );
}
