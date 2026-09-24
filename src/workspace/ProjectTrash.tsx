import { useEffect, useState } from 'react';
import { loadProjects, restoreProject, type Project } from '../editor/projectStore';
import { PageHeading, EmptyState } from '../UI';
import I from '../editor/Icons';
export default function ProjectTrash({ onRestored }: { onRestored: () => void }) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function refresh() {
    try {
      setProjects(await loadProjects(true));
      setError('');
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
      onRestored();
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not restore project.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section>
      <PageHeading
        title="Trash"
        description="Projects stay here for 30 days before permanent deletion. Original media files are kept."
      />
      {error && (
        <p role="alert">
          {error}
          <button onClick={() => void refresh()}>Try again</button>
        </p>
      )}
      {loading ? (
        <p role="status">Loading Trash…</p>
      ) : !projects.length ? (
        <EmptyState
          icon={<I.Trash />}
          title="Trash is empty"
          description="Projects you remove will appear here."
        />
      ) : (
        <div className="cloud-table-scroll">
          <table className="cloud-file-table project-trash-table">
            <thead>
              <tr>
                <th>Project</th>
                <th>Deletes on</th>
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
                  <td>{new Date(p.trashedAt! + 30 * 86400000).toLocaleDateString()}</td>
                  <td>
                    <button disabled={busy} onClick={() => void restore(p)}>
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
