import { useEffect, useState } from 'react';
import { loadProjects, restoreProject, type Project } from '../editor/projectStore';
import { PageHeading, EmptyState } from '../UI';
import I from '../editor/Icons';
import { api } from '../api';
import { updateCloudTrash, type CloudFile, type Listing } from './CloudFiles';
export default function ProjectTrash({ onRestored }: { onRestored: () => void }) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [files, setFiles] = useState<CloudFile[]>([]);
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
  async function restore(project: Project) {
    if (busy) return;
    setBusy(true);
    try {
      await restoreProject(project);
      setError('');
      onRestored();
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not restore project.');
    } finally {
      setBusy(false);
    }
  }
  async function restoreFile(file: CloudFile) {
    if (busy) return;
    setBusy(true);
    try {
      await updateCloudTrash(file, true);
      setError('');
      window.dispatchEvent(new Event('cloud-files-changed'));
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not restore file.');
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
    <section>
      <PageHeading
        title="Trash"
        description="Restore projects or cloud files here. Projects are removed automatically after 30 days."
      />
      {!loading && !!(projects.length || files.length) && (
        <div className="project-trash-toolbar">
          <button className="danger" disabled={busy} onClick={() => void deleteAll()}>
            Delete all
          </button>
        </div>
      )}
      {error && (
        <p role="alert">
          {error}
          <button onClick={() => void refresh()}>Try again</button>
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
        <div className="cloud-table-scroll">
          <table className="cloud-file-table project-trash-table">
            <thead>
              <tr>
                <th>Item</th>
                <th>Type / deletes on</th>
                <th>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {projects.map((p) => (
                <tr key={p.id}>
                  <td>
                    <span className="cloud-file-name">
                      <span className="cloud-file-icon">
                        <I.Land />
                      </span>
                      <span>{p.name}</span>
                    </span>
                  </td>
                  <td>Project · {new Date(p.trashedAt! + 30 * 86400000).toLocaleDateString()}</td>
                  <td>
                    <button disabled={busy} onClick={() => void restore(p)}>
                      Restore
                    </button>
                  </td>
                </tr>
              ))}
              {files.map((file) => (
                <tr key={file.kind + ':' + file.id}>
                  <td>
                    <span className="cloud-file-name">
                      <span className="cloud-file-icon">
                        {file.kind === 'media' ? <I.Img /> : <I.Vid />}
                      </span>
                      <span>{file.name}</span>
                    </span>
                  </td>
                  <td>Cloud {file.kind}</td>
                  <td>
                    <button disabled={busy} onClick={() => void restoreFile(file)}>
                      Restore
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
