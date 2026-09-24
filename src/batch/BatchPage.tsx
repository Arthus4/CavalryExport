import { useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { WorkspaceTopbar } from '../editor/ProjectBar';
import { EmptyState, IconButton, PageHeading, ProgressRing } from '../UI';
import I from '../editor/Icons';
import type { Resolution } from '../editor/types';
import { DeploymentContext } from '../DeploymentContext';
import { api, useCatalog } from '../templates/Catalog';
import Dialog from '../templates/Dialog';
import LivePreview from '../player/LivePreview';
import HomeConnection from '../workspace/HomeConnection';
import { downloadLocal } from '../localCompanion';
import { importVariants, MAX_VARIANTS, validVariantName, type Variant } from './data';
import './batch.css';

type Row = Variant & { id: string };
type Job = { id: string; name: string; status: string; progress: number; error?: string };
type Submission = {
  templateId: string;
  format: Resolution;
  variants: Variant[];
  requestKey: string;
};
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
  active,
  mode,
  onMode,
  projectExport,
  projectName,
}: {
  workspaceBar: ReactNode;
  active: boolean;
  mode: 'project' | 'batch';
  onMode: (mode: 'project' | 'batch') => void;
  projectExport: ReactNode;
  projectName?: string;
}) {
  const { library, error: catalogError, retry } = useCatalog();
  const deployment = useContext(DeploymentContext);
  const [templateId, setTemplateId] = useState('');
  const [format, setFormat] = useState<Resolution>('landscape');
  const [rows, setRows] = useState<Row[]>([]);
  const [selected, setSelected] = useState('');
  const [error, setError] = useState('');
  const [importing, setImporting] = useState(false);
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState('');
  const [readingFile, setReadingFile] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Submission | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [archive, setArchive] = useState<Job | null>(null);
  const [monitorError, setMonitorError] = useState('');
  const archiveKey = useRef(crypto.randomUUID());
  const submitting = useRef(false);
  const template = library.find((item) => item.id === templateId);
  const fields = template?.fields.filter((field) => field.type === 'text') ?? [];
  const current = rows.find((row) => row.id === selected) ?? rows[0];
  const running = jobs.some((job) => job.status === 'rendering') || archive?.status === 'rendering';
  const locked = busy || !!pending || !!running;
  const ready = jobs.length > 0 && jobs.every((job) => job.status === 'complete');
  const rendererAvailable =
    deployment.mode === 'node' || !!deployment.cloud || !!deployment.companion;
  const tooLong = !!template && template.duration * rows.length > 600;
  const completed = jobs.filter((job) => job.status === 'complete').length;
  const watchIds = [...jobs, ...(archive ? [archive] : [])]
    .filter((job) => job.status === 'rendering')
    .map((job) => job.id)
    .join(',');

  useEffect(() => {
    if (!watchIds) return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;
    const controller = new AbortController();
    async function poll() {
      try {
        // At most 50 jobs; sequential reads avoid flooding Desktop's peer transport.
        for (const id of watchIds.split(',')) {
          if (disposed) return;
          const next = await api<Omit<Job, 'name'>>('/api/exports/' + id, {
            signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]),
          });
          if (disposed) return;
          setJobs((list) => list.map((job) => (job.id === id ? { ...job, ...next } : job)));
          setArchive((job) => (job?.id === id ? { ...job, ...next } : job));
        }
        if (!disposed) setMonitorError('');
      } catch (e) {
        if (!disposed)
          setMonitorError(message(e) + ' Reconnecting automatically; no render is resubmitted.');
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
      if (rows.length || pending || running) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', leave);
    return () => window.removeEventListener('beforeunload', leave);
  }, [rows.length, pending, running]);

  function addRow(copy?: Row) {
    if (!template || locked || rows.length >= MAX_VARIANTS) return;
    const row = {
      id: crypto.randomUUID(),
      name: copy
        ? copy.name.slice(0, 73) + ' — copy'
        : 'Variant ' + String(rows.length + 1).padStart(2, '0'),
      values: copy
        ? { ...copy.values }
        : Object.fromEntries(fields.map((field) => [field.id, field.value])),
    };
    setRows((list) => [...list, row]);
    setSelected(row.id);
  }
  function changeTemplate(id: string) {
    if (
      rows.length &&
      !window.confirm(
        'Change template and clear these variants? Existing render results will be kept.',
      )
    )
      return;
    setTemplateId(id);
    setRows([]);
    setSelected('');
    setError('');
  }
  function appendImport() {
    try {
      const imported = importVariants(importText, fields);
      if (rows.length + imported.length > MAX_VARIANTS)
        throw Error('A batch can contain up to 50 variants.');
      const next = imported.map((row) => ({ ...row, id: crypto.randomUUID() }));
      setRows((list) => [...list, ...next]);
      setSelected(next[0].id);
      setImporting(false);
      setImportText('');
      setImportError('');
    } catch (e) {
      setImportError(message(e));
    }
  }
  async function render() {
    if (submitting.current || !template || !rows.length || running || tooLong || !rendererAvailable)
      return;
    if (rows.some((row) => !validVariantName(row.name))) {
      setError('Give every variant a printable name.');
      return;
    }
    const request = pending ?? {
      templateId: template.id,
      format,
      requestKey: crypto.randomUUID(),
      variants: rows.map(({ name, values }) => ({ name: name.trim(), values })),
    };
    submitting.current = true;
    setBusy(true);
    setPending(request);
    setError('');
    try {
      const result = await post<{ jobs: Job[] }>('/api/exports/batch', request);
      setJobs(result.jobs);
      setArchive(null);
      archiveKey.current = crypto.randomUUID();
      setPending(null);
    } catch (e) {
      // Retain the idempotency key after ambiguous transport failures.
      const status = (e as { status?: number }).status;
      if (status && status >= 400 && status < 500) setPending(null);
      setError(message(e));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  async function createArchive() {
    if (!ready || submitting.current || archive) return;
    submitting.current = true;
    setBusy(true);
    setError('');
    try {
      const job = await post<{ id: string; status: string }>('/api/exports/batch/archive', {
        name: 'Batch exports',
        jobIds: jobs.map((item) => item.id),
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
  const download = (job: Job, extension = 'mp4') => (
    <a
      className="ui-button"
      href={'/api/exports/' + job.id + '/video'}
      download={job.name.replace(/[<>:"/\\|?*]/g, '-') + '.' + extension}
      onClick={(event) => void downloadLocal(event)}
    >
      Download {extension.toUpperCase()}
    </a>
  );

  return (
    <main className="batch-page">
      {active && (
        <WorkspaceTopbar navigation={workspaceBar}>
          {mode === 'batch' && (
            <button
              className="export-primary"
              disabled={
                busy || !!running || !template || !rows.length || tooLong || !rendererAvailable
              }
              onClick={() => void render()}
            >
              {busy ? <ProgressRing label="Submitting" /> : <I.Play />}
              {pending
                ? 'Retry submission'
                : running
                  ? 'Rendering…'
                  : 'Render ' + rows.length + ' variants'}
            </button>
          )}
        </WorkspaceTopbar>
      )}
      <div className="ui-page batch-content">
        <PageHeading
          title="Export"
          description={
            mode === 'project'
              ? projectName || 'Open a project and choose Export to prepare its video.'
              : 'One template. Every variation. Separate files, ready to deliver.'
          }
        />
        <nav className="export-modes" aria-label="Export mode">
          <button aria-pressed={mode === 'project'} onClick={() => onMode('project')}>
            Project
          </button>
          <button aria-pressed={mode === 'batch'} onClick={() => onMode('batch')}>
            Batch variants
          </button>
        </nav>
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
          {pending && !busy && (
            <p className="batch-note" role="status">
              The submission could not be confirmed. Retry uses the same request key to avoid
              duplicate renders.
            </p>
          )}
          {catalogError && (
            <div className="ui-error" role="alert">
              {catalogError} <button onClick={retry}>Reload templates</button>
            </div>
          )}
          {!rendererAvailable && (
            <section className="batch-connect" aria-label="Render connection">
              <p>Connect Cavalry Export or a Node to render. You can prepare your variants now.</p>
              <HomeConnection summary />
            </section>
          )}
          <section className="batch-setup" aria-label="Batch settings">
            <label>
              Template
              <select
                value={templateId}
                disabled={locked}
                onChange={(event) => changeTemplate(event.target.value)}
              >
                <option value="">Choose a motion template</option>
                {library.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.folder ? item.folder + ' / ' : ''}
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Output format
              <select
                value={format}
                disabled={locked}
                onChange={(event) => setFormat(event.target.value as Resolution)}
              >
                <option value="landscape">Landscape · 16:9</option>
                <option value="portrait">Portrait · 9:16</option>
                <option value="square">Square · 1:1</option>
              </select>
            </label>
            <div className="batch-spec">
              <strong>MP4 video</strong>
              <span>One file per row · No alpha channel</span>
            </div>
          </section>
          {!template ? (
            <EmptyState
              icon={<I.Vid />}
              title="Start with your motion template"
              description={
                library.length
                  ? 'Choose a template above, then add your names, titles and other text variations.'
                  : 'No templates available yet. Add or assign a motion template to this account, then reload.'
              }
            >
              {!library.length && <button onClick={retry}>Reload templates</button>}
            </EmptyState>
          ) : (
            <div className="batch-workbench">
              <section className="batch-data" aria-labelledby="batch-variants-title">
                <header className="batch-panel-heading">
                  <div>
                    <h2 id="batch-variants-title">
                      Variants{' '}
                      <span>
                        {rows.length} / {MAX_VARIANTS}
                      </span>
                    </h2>
                    <p>Each row becomes a separate video.</p>
                  </div>
                  <button
                    disabled={locked || rows.length >= MAX_VARIANTS}
                    onClick={() => {
                      setImporting(true);
                      setImportError('');
                    }}
                  >
                    <I.Upload />
                    Import data
                  </button>
                </header>
                {rows.length ? (
                  <div
                    className="batch-table-scroll"
                    tabIndex={0}
                    role="region"
                    aria-label="Editable variants"
                  >
                    <table className="batch-table">
                      <thead>
                        <tr>
                          <th scope="col">Preview</th>
                          <th scope="col">Variant name</th>
                          {fields.map((field) => (
                            <th scope="col" key={field.id}>
                              {field.label}
                            </th>
                          ))}
                          <th scope="col">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((row, index) => (
                          <tr key={row.id} data-selected={current?.id === row.id || undefined}>
                            <td>
                              <button
                                className="batch-row-index"
                                aria-label={'Preview variant ' + (index + 1)}
                                aria-pressed={current?.id === row.id}
                                onClick={() => setSelected(row.id)}
                              >
                                {String(index + 1).padStart(2, '0')}
                              </button>
                            </td>
                            <td>
                              <input
                                aria-label={'Variant name, row ' + (index + 1)}
                                maxLength={80}
                                value={row.name}
                                disabled={locked}
                                onFocus={() => setSelected(row.id)}
                                onChange={(event) =>
                                  setRows((list) =>
                                    list.map((item) =>
                                      item.id === row.id
                                        ? { ...item, name: event.target.value }
                                        : item,
                                    ),
                                  )
                                }
                              />
                            </td>
                            {fields.map((field) => (
                              <td key={field.id}>
                                <input
                                  aria-label={field.label + ', row ' + (index + 1)}
                                  maxLength={5000}
                                  value={row.values[field.id] ?? field.value}
                                  disabled={locked}
                                  onFocus={() => setSelected(row.id)}
                                  onChange={(event) =>
                                    setRows((list) =>
                                      list.map((item) =>
                                        item.id === row.id
                                          ? {
                                              ...item,
                                              values: {
                                                ...item.values,
                                                [field.id]: event.target.value,
                                              },
                                            }
                                          : item,
                                      ),
                                    )
                                  }
                                />
                              </td>
                            ))}
                            <td>
                              <div className="batch-row-actions">
                                <IconButton
                                  label={'Duplicate variant ' + (index + 1)}
                                  disabled={locked || rows.length >= MAX_VARIANTS}
                                  onClick={() => addRow(row)}
                                >
                                  <I.Copy />
                                </IconButton>
                                <IconButton
                                  label={'Remove variant ' + (index + 1)}
                                  disabled={locked}
                                  onClick={() =>
                                    setRows((list) => list.filter((item) => item.id !== row.id))
                                  }
                                >
                                  <I.Trash />
                                </IconButton>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <EmptyState
                    title="Add your first variation"
                    description="Type your data, import a CSV, or paste rows copied from Google Sheets or Excel."
                  />
                )}
                <footer className="batch-data-footer">
                  <button disabled={locked || rows.length >= MAX_VARIANTS} onClick={() => addRow()}>
                    <I.Plus />
                    Add variant
                  </button>
                  <span>Text fields only · Template media stays unchanged</span>
                </footer>
              </section>
              <aside className="batch-inspector" aria-label="Variant preview">
                <header className="batch-panel-heading">
                  <div>
                    <h2>Preview</h2>
                    <p>{current?.name || 'Template defaults'}</p>
                  </div>
                  <span>{template.duration}s</span>
                </header>
                {active && mode === 'batch' && (
                  <LivePreview
                    comp={{
                      ...template,
                      format,
                      fields: template.fields.map((field) => ({
                        ...field,
                        value: current?.values[field.id] ?? field.value,
                      })),
                    }}
                  />
                )}
                <div className="batch-inspector-note">
                  <strong>{template.name}</strong>
                  <p>Preview the selected row before rendering. No timeline, no assembly.</p>
                </div>
              </aside>
            </div>
          )}
          <div className="batch-footnote">
            <span>
              {tooLong
                ? 'This batch exceeds the 10-minute total duration limit.'
                : 'Up to 50 variants · 10 minutes total per batch'}
            </span>
            <span>Draft kept while this workspace is open.</span>
          </div>
          {jobs.length > 0 && (
            <section className="batch-results" aria-labelledby="batch-results-title">
              <header className="batch-panel-heading">
                <div>
                  <h2 id="batch-results-title">Render results</h2>
                  <p role="status">
                    {completed} of {jobs.length} ready · Renders run on your connected machine.
                  </p>
                </div>
                {archive?.status === 'complete' ? (
                  download(archive, 'zip')
                ) : (
                  <button
                    disabled={!ready || busy || !!archive}
                    onClick={() => void createArchive()}
                  >
                    {archive?.status === 'rendering' ? (
                      <ProgressRing label="Preparing ZIP" />
                    ) : (
                      <I.Folder />
                    )}
                    Download ZIP
                  </button>
                )}
              </header>
              {monitorError && (
                <p className="ui-error" role="alert">
                  {monitorError}
                </p>
              )}
              {archive?.status === 'failed' && (
                <p className="ui-error" role="alert">
                  {archive.error || 'ZIP creation failed. Individual files remain available.'}
                </p>
              )}
              <ul>
                {jobs.map((job) => (
                  <li key={job.id}>
                    <span className="batch-result-name">{job.name}</span>
                    <span className="batch-job-status" data-status={job.status}>
                      {job.status === 'rendering' && (
                        <ProgressRing label={'Rendering ' + job.name} value={job.progress} />
                      )}
                      {job.status === 'complete'
                        ? 'Ready'
                        : job.status === 'failed'
                          ? job.error || 'Render failed'
                          : Math.round(job.progress || 0) + '%'}
                    </span>
                    {job.status === 'complete' && download(job)}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {active && mode === 'batch' && importing && (
            <Dialog title="Import variants" busy={readingFile} onClose={() => setImporting(false)}>
              <div className="batch-import">
                <p>
                  Paste cells from Google Sheets or Excel, or open a CSV. The first row must contain
                  field IDs or labels. Missing fields keep their template defaults.
                </p>
                <p>
                  Available columns:{' '}
                  <strong>
                    {fields.map((field) => field.label + ' (' + field.id + ')').join(', ') ||
                      'No editable text fields'}
                  </strong>
                  . Optional file names: <code>_filename</code>.
                </p>
                <label>
                  CSV / TSV file
                  <input
                    type="file"
                    accept=".csv,.tsv,text/csv,text/tab-separated-values"
                    disabled={readingFile}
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
                    rows={8}
                    value={importText}
                    maxLength={1_000_000}
                    disabled={readingFile}
                    placeholder={['_filename', ...fields.map((field) => field.id)].join('\t')}
                    onChange={(event) => setImportText(event.target.value)}
                  />
                </label>
                <p className="batch-note">
                  Google Sheets live sync is not connected. Copy and paste is available now.
                </p>
                {importError && (
                  <p className="ui-error" role="alert">
                    {importError}
                  </p>
                )}
                <button
                  className="primary"
                  disabled={readingFile || !importText.trim()}
                  onClick={appendImport}
                >
                  Append rows
                </button>
              </div>
            </Dialog>
          )}
        </div>
      </div>
    </main>
  );
}
