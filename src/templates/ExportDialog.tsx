import Toast from '../Toast';
import { useEffect, useRef, useState, useContext } from 'react';
import type { Composition, MotionBlock, MediaBlock, Source } from '../editor/types';
import { api } from '../api';
import Dialog from './Dialog';
import { readProject } from '../editor/projectStore';
import { WorkspaceContext } from '../WorkspaceContext';
import ExportConfigurations, {
  initialConfiguration,
  outputKey,
  type ExportConfiguration,
} from '../ExportConfigurations';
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
  fileFormat: 'mp4' | 'mov';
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
  const projectName =
    sequence?.name ||
    workspace.projects.find((p) => p.id === workspace.active)?.name ||
    comp?.name ||
    'Untitled project';
  const [configurations, setConfigurations] = useState<ExportConfiguration[]>(() => [
    initialConfiguration(),
  ]);
  const [error, setError] = useState(''),
    [jobs, setJobs] = useState<Job[]>([]),
    [busy, setBusy] = useState(false);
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
                ...(await api<Omit<Job, 'format' | 'fileFormat'>>('/api/exports/' + j.id)),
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
  async function startProject() {
    setError('');
    setBusy(true);
    setJobs([]);
    try {
      const projectId = sequence?.id || workspace.active;
      if (projectId === workspace.active) await workspace.save();
      const project = await readProject(projectId);
      for (const configuration of configurations) {
        const job = await api<Job>('/api/projects/' + project.id + '/render', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            revision: project.remoteRevision,
            format: outputKey(configuration),
            requestKey: crypto.randomUUID(),
          }),
        });
        setJobs((previous) => [
          ...previous,
          { ...job, format: configuration.format, fileFormat: configuration.fileFormat },
        ]);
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
      for (const configuration of configurations) {
        const { id } = await api<{ id: string }>('/api/exports', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            blocks: selected.map((b) => ({ ...b, format: outputKey(configuration) })),
            name: projectName,
          }),
        });
        setJobs((prev) => [
          ...prev,
          {
            id,
            format: configuration.format,
            fileFormat: configuration.fileFormat,
            status: 'rendering',
            progress: 0,
          },
        ]);
      }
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
      Math.max(configurations.length, 1),
  );
  useEffect(() => {
    if (complete && downloaded.current !== archiveUrl) {
      downloaded.current = archiveUrl;
      download.current?.click();
    }
  }, [complete, archiveUrl]);
  const disabled = busy || running;
  const content = (
    <div className="export-layout">
      <div className="dialog-lead export-lead">
        <span>{projectName}</span>
        <p>Choose each output you need. Rendering continues if you close Studio.</p>
        <div className="export-tags">
          <span>Server render</span>
          <span>{montage?.media.length ? 'Audio included' : 'No audio'}</span>
        </div>
      </div>
      <section
        className="dialog-section export-output-section"
        aria-labelledby="export-output-title"
      >
        <div className="dialog-section-heading">
          <div>
            <h3 id="export-output-title">Outputs</h3>
            <p>Add up to six combinations of format and ratio.</p>
          </div>
          <span>{configurations.length}/6</span>
        </div>
        <ExportConfigurations
          value={configurations}
          onChange={setConfigurations}
          disabled={disabled}
        />
      </section>
      <div className="export-actions">
        <p className="export-count">
          {configurations.length} file{configurations.length > 1 ? 's' : ''} will be rendered
        </p>
        <button
          className="primary"
          disabled={
            !(montage ? montage.motion.length + montage.media.length : blocks.length) || disabled
          }
          onClick={() => void startProject()}
        >
          Export project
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
            {complete ? 'Your videos are ready' : 'Preparing ' + configurations.length + ' formats'}{' '}
            <strong>{progress}%</strong>
          </p>
          <progress aria-label="Overall export progress" max={100} value={progress} />
          <p className="hint">
            {jobs.filter((j) => j.status === 'complete').length} / {configurations.length} videos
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
              >
                Download videos (.zip)
              </a>
            </>
          )}
          {jobs
            .filter((j) => j.error)
            .map((j) => (
              <p role="alert" key={j.id}>
                {formats[j.format]} · {j.fileFormat.toUpperCase()} : {j.error}
              </p>
            ))}
        </div>
      )}
      {busy && <p role="status">Uploading and preparing media…</p>}
      {error && <Toast message={error} />}
      <details className="export-options">
        <summary>Project file and technical details</summary>
        <p className="hint">
          Place overlays on higher video tracks. Transparent areas reveal the tracks below. Clips on
          the same track must not overlap. Each file combines all layers and audio.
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
