import { useEffect, useState } from 'react';
import { loadProjects, restoreProject, type Project } from '../editor/projectStore';
import { PageHeading, EmptyState, IconButton } from '../UI';
import I from '../editor/Icons';
import { api } from '../api';
import { updateCloudTrash, type CloudFile, type Listing } from './CloudFiles';
import { fileSize, updated } from './fileMetadata';

export default function ProjectTrash({
  onRestored,
  onBack,
}: {
  onRestored: () => void;
  onBack: () => void;
}) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [files, setFiles] = useState<CloudFile[]>([]);
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function refresh() {
    try {
      const [projects, listing] = await Promise.all([
        loadProjects(true),
        api<Listing>('/api/cloud/files'),
      ]);
      setProjects(projects);
      setFiles(listing.files.filter((file) => !!file.trashedAt));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load Trash.');
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void refresh();
  }, []);

  const visibleProjects = projects.filter((project) =>
    project.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
  );
  const visibleFiles = files.filter((file) =>
    file.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
  );
  const keys = [
    ...visibleProjects.map((project) => 'project:' + project.id),
    ...visibleFiles.map((file) => file.kind + ':' + file.id),
  ];
  const selectedCount = keys.filter((key) => selectedKeys.includes(key)).length;
  const select = (key: string, name: string) => (
    <div className="cloud-file-actions">
      <label className="cloud-file-select">
        <input
          type="checkbox"
          aria-label={'Select ' + name}
          disabled={busy}
          checked={selectedKeys.includes(key)}
          onChange={() =>
            setSelectedKeys((current) =>
              current.includes(key) ? current.filter((item) => item !== key) : [...current, key],
            )
          }
        />
      </label>
    </div>
  );

  async function restoreSelected() {
    if (busy || !selectedCount) return;
    setBusy(true);
    setError('');
    try {
      for (const project of visibleProjects)
        if (selectedKeys.includes('project:' + project.id)) await restoreProject(project);
      for (const file of visibleFiles)
        if (selectedKeys.includes(file.kind + ':' + file.id)) await updateCloudTrash(file, true);
      setSelectedKeys([]);
      onRestored();
      window.dispatchEvent(new Event('cloud-files-changed'));
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not restore selected items.');
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function deleteAll() {
    if (
      busy ||
      !window.confirm(
        'Permanently delete all projects and cloud files in Trash? This cannot be undone.',
      )
    )
      return;
    setBusy(true);
    try {
      await api('/api/cloud/trash', { method: 'DELETE' });
      await api('/api/projects/trash', { method: 'DELETE' });
      setError('');
      setSelectedKeys([]);
      window.dispatchEvent(new Event('cloud-files-changed'));
      onRestored();
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not empty Trash.');
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="cloud-files" aria-label="Trash" aria-busy={loading || busy}>
      <PageHeading
        title="Trash"
        description="Restore projects or cloud files here. Projects are removed automatically after 30 days."
      />
      <div className="cloud-location-bar">
        <nav className="cloud-breadcrumbs" aria-label="File location">
          <IconButton label="Back to All files" onClick={onBack}>
            <I.Back />
          </IconButton>
          <button className="cloud-root-crumb" onClick={onBack}>
            <I.Folder /> All files
          </button>
          <span className="cloud-path-separator" aria-hidden="true">
            /
          </span>
          <strong className="cloud-folder-current" aria-current="page">
            Trash
          </strong>
        </nav>
        <div className="cloud-path-actions">
          <input
            type="search"
            aria-label="Search Trash"
            placeholder="Search Trash…"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setSelectedKeys([]);
            }}
          />
          {!!(projects.length || files.length) && (
            <button className="danger" disabled={busy} onClick={() => void deleteAll()}>
              Empty Trash
            </button>
          )}
        </div>
      </div>
      {error && (
        <p role="alert">
          {error} <button onClick={() => void refresh()}>Try again</button>
        </p>
      )}
      {loading ? (
        <p role="status">Loading Trash…</p>
      ) : !projects.length && !files.length ? (
        <EmptyState
          icon={<I.Trash />}
          title="Trash is empty"
          description="Projects and cloud files you remove will appear here."
        />
      ) : (
        <>
          <div className="cloud-list-heading">
            <span>{keys.length} items</span>
            {!!selectedCount && (
              <div className="selection-toolbar" role="group" aria-label="Trash actions">
                <IconButton label="Clear selection" onClick={() => setSelectedKeys([])}>
                  <I.Close />
                </IconButton>
                <span aria-live="polite">{selectedCount} selected</span>
                <button disabled={busy} onClick={() => void restoreSelected()}>
                  Restore selected
                </button>
              </div>
            )}
          </div>
          <div className="list-table">
            <div className="cloud-table-scroll">
              <table className="cloud-file-table cloud-assets-table">
                <thead>
                  <tr>
                    <th scope="col">
                      <label className="cloud-select-all">
                        <input
                          type="checkbox"
                          aria-label="Select all items"
                          disabled={busy || !keys.length}
                          checked={keys.length > 0 && selectedCount === keys.length}
                          ref={(input) => {
                            if (input)
                              input.indeterminate =
                                selectedCount > 0 && selectedCount < keys.length;
                          }}
                          onChange={() =>
                            setSelectedKeys(selectedCount === keys.length ? [] : keys)
                          }
                        />
                      </label>
                    </th>
                    <th scope="col">Name</th>
                    <th scope="col">Type</th>
                    <th scope="col">Size</th>
                    <th scope="col">Deleted</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleProjects.map((project) => (
                    <tr
                      key={'project:' + project.id}
                      data-selected={selectedKeys.includes('project:' + project.id) || undefined}
                    >
                      <td>{select('project:' + project.id, project.name)}</td>
                      <td>
                        <span className="cloud-file-name">
                          <span className="cloud-file-icon">
                            <I.Project />
                          </span>
                          <span className="cloud-file-label" title={project.name}>
                            {project.name}
                          </span>
                        </span>
                      </td>
                      <td>Project</td>
                      <td>—</td>
                      <td>
                        {project.trashedAt ? (
                          <time dateTime={new Date(project.trashedAt).toISOString()}>
                            {updated(project.trashedAt)}
                          </time>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  ))}
                  {visibleFiles.map((file) => (
                    <tr
                      key={file.kind + ':' + file.id}
                      data-selected={selectedKeys.includes(file.kind + ':' + file.id) || undefined}
                    >
                      <td>{select(file.kind + ':' + file.id, file.name)}</td>
                      <td>
                        <span className="cloud-file-name">
                          <span className="cloud-file-icon">
                            {/\.(mp3|wav|m4a|aac|flac|ogg|opus)$/i.test(file.name) ? (
                              <I.Music />
                            ) : /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(file.name) ? (
                              <I.Img />
                            ) : (
                              <I.Vid />
                            )}
                          </span>
                          <span className="cloud-file-label" title={file.name}>
                            {file.name}
                          </span>
                        </span>
                      </td>
                      <td>{file.kind === 'render' ? 'Render' : 'Media'}</td>
                      <td>{fileSize(file.size)}</td>
                      <td>
                        {file.trashedAt ? (
                          <time dateTime={new Date(file.trashedAt).toISOString()}>
                            {updated(file.trashedAt)}
                          </time>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
