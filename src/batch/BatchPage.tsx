import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { WorkspaceTopbar } from '../editor/ProjectBar';
import WorkspaceNavigation from '../workspace/WorkspaceNavigation';
import AnimatedSelection from '../workspace/AnimatedSelection';
import { EmptyState, IconButton, PageHeading, ProgressRing } from '../UI';
import I from '../editor/Icons';
import { api } from '../api';
import { useCatalog } from '../templates/Catalog';
import LibrarySidebar from '../editor/LibrarySidebar';
import { useProjectMedia } from '../editor/useProjectMedia';
import { projectCompositions, readProject, type Project } from '../editor/projectStore';
import type { CompField, Resolution } from '../editor/types';
import { importVariants, validVariantName } from './data';
import './batch.css';

export type BatchWorkspace = {
  content: ReactNode;
  action: ReactNode;
  properties: ReactNode;
  addSource: (id: string) => void;
  locked: boolean;
};

export type StudioBatch = BatchWorkspace & {
  active: boolean;
  mode: 'project' | 'batch';
  onStudio: () => void;
};

type Job = {
  id: string;
  name: string;
  status: string;
  progress: number;
  format?: string;
  error?: string;
};
type Output = {
  id: string;
  name: string;
  formats: Resolution[];
  fileFormat: 'mp4' | 'mov';
  values: Record<string, string>;
};
type Row = Output & {
  sourceId: string;
  outputs?: Output[];
  jobs?: Job[];
};
const rowOutputs = (row: Row): Output[] => [row, ...(row.outputs || [])];
const rowFileCount = (row: Row) =>
  rowOutputs(row).reduce((count, output) => count + output.formats.length, 0);
type SourceChoice = {
  id: string;
  name: string;
  group: string;
  duration: number;
  fields: CompField[];
  templateId?: string;
  compositionId?: string;
  blockId?: string;
};
type RenderRequest = {
  templateId?: string;
  projectId?: string;
  compositionId?: string;
  blockId?: string;
  revision?: string;
  name: string;
  format: string;
  values: Record<string, string>;
};
type Submission = { requestKey: string; renders: RenderRequest[] };
const ratios: { id: Resolution; label: string; size: string }[] = [
  { id: 'landscape', label: 'Landscape 16:9', size: '16:9' },
  { id: 'portrait', label: 'Portrait 9:16', size: '9:16' },
  { id: 'square', label: 'Square 1:1', size: '1:1' },
];
const message = (error: unknown) =>
  error instanceof Error ? error.message : 'The operation failed.';
const post = <T,>(path: string, data: unknown) =>
  api<T>(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(120_000),
  });

export default function BatchPage({
  workspaceBar,
  onNavigate,
  onStudio,
  onBatch,
  active,
  mode,
  projectExport,
  projectName,
  project,
  renderWorkspace,
}: {
  workspaceBar: (tabs: ReactNode) => ReactNode;
  onNavigate: (view: 'home' | 'projects' | 'files' | 'trash') => void;
  onStudio: () => void;
  onBatch: () => void;
  active: boolean;
  mode: 'project' | 'batch';
  projectExport: ReactNode;
  projectName?: string;
  project?: Project;
  renderWorkspace?: (view: BatchWorkspace) => ReactNode;
}) {
  const { library, error: catalogError, retry } = useCatalog();
  const projectMedia = useProjectMedia(project?.id);
  const savedSources = project?.sources || [];
  const mediaSources = [
    ...savedSources,
    ...projectMedia.sources.filter(
      (source) =>
        !savedSources.some(
          (saved) =>
            (source.assetId && saved.assetId === source.assetId) || saved.name === source.name,
        ),
    ),
  ];
  const sources: SourceChoice[] = project
    ? projectCompositions(project).flatMap((composition) => {
        const motions: SourceChoice[] = composition.motionBlocks.map((block) => ({
          id: 'project:' + composition.id + ':' + block.id,
          name:
            (library.find((item) => item.id === block.compId)?.name || 'Motion') +
            ' · ' +
            composition.name,
          group: 'Project motions',
          duration: block.duration,
          compositionId: composition.id,
          blockId: block.id,
          fields: (
            composition.compFields[block.id] ??
            library.find((item) => item.id === block.compId)?.fields ??
            []
          ).filter((field) => field.type === 'text'),
        }));
        const fields = new Map(
          motions.flatMap((motion) => motion.fields.map((field) => [field.id, field] as const)),
        );
        return [
          {
            id: 'project:' + composition.id,
            name: composition.name,
            group: 'Studio compositions',
            compositionId: composition.id,
            duration: Math.max(
              0,
              ...[
                ...composition.motionBlocks,
                ...composition.overlayBlocks,
                ...composition.videoMediaBlocks,
                ...composition.audioBlocks,
              ].map((block) => block.startTime + block.duration),
            ),
            fields: [...fields.values()],
          },
          ...motions,
        ];
      })
    : [];
  sources.push(
    ...library.map((item) => ({
      ...item,
      templateId: item.id,
      group: 'Motion templates',
      fields: item.fields.filter((field) => field.type === 'text'),
    })),
  );
  const draftKey = project?.id || 'library';
  const [drafts, setDrafts] = useState<Record<string, Row[]>>({});
  const rows = drafts[draftKey] ?? [];
  const fileCount = rows.reduce((count, row) => count + rowFileCount(row), 0);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const selected = rows.filter((row) => selectedIds.includes(row.id));
  useEffect(() => {
    setSelectedIds([]);
  }, [draftKey]);
  const setRows = (update: (previous: Row[]) => Row[]) =>
    setDrafts((previous) => ({ ...previous, [draftKey]: update(previous[draftKey] ?? []) }));
  const [settings, setSettings] = useState<string | null>(null);
  const [renamingRow, setRenamingRow] = useState<{ id: string; name: string } | null>(null);
  const [error, setError] = useState('');
  const [draggingSource, setDraggingSource] = useState(false);
  const movingRow = useRef<string | null>(null);
  const [rowDrop, setRowDrop] = useState<{ id: string; after: boolean } | null>(null);
  useEffect(() => {
    const clearDrag = () => setDraggingSource(false);
    document.addEventListener('dragend', clearDrag);
    return () => document.removeEventListener('dragend', clearDrag);
  }, []);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<{
    draftKey: string;
    rowIds: string[];
    request: Submission;
  } | null>(null);
  const [archive, setArchive] = useState<Job | null>(null);
  const [monitorError, setMonitorError] = useState('');
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState('');
  const [readingFile, setReadingFile] = useState(false);
  const submitting = useRef(false);
  const draftChanged = useRef(false);
  const archiveKey = useRef(crypto.randomUUID());
  const focusRow = useRef<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const allJobs = Object.values(drafts).flatMap((list) => list.flatMap((row) => row.jobs || []));
  const running =
    allJobs.some((job) => job.status === 'rendering') || archive?.status === 'rendering';
  const locked = busy || !!pending || !!running;
  const jobs = rows.flatMap((row) => row.jobs || []);
  const ready =
    fileCount > 0 && jobs.length === fileCount && jobs.every((job) => job.status === 'complete');
  const duration = rows.reduce(
    (sum, row) =>
      sum +
      (sources.find((source) => source.id === row.sourceId)?.duration || 0) * rowFileCount(row),
    0,
  );
  const valid =
    rows.length > 0 &&
    fileCount <= 50 &&
    duration <= 600 &&
    rows.every(
      (row) =>
        rowOutputs(row).every((output) => validVariantName(output.name)) &&
        (sources.find((source) => source.id === row.sourceId)?.duration || 0) > 0,
    );
  const current = rows.find((row) => row.id === settings);
  const currentSource = sources.find((source) => source.id === current?.sourceId);
  const watchIds = [...allJobs, ...(archive ? [archive] : [])]
    .filter((job) => job.status === 'rendering')
    .map((job) => job.id)
    .join(',');

  function makeRow(source?: SourceChoice, previous?: Row): Row {
    return {
      id: crypto.randomUUID(),
      sourceId: source?.id || '',
      name:
        (source?.name || 'Render').slice(0, 70) + ' ' + String(rows.length + 1).padStart(2, '0'),
      formats: [...(previous?.formats || ['landscape'])],
      fileFormat: previous?.fileFormat || 'mp4',
      values: Object.fromEntries((source?.fields || []).map((field) => [field.id, field.value])),
    };
  }
  useEffect(() => {
    if (!drafts[draftKey])
      setRows(() => [
        makeRow(
          sources.find(
            (source) => source.id === 'project:' + (project?.activeCompositionId || project?.id),
          ) || sources[0],
        ),
      ]);
    setSettings(null);
  }, [draftKey]);
  useEffect(() => {
    if (!focusRow.current) return;
    listRef.current
      ?.querySelector<HTMLSelectElement>('[data-row-id="' + focusRow.current + '"] select')
      ?.focus();
    focusRow.current = null;
  }, [rows.length]);
  useEffect(() => {
    if (!watchIds) return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;
    const controller = new AbortController();
    async function poll() {
      try {
        for (const id of watchIds.split(',')) {
          const next = await api<Omit<Job, 'name'>>('/api/exports/' + id, {
            signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]),
          });
          if (disposed) return;
          setDrafts((previous) =>
            Object.fromEntries(
              Object.entries(previous).map(([key, list]) => [
                key,
                list.map((row) =>
                  row.jobs?.some((job) => job.id === id)
                    ? {
                        ...row,
                        jobs: row.jobs.map((job) => (job.id === id ? { ...job, ...next } : job)),
                      }
                    : row,
                ),
              ]),
            ),
          );
          setArchive((job) => (job?.id === id ? { ...job, ...next } : job));
        }
        if (!disposed) setMonitorError('');
      } catch (e) {
        if (!disposed) setMonitorError(message(e) + ' Reconnecting automatically.');
      } finally {
        if (!disposed) timer = setTimeout(() => void poll(), 3000);
      }
    }
    void poll();
    return () => {
      disposed = true;
      controller.abort();
      clearTimeout(timer);
    };
  }, [watchIds]);
  useEffect(() => {
    const leave = (event: BeforeUnloadEvent) => {
      if (pending || running || draftChanged.current) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', leave);
    return () => window.removeEventListener('beforeunload', leave);
  }, [drafts, pending, running]);

  function updateRow(id: string, changes: Partial<Row>) {
    draftChanged.current = true;
    setRows((list) =>
      list.map((row) => (row.id === id ? { ...row, ...changes, jobs: undefined } : row)),
    );
    setArchive(null);
  }
  function updateOutput(row: Row, outputId: string, changes: Partial<Output>) {
    if (locked) return;
    updateRow(
      row.id,
      outputId === row.id
        ? changes
        : {
            outputs: row.outputs?.map((output) =>
              output.id === outputId ? { ...output, ...changes } : output,
            ),
          },
    );
  }
  function addOutput(row: Row) {
    if (locked || fileCount >= 50) return;
    const previous = rowOutputs(row).at(-1)!;
    updateRow(row.id, {
      outputs: [
        ...(row.outputs || []),
        {
          id: crypto.randomUUID(),
          name: row.name.slice(0, 65) + ' — output ' + (rowOutputs(row).length + 1),
          values: { ...previous.values },
          formats: [previous.formats[0]],
          fileFormat: previous.fileFormat,
        },
      ],
    });
  }
  function removeOutput(row: Row, outputId: string) {
    if (locked || !row.outputs?.length) return;
    if (outputId === row.id) {
      const [next, ...outputs] = row.outputs;
      updateRow(row.id, {
        name: next.name,
        values: next.values,
        formats: next.formats,
        fileFormat: next.fileFormat,
        outputs,
      });
    } else updateRow(row.id, { outputs: row.outputs.filter((output) => output.id !== outputId) });
  }
  function moveRow(id: string, target: string, after: boolean) {
    if (
      locked ||
      id === target ||
      !rows.some((row) => row.id === id) ||
      !rows.some((row) => row.id === target)
    )
      return;
    draftChanged.current = true;
    setRows((list) => {
      const moved = list.find((row) => row.id === id)!;
      const next = list.filter((row) => row.id !== id);
      next.splice(next.findIndex((row) => row.id === target) + Number(after), 0, moved);
      return next;
    });
    setArchive(null);
    archiveKey.current = crypto.randomUUID();
  }
  function removeRows(ids: string[]) {
    if (locked) return;
    draftChanged.current = true;
    setRows((list) => list.filter((row) => !ids.includes(row.id)));
    setSelectedIds([]);
    setArchive(null);
  }
  function addRow(copy?: Row) {
    if (locked || fileCount + (copy ? rowFileCount(copy) : rows.at(-1)?.formats.length || 1) > 50)
      return;
    draftChanged.current = true;
    const previous = copy || rows.at(-1);
    const source = sources.find((item) => item.id === previous?.sourceId) || sources[0];
    const row = copy
      ? {
          ...copy,
          id: crypto.randomUUID(),
          name: copy.name.slice(0, 73) + ' — copy',
          values: { ...copy.values },
          formats: [...copy.formats],
          outputs: copy.outputs?.map((output) => ({
            ...output,
            id: crypto.randomUUID(),
            values: { ...output.values },
            formats: [...output.formats],
          })),
          jobs: undefined,
        }
      : makeRow(source, previous);
    focusRow.current = row.id;
    setRows((list) =>
      copy ? list.flatMap((item) => (item.id === copy.id ? [item, row] : [item])) : [...list, row],
    );
    setArchive(null);
  }
  function addSource(sourceId: string) {
    addSources([sourceId]);
  }
  function addSources(sourceIds: string[]) {
    if (locked) return;
    const chosen = [...new Set(sourceIds)].map((id) => sources.find((item) => item.id === id));
    if (!chosen.length || chosen.some((source) => !source)) return;
    const previous = rows.at(-1);
    const base =
      rows.length === 1 &&
      !rows[0].jobs?.length &&
      !sources.find((item) => item.id === rows[0].sourceId)?.duration
        ? []
        : rows;
    if (
      base.reduce((count, row) => count + rowFileCount(row), 0) +
        chosen.length * (previous?.formats.length || 1) >
      50
    ) {
      setError('This selection exceeds the limit of 50 files per batch.');
      return;
    }
    const added = chosen.map((source) => makeRow(source!, previous));
    draftChanged.current = true;
    focusRow.current = added[0].id;
    setRows(() => [...base, ...added]);
    setArchive(null);
    setError('');
  }
  async function render() {
    if (submitting.current || running || (!pending && !valid)) return;
    submitting.current = true;
    setBusy(true);
    setError('');
    try {
      let submission = pending;
      if (!submission) {
        const revision =
          project &&
          rows.some((row) => sources.find((source) => source.id === row.sourceId)?.compositionId)
            ? (await readProject(project.id)).remoteRevision
            : undefined;
        submission = {
          draftKey,
          rowIds: rows.flatMap((row) =>
            rowOutputs(row).flatMap((output) => output.formats.map(() => row.id)),
          ),
          request: {
            requestKey: crypto.randomUUID(),
            renders: rows.flatMap((row) => {
              const source = sources.find((item) => item.id === row.sourceId)!;
              return rowOutputs(row).flatMap((output) =>
                output.formats.map((format) => ({
                  ...(source.compositionId && project
                    ? {
                        projectId: project.id,
                        compositionId: source.compositionId,
                        blockId: source.blockId,
                        revision,
                      }
                    : { templateId: source.templateId }),
                  name:
                    output.formats.length > 1
                      ? output.name.trim().slice(0, 70) +
                        ' — ' +
                        ratios.find((ratio) => ratio.id === format)!.size.replace(':', 'x')
                      : output.name.trim(),
                  format: format + (output.fileFormat === 'mov' ? '-alpha' : ''),
                  values: output.values,
                })),
              );
            }),
          },
        };
      }
      setPending(submission);
      const result = await post<{ jobs: Job[] }>('/api/exports/batch', submission.request);
      const submitted = submission;
      setDrafts((previous) => ({
        ...previous,
        [submitted.draftKey]: previous[submitted.draftKey].map((row) => {
          const rowJobs = result.jobs.filter((_, index) => submitted.rowIds[index] === row.id);
          return rowJobs.length ? { ...row, jobs: rowJobs } : row;
        }),
      }));
      setArchive(null);
      archiveKey.current = crypto.randomUUID();
      setPending(null);
    } catch (e) {
      const status = (e as { status?: number }).status;
      if (status && status >= 400 && status < 500) setPending(null);
      setError(message(e));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  async function createArchive() {
    if (!ready || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError('');
    try {
      const job = await post<{ id: string; status: string }>('/api/exports/batch/archive', {
        name: projectName || 'Batch exports',
        jobIds: jobs.map((job) => job.id),
        requestKey: archiveKey.current,
      });
      setArchive({ ...job, name: 'Batch exports', progress: 0 });
    } catch (e) {
      setError(message(e));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  function appendImport() {
    if (!current || !currentSource) return;
    try {
      const variants = importVariants(importText, currentSource.fields);
      if (fileCount + variants.length * current.formats.length > 50)
        throw Error('A batch can contain up to 50 files.');
      draftChanged.current = true;
      setRows((list) => [
        ...list,
        ...variants.map((variant) => ({
          ...current,
          ...variant,
          id: crypto.randomUUID(),
          jobs: undefined,
          outputs: undefined,
        })),
      ]);
      setArchive(null);
      setSettings(null);
      setImportText('');
      setImportError('');
    } catch (e) {
      setImportError(message(e));
    }
  }
  const download = (job: Job, extension = job.format?.endsWith('-alpha') ? 'mov' : 'mp4') => (
    <a
      className="batch-download"
      href={'/api/exports/' + job.id + '/video'}
      download={job.name.replace(/[<>:"/\\|?*]/g, '-') + '.' + extension}
      aria-label={'Download ' + job.name}
      title={'Download ' + extension.toUpperCase()}
    >
      <I.Download />
    </a>
  );

  const renderAction = mode === 'batch' && (
    <button
      className="export-primary"
      disabled={busy || !!running || (!pending && !valid)}
      onClick={() => void render()}
    >
      {busy || running ? <ProgressRing label={busy ? 'Submitting' : 'Rendering'} /> : <I.Play />}
      {pending && !busy
        ? 'Retry submission'
        : running
          ? 'Rendering…'
          : 'Render ' + fileCount + (fileCount === 1 ? ' file' : ' files')}
    </button>
  );
  const settingsContent = current && (
    <div className="batch-settings">
      {current.jobs?.find((job) => job.error) && (
        <p className="ui-error" role="alert">
          {current.jobs.find((job) => job.error)?.error}
        </p>
      )}
      {rowOutputs(current).map((output, index) => (
        <fieldset key={output.id} className="batch-output" disabled={locked}>
          <legend>Output {index + 1}</legend>
          <div className="batch-output-controls">
            <label>
              File name
              <input
                value={output.name}
                maxLength={80}
                onChange={(event) => updateOutput(current, output.id, { name: event.target.value })}
              />
            </label>
            <label>
              Format
              <select
                value={output.fileFormat}
                onChange={(event) =>
                  updateOutput(current, output.id, {
                    fileFormat: event.target.value as 'mp4' | 'mov',
                  })
                }
              >
                <option value="mp4">mp4</option>
                <option value="mov">mov</option>
              </select>
            </label>
            <label>
              Ratio
              <select
                value={output.formats.join(',')}
                onChange={(event) =>
                  updateOutput(current, output.id, { formats: [event.target.value as Resolution] })
                }
              >
                {output.formats.length > 1 && (
                  <option value={output.formats.join(',')}>
                    {output.formats
                      .map((format) => ratios.find((ratio) => ratio.id === format)?.size)
                      .join(' + ')}
                  </option>
                )}
                {ratios.map((ratio) => (
                  <option key={ratio.id} value={ratio.id}>
                    {ratio.size}
                  </option>
                ))}
              </select>
            </label>
            <IconButton
              label={'Remove output ' + (index + 1)}
              disabled={locked || rowOutputs(current).length === 1}
              onClick={() => removeOutput(current, output.id)}
            >
              <I.Close />
            </IconButton>
          </div>
          <div className="batch-exposed-fields">
            {(currentSource?.fields || []).map((field) => (
              <label key={field.id}>
                {field.label}
                <input
                  value={output.values[field.id] ?? field.value}
                  maxLength={5000}
                  onChange={(event) =>
                    updateOutput(current, output.id, {
                      values: { ...output.values, [field.id]: event.target.value },
                    })
                  }
                />
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      <button
        className="batch-add-output"
        disabled={locked || fileCount >= 50}
        onClick={() => addOutput(current)}
      >
        <I.Plus /> Add output
      </button>
      {currentSource && !currentSource.fields.length && (
        <p className="batch-note">This source has no editable text fields.</p>
      )}
      {!!currentSource?.fields.length && (
        <details className="batch-import">
          <summary>Import text variations</summary>
          <p className="batch-note">
            Paste spreadsheet data or load CSV / TSV. Each row adds a render with these settings.
          </p>
          <label>
            CSV / TSV file
            <input
              type="file"
              accept=".csv,.tsv,text/csv,text/tab-separated-values"
              disabled={locked || readingFile}
              onChange={async (event) => {
                const file = event.target.files?.[0];
                if (!file) return;
                setReadingFile(true);
                setImportError('');
                try {
                  if (file.size > 1_000_000) throw Error('Import limited to 1 MB.');
                  setImportText(await file.text());
                } catch (e) {
                  setImportError(message(e));
                } finally {
                  setReadingFile(false);
                }
              }}
            />
          </label>
          <label>
            Spreadsheet data
            <textarea
              rows={5}
              maxLength={1_000_000}
              value={importText}
              disabled={locked || readingFile}
              placeholder={['_filename', ...currentSource.fields.map((field) => field.id)].join(
                '\t',
              )}
              onChange={(event) => setImportText(event.target.value)}
            />
          </label>
          {importError && (
            <p className="ui-error" role="alert">
              {importError}
            </p>
          )}
          <button disabled={locked || readingFile || !importText.trim()} onClick={appendImport}>
            Add renders
          </button>
        </details>
      )}
    </div>
  );
  const content = (
    <main
      className={renderWorkspace ? 'batch-page batch-embedded' : 'batch-page'}
      data-dragging-source={draggingSource || undefined}
      onDragOver={(event) => {
        if (
          mode !== 'batch' ||
          !event.dataTransfer.types.includes('application/x-cavalry-batch-source')
        )
          return;
        event.preventDefault();
        const allowed = !locked && fileCount + (rows.at(-1)?.formats.length || 1) <= 50;
        event.dataTransfer.dropEffect = allowed ? 'copy' : 'none';
        setDraggingSource(allowed);
      }}
      onDragLeave={(event) => {
        if (
          !(event.relatedTarget instanceof Node) ||
          !event.currentTarget.contains(event.relatedTarget)
        )
          setDraggingSource(false);
      }}
      onDrop={(event) => {
        setDraggingSource(false);
        if (
          mode !== 'batch' ||
          !event.dataTransfer.types.includes('application/x-cavalry-batch-source')
        )
          return;
        event.preventDefault();
        event.stopPropagation();
        const multiple = event.dataTransfer.getData('application/x-cavalry-batch-sources');
        if (!multiple) {
          addSource(event.dataTransfer.getData('application/x-cavalry-batch-source'));
          return;
        }
        try {
          const ids: unknown = JSON.parse(multiple);
          if (Array.isArray(ids) && ids.length <= 50 && ids.every((id) => typeof id === 'string'))
            addSources(ids);
        } catch {
          // Ignore an invalid drag payload.
        }
      }}
    >
      {!renderWorkspace && active && (
        <WorkspaceTopbar
          navigation={workspaceBar}
          tabs={
            <WorkspaceNavigation>
              <button aria-label="Home" title="Home" onClick={() => onNavigate('home')}>
                <I.Home />
              </button>
              <button onClick={() => onNavigate('files')}>Files</button>
              <button onClick={onStudio}>Studio</button>
              <button aria-current={mode === 'batch' ? 'page' : undefined} onClick={onBatch}>
                Export
              </button>
            </WorkspaceNavigation>
          }
        >
          {renderAction}
        </WorkspaceTopbar>
      )}
      <div className="batch-workspace">
        {!renderWorkspace && mode === 'batch' && (
          <details className="batch-library-pane" open>
            <summary>Library</summary>
            <LibrarySidebar
              sources={mediaSources}
              disabled={locked || fileCount + (rows.at(-1)?.formats.length || 1) > 50}
              onAdd={(composition) => addSource(composition.id)}
              onChooseComposition={(id) => addSource('project:' + id)}
            />
          </details>
        )}
        <div className="ui-page batch-content">
          <PageHeading
            title="Export"
            description={
              mode === 'project'
                ? projectName || 'Choose a project to export.'
                : projectName || 'One source, up to three ratios.'
            }
          />
          <section hidden={mode !== 'project'} aria-label="Project export">
            {projectExport}
            {!projectName && (
              <EmptyState
                title="Choose a project"
                description="Open a project tab, then click Export."
              />
            )}
          </section>
          <div hidden={mode !== 'batch'}>
            {error && (
              <p className="ui-error" role="alert">
                {error}
              </p>
            )}
            {monitorError && (
              <p className="ui-error" role="alert">
                {monitorError}
              </p>
            )}
            {pending && !busy && (
              <p className="batch-note" role="status">
                Retry safely with the same request. No duplicate renders.
              </p>
            )}
            {catalogError && (
              <p className="ui-error" role="alert">
                {catalogError} <button onClick={retry}>Reload sources</button>
              </p>
            )}
            {selected.length > 0 && (
              <div className="batch-selection-heading">
                <div className="file-selection-bar" role="group" aria-label="Render actions">
                  <>
                    <IconButton
                      label="Clear render selection"
                      disabled={locked}
                      onClick={() => {
                        setSelectedIds([]);
                      }}
                    >
                      <I.Close />
                    </IconButton>
                    <span aria-live="polite">{selected.length} selected</span>
                    <IconButton
                      label={'Remove ' + selected.length + ' renders'}
                      disabled={locked}
                      onClick={() => removeRows(selected.map((row) => row.id))}
                    >
                      <I.Trash />
                    </IconButton>
                  </>
                  <span className="file-selection-meta">{fileCount} / 50 files</span>
                </div>
              </div>
            )}
            <div className="file-list-frame" data-selecting={selected.length > 0 || undefined}>
              <div
                className="batch-table-scroll"
                ref={listRef}
                role="region"
                aria-label="Render queue"
                tabIndex={0}
              >
                <table className="batch-render-table">
                  <colgroup>
                    <col className="batch-selection-column" />
                    <col className="batch-source-column" />
                    <col className="batch-name-column" />
                    <col className="batch-ratio-column" />
                    <col className="batch-format-column" />
                    <col className="batch-status-column" />
                  </colgroup>
                  <thead>
                    <tr>
                      <th scope="col">
                        <label className="batch-select">
                          <input
                            type="checkbox"
                            aria-label="Select renders to delete"
                            checked={rows.length > 0 && selected.length === rows.length}
                            ref={(input) => {
                              if (input)
                                input.indeterminate =
                                  selected.length > 0 && selected.length < rows.length;
                            }}
                            disabled={locked || !rows.length}
                            onChange={() => {
                              setSelectedIds(
                                selected.length === rows.length ? [] : rows.map((row) => row.id),
                              );
                            }}
                          />
                        </label>
                      </th>
                      <th scope="col">Source</th>
                      <th scope="col">File name</th>
                      <th scope="col">Ratios</th>
                      <th scope="col">Format</th>
                      <th scope="col">
                        <div className="batch-row-actions">
                          <IconButton
                            label="Add render"
                            disabled={locked || fileCount + (rows.at(-1)?.formats.length || 1) > 50}
                            onClick={() => addRow()}
                          >
                            <I.Plus />
                          </IconButton>
                        </div>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row, index) => {
                      const source = sources.find((item) => item.id === row.sourceId);
                      const rowJobs = row.jobs || [];
                      const status = rowJobs.some((job) => job.status === 'failed')
                        ? 'failed'
                        : rowJobs.some((job) => job.status === 'rendering')
                          ? 'rendering'
                          : rowJobs.length === rowFileCount(row) &&
                              rowJobs.every((job) => job.status === 'complete')
                            ? 'complete'
                            : undefined;
                      const progress = rowJobs.length
                        ? Math.round(
                            rowJobs.reduce((sum, job) => sum + (job.progress || 0), 0) /
                              rowJobs.length,
                          )
                        : 0;
                      const problem = !source
                        ? 'Choose a source'
                        : !source.duration
                          ? 'Empty in Studio'
                          : !rowOutputs(row).every((output) => validVariantName(output.name))
                            ? 'Name required'
                            : '';
                      return (
                        <Fragment key={row.id}>
                          <tr
                            aria-expanded={settings === row.id}
                            data-row-id={row.id}
                            tabIndex={0}
                            draggable={!locked && rows.length > 1 && renamingRow?.id !== row.id}
                            onClick={(event) => {
                              if (
                                locked ||
                                (event.target as HTMLElement).closest(
                                  'button, label, input, select',
                                )
                              )
                                return;
                              setSelectedIds((ids) =>
                                event.ctrlKey || event.metaKey
                                  ? ids.includes(row.id)
                                    ? ids.filter((id) => id !== row.id)
                                    : [...ids, row.id]
                                  : [row.id],
                              );
                              if (!event.ctrlKey && !event.metaKey) {
                                setSettings((previous) => (previous === row.id ? null : row.id));
                              }
                            }}
                            onDoubleClick={(event) => {
                              if (
                                (event.target as HTMLElement).closest(
                                  'button, label, input, select',
                                )
                              )
                                return;
                              setSettings(row.id);
                            }}
                            onKeyDown={(event) => {
                              if (event.target !== event.currentTarget || event.key !== 'Enter')
                                return;
                              event.preventDefault();
                              setSettings(row.id);
                            }}
                            onDragStart={(event) => {
                              if (locked || rows.length < 2) {
                                event.preventDefault();
                                return;
                              }
                              movingRow.current = row.id;
                              setSelectedIds([row.id]);
                              event.dataTransfer.setData('application/x-cavalry-batch-row', row.id);
                              event.dataTransfer.effectAllowed = 'move';
                              event.dataTransfer.setDragImage(event.currentTarget, 24, 16);
                            }}
                            onDragEnd={() => {
                              movingRow.current = null;
                              setRowDrop(null);
                            }}
                            data-drop-position={
                              rowDrop?.id === row.id
                                ? rowDrop.after
                                  ? 'after'
                                  : 'before'
                                : undefined
                            }
                            onDragOver={(event) => {
                              if (
                                locked ||
                                !movingRow.current ||
                                !event.dataTransfer.types.includes(
                                  'application/x-cavalry-batch-row',
                                )
                              )
                                return;
                              event.preventDefault();
                              event.stopPropagation();
                              event.dataTransfer.dropEffect = 'move';
                              const rect = event.currentTarget.getBoundingClientRect();
                              setRowDrop({
                                id: row.id,
                                after: event.clientY > rect.top + rect.height / 2,
                              });
                            }}
                            onDragLeave={(event) => {
                              if (
                                !(event.relatedTarget instanceof Node) ||
                                !event.currentTarget.contains(event.relatedTarget)
                              )
                                setRowDrop(null);
                            }}
                            onDrop={(event) => {
                              if (
                                !event.dataTransfer.types.includes(
                                  'application/x-cavalry-batch-row',
                                )
                              )
                                return;
                              event.preventDefault();
                              event.stopPropagation();
                              const rect = event.currentTarget.getBoundingClientRect();
                              moveRow(
                                event.dataTransfer.getData('application/x-cavalry-batch-row'),
                                row.id,
                                event.clientY > rect.top + rect.height / 2,
                              );
                              movingRow.current = null;
                              setRowDrop(null);
                            }}
                            data-selected={selectedIds.includes(row.id) || undefined}
                            data-invalid={!!problem || undefined}
                          >
                            <td>
                              <label className="batch-select">
                                <input
                                  type="checkbox"
                                  aria-label={'Select render ' + (index + 1)}
                                  checked={selectedIds.includes(row.id)}
                                  disabled={locked}
                                  onChange={() =>
                                    setSelectedIds((ids) =>
                                      ids.includes(row.id)
                                        ? ids.filter((id) => id !== row.id)
                                        : [...ids, row.id],
                                    )
                                  }
                                />
                              </label>
                            </td>
                            <td>
                              <div className="batch-source-cell">
                                <button
                                  type="button"
                                  className="batch-row-grip"
                                  aria-label={'Move render ' + (index + 1)}
                                  title="Drag to reorder · Arrow keys to move"
                                  disabled={locked || rows.length < 2}
                                  draggable={!locked && rows.length > 1}
                                  onKeyDown={(event) => {
                                    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')
                                      return;
                                    event.preventDefault();
                                    const after = event.key === 'ArrowDown';
                                    const target = rows[index + (after ? 1 : -1)];
                                    if (target) moveRow(row.id, target.id, after);
                                  }}
                                >
                                  <I.Vid />
                                </button>
                                <select
                                  aria-label={'Source ' + (index + 1)}
                                  value={row.sourceId}
                                  disabled={locked}
                                  onChange={(event) => {
                                    const next = sources.find(
                                      (item) => item.id === event.target.value,
                                    );
                                    updateRow(row.id, {
                                      sourceId: event.target.value,
                                      outputs: row.outputs?.map((output) => ({
                                        ...output,
                                        values: Object.fromEntries(
                                          (next?.fields || []).map((field) => [
                                            field.id,
                                            field.value,
                                          ]),
                                        ),
                                      })),
                                      name: next?.name || row.name,
                                      values: Object.fromEntries(
                                        (next?.fields || []).map((field) => [
                                          field.id,
                                          field.value,
                                        ]),
                                      ),
                                    });
                                  }}
                                >
                                  <option value="">Choose a source</option>
                                  {row.sourceId && !source && (
                                    <option value={row.sourceId}>Unavailable source</option>
                                  )}
                                  {[
                                    'Studio compositions',
                                    'Project motions',
                                    'Motion templates',
                                  ].map(
                                    (group) =>
                                      sources.some((item) => item.group === group) && (
                                        <optgroup key={group} label={group}>
                                          {sources
                                            .filter((item) => item.group === group)
                                            .map((item) => (
                                              <option key={item.id} value={item.id}>
                                                {item.name}
                                              </option>
                                            ))}
                                        </optgroup>
                                      ),
                                  )}
                                </select>
                              </div>
                            </td>
                            <td>
                              <input
                                aria-label={'File name ' + (index + 1)}
                                value={renamingRow?.id === row.id ? renamingRow.name : row.name}
                                readOnly={renamingRow?.id !== row.id}
                                title="Double-click to rename"
                                onDoubleClick={(event) => {
                                  event.stopPropagation();
                                  if (locked) return;
                                  setRenamingRow({ id: row.id, name: row.name });
                                  event.currentTarget.select();
                                }}
                                onBlur={() => {
                                  if (renamingRow?.id !== row.id) return;
                                  if (renamingRow.name.trim())
                                    updateRow(row.id, { name: renamingRow.name.trim() });
                                  setRenamingRow(null);
                                }}
                                onKeyDown={(event) => {
                                  event.stopPropagation();
                                  if (event.key === 'F2') {
                                    event.preventDefault();
                                    setRenamingRow({ id: row.id, name: row.name });
                                    event.currentTarget.select();
                                  } else if (event.key === 'Enter') event.currentTarget.blur();
                                  else if (event.key === 'Escape') setRenamingRow(null);
                                }}
                                maxLength={80}
                                disabled={locked}
                                onChange={(event) =>
                                  setRenamingRow({ id: row.id, name: event.target.value })
                                }
                              />
                            </td>
                            <td>
                              <AnimatedSelection
                                className="batch-ratios"
                                label={'Aspect ratios ' + (index + 1)}
                              >
                                {ratios.map((ratio) => {
                                  const selected = row.formats.includes(ratio.id);
                                  return (
                                    <button
                                      key={ratio.id}
                                      type="button"
                                      aria-label={ratio.label + ' for render ' + (index + 1)}
                                      title={ratio.label}
                                      aria-pressed={selected}
                                      disabled={locked || (!selected && fileCount >= 50)}
                                      onClick={() => {
                                        if (selected && row.formats.length === 1) return;
                                        updateRow(row.id, {
                                          formats: selected
                                            ? row.formats.filter((format) => format !== ratio.id)
                                            : ratios
                                                .map((option) => option.id)
                                                .filter(
                                                  (format) =>
                                                    format === ratio.id ||
                                                    row.formats.includes(format),
                                                ),
                                        });
                                      }}
                                    >
                                      {ratio.size}
                                    </button>
                                  );
                                })}
                              </AnimatedSelection>
                            </td>
                            <td>
                              <div className="batch-format-cell">
                                <select
                                  aria-label={'File format ' + (index + 1)}
                                  value={row.fileFormat}
                                  disabled={locked}
                                  onChange={(event) =>
                                    updateRow(row.id, {
                                      fileFormat: event.target.value as 'mp4' | 'mov',
                                    })
                                  }
                                >
                                  <option value="mp4">mp4</option>
                                  <option value="mov">mov</option>
                                </select>
                                <IconButton
                                  label={'Render settings ' + (index + 1)}
                                  onClick={() => {
                                    setSettings(row.id);
                                    setImportError('');
                                    setImportText('');
                                  }}
                                >
                                  <I.Gear />
                                </IconButton>
                              </div>
                            </td>
                            <td>
                              <span
                                className="batch-row-status"
                                data-status={status || 'idle'}
                                title={
                                  rowJobs.find((job) => job.error)?.error ||
                                  (problem === 'Empty in Studio' ? undefined : problem)
                                }
                              >
                                {status === 'rendering'
                                  ? progress + '%'
                                  : status === 'complete'
                                    ? rowJobs.length === 1
                                      ? 'Ready'
                                      : ''
                                    : status === 'failed'
                                      ? 'Failed'
                                      : problem === 'Empty in Studio'
                                        ? null
                                        : problem || null}
                                {(!status || status === 'rendering') && (
                                  <ProgressRing
                                    label={
                                      status === 'rendering'
                                        ? 'Rendering ' + row.name
                                        : 'Not started · ' + row.name
                                    }
                                    value={status === 'rendering' ? progress : 0}
                                  />
                                )}
                                {rowJobs
                                  .filter((job) => job.status === 'complete')
                                  .map((job) => (
                                    <span key={job.id}>{download(job)}</span>
                                  ))}
                              </span>
                            </td>
                          </tr>
                          {settings === row.id && mode === 'batch' && (
                            <tr className="batch-detail-row">
                              <td colSpan={6}>
                                <section
                                  className="batch-inline-settings"
                                  aria-label={'Exposed properties for ' + row.name}
                                >
                                  {settingsContent}
                                </section>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
            {!rows.length && (
              <EmptyState
                title="Build your render list"
                description="Click + on the right to add a motion or a Studio composition."
              />
            )}
            <div className="batch-list-footer">
              <span className={duration > 600 ? 'ui-error' : ''}>
                {duration > 600
                  ? 'Over the 10-minute limit. Remove a render to continue.'
                  : 'Up to 50 files · 10 minutes per batch'}
              </span>
              {archive?.status === 'complete' ? (
                <a
                  className="ui-button"
                  href={'/api/exports/' + archive.id + '/video'}
                  download="batch-exports.zip"
                >
                  <I.Download /> Download ZIP
                </a>
              ) : (
                ready && (
                  <button
                    disabled={busy || archive?.status === 'rendering'}
                    onClick={() => void createArchive()}
                  >
                    {archive?.status === 'rendering' ? (
                      <ProgressRing label="Preparing ZIP" />
                    ) : (
                      <I.Download />
                    )}{' '}
                    Download all
                  </button>
                )
              )}
            </div>
            {archive?.status === 'failed' && (
              <p className="ui-error" role="alert">
                ZIP failed. Individual downloads remain available.
              </p>
            )}
          </div>
        </div>
      </div>
    </main>
  );
  return renderWorkspace ? (
    renderWorkspace({
      content,
      action: renderAction,
      properties: null,
      addSource,
      locked,
    })
  ) : (
    <div hidden={!active}>{content}</div>
  );
}
