import { useEffect, useRef, useState, type ReactNode } from 'react';
import Dialog from '../templates/Dialog';
import { api } from '../templates/Catalog';
import { IconButton } from '../UI';
import I from '../editor/Icons';
import './cloud-files.css';
import { updated, fileSize as size } from './fileMetadata';

type CloudFile = {
  id: string;
  projectId?: string;
  name: string;
  kind: 'media' | 'render';
  size: number;
  sha256: string;
  url: string;
  trashedAt: number | null;
  createdAt?: number | null;
};
type Listing = {
  files: CloudFile[];
  projects: { id: string; name: string }[];
  limits: { maxFile: number; maxBytes: number };
  usage: { mediaBytes: number; renderBytes: number };
};
const accept =
  '.png,.jpg,.jpeg,.webp,.gif,.bmp,.avif,.mp4,.mov,.webm,.m4v,.avi,.mp3,.wav,.m4a,.aac,.flac,.ogg,.opus';

export default function CloudFiles() {
  const [opened, setOpened] = useState(false);
  return (
    <>
      <button className="home-resume" onClick={() => setOpened(true)} aria-label="Open Cloud">
        <span className="home-resume-icon" aria-hidden="true">
          <I.Folder />
        </span>
        <span className="home-resume-copy">
          <strong>Cloud</strong>
          <small>Manage your files</small>
        </span>
        <span className="home-resume-action" aria-hidden="true">
          <I.ExternalLink />
        </span>
      </button>
      {opened && <CloudBrowser onClose={() => setOpened(false)} />}
    </>
  );
}

export function CloudBrowser({
  onClose = () => {},
  embedded = false,
}: {
  onClose?: () => void;
  embedded?: boolean;
}) {
  const [listing, setListing] = useState<Listing | null>(null),
    [project, setProject] = useState(''),
    [query, setQuery] = useState('');
  const [trash, setTrash] = useState(false),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true),
    [error, setError] = useState('');
  const [sort, setSort] = useState('recent');
  const [confirm, setConfirm] = useState<CloudFile | null>(null),
    [progress, setProgress] = useState<{ name: string; percent: number } | null>(null);
  const input = useRef<HTMLInputElement>(null),
    sessions = useRef(new Map<string, string>());
  useEffect(() => {
    const controller = new AbortController();
    void api<Listing>('/api/cloud/files', { signal: controller.signal })
      .then((data) => {
        setListing(data);
        if (data.projects.length === 1) setProject(data.projects[0].id);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);
  async function refresh() {
    setLoading(true);
    setError('');
    try {
      setListing(await api<Listing>('/api/cloud/files'));
      window.dispatchEvent(new Event('cloud-files-changed'));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load files.');
    } finally {
      setLoading(false);
    }
  }
  async function changeTrash(file: CloudFile, restore: boolean) {
    setBusy(true);
    setError('');
    try {
      await api('/api/cloud/files/' + file.kind + '/' + file.id, {
        method: restore ? 'POST' : 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sha256: file.sha256 }),
      });
      setConfirm(null);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update file.');
    } finally {
      setBusy(false);
    }
  }
  async function upload(files: File[]) {
    if (!listing || !project || busy || !files.length) return;
    setBusy(true);
    setError('');
    try {
      for (const file of files) {
        if (!file.size || file.size > listing.limits.maxFile)
          throw Error(file.name + ': maximum file size is ' + size(listing.limits.maxFile) + '.');
        if (!accept.split(',').some((extension) => file.name.toLowerCase().endsWith(extension)))
          throw Error(file.name + ': select an image, video or audio file.');
        setProgress({ name: 'Preparing ' + file.name, percent: 0 });
        // ponytail: Web Crypto hashes one bounded file (250 MB) at a time; use a streaming worker if larger imports are supported.
        const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
        const sha256 = Array.from(new Uint8Array(hash), (byte) =>
          byte.toString(16).padStart(2, '0'),
        ).join('');
        const key = project + ':' + file.name + ':' + sha256;
        const id = sessions.current.get(key) || crypto.randomUUID();
        sessions.current.set(key, id);
        const url = '/api/cloud/uploads/' + id;
        const status = await api<{ offset: number; complete: boolean }>(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ projectId: project, name: file.name, size: file.size, sha256 }),
        });
        let offset = status.offset;
        if (!Number.isSafeInteger(offset) || offset < 0 || offset > file.size)
          throw Error('Invalid upload offset.');
        while (!status.complete && offset < file.size) {
          const end = Math.min(offset + 4 * 1024 * 1024, file.size);
          const result = await api<{ offset: number }>(url, {
            method: 'PATCH',
            headers: {
              'Content-Type': 'application/octet-stream',
              'Upload-Offset': String(offset),
            },
            body: file.slice(offset, end),
          });
          if (result.offset !== end)
            throw Error('Upload interrupted. Select the file again to resume.');
          offset = end;
          setProgress({ name: file.name, percent: (100 * offset) / file.size });
        }
        if (!status.complete)
          await api(url, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: '{}',
          });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload failed. Select the file again to resume.');
    } finally {
      await refresh();
      setProgress(null);
      setBusy(false);
    }
  }
  const visible =
    listing?.files.filter(
      (file) =>
        !!file.trashedAt === trash &&
        (!project || file.projectId === project) &&
        file.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
    ) ?? [];
  visible.sort((a, b) =>
    sort === 'name'
      ? a.name.localeCompare(b.name)
      : sort === 'size'
        ? b.size - a.size
        : (b.createdAt || 0) - (a.createdAt || 0),
  );
  const content = (
    <section className="cloud-files" aria-label="Cloud files">
      {listing && (
        <p className="cloud-usage">
          Media {size(listing.usage.mediaBytes)} / {size(listing.limits.maxBytes)} · Renders{' '}
          {size(listing.usage.renderBytes)}
        </p>
      )}
      <div className="cloud-toolbar">
        <input
          type="search"
          aria-label="Search cloud files"
          placeholder="Search files…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <IconButton label="Refresh files" disabled={busy || loading} onClick={() => void refresh()}>
          <I.Loop />
        </IconButton>
        <select
          aria-label="Sort cloud files"
          value={sort}
          onChange={(event) => setSort(event.target.value)}
        >
          <option value="recent">Recently added</option>
          <option value="name">Name A–Z</option>
          <option value="size">Largest first</option>
        </select>
      </div>
      <div className="cloud-toolbar">
        <select
          aria-label="Project folder"
          value={project}
          disabled={busy}
          onChange={(event) => setProject(event.target.value)}
        >
          <option value="">All projects</option>
          {listing?.projects.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
        <button
          aria-pressed={trash}
          disabled={busy}
          onClick={() => {
            setTrash((value) => !value);
            setConfirm(null);
          }}
        >
          <I.Trash />
          {trash ? 'Back to files' : 'Trash'}
        </button>
        {!trash && (
          <button
            className="primary"
            disabled={busy || !project || !listing}
            onClick={() => input.current?.click()}
          >
            <I.Plus />
            Add files
          </button>
        )}
        <input
          ref={input}
          hidden
          type="file"
          multiple
          accept={accept}
          onChange={(event) => {
            const files = Array.from(event.target.files || []);
            event.target.value = '';
            void upload(files);
          }}
        />
      </div>
      {!trash && !project && (
        <p>
          {listing?.projects.length
            ? 'Choose a project folder to add images, videos or audio.'
            : 'Create a project in Studio to add your first files.'}
        </p>
      )}
      {trash && (
        <p>Files in Trash still use storage. Existing montages and offline copies are preserved.</p>
      )}
      {progress && (
        <div role="status">
          <p>{progress.name}</p>
          <progress aria-label="Upload progress" max={100} value={progress.percent} />
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {confirm && (
        <div className="cloud-confirm">
          <p>
            Move <strong>{confirm.name}</strong> to Trash? You can restore it later.
          </p>
          <div className="cloud-toolbar">
            <button disabled={busy} onClick={() => setConfirm(null)}>
              Cancel
            </button>
            <button disabled={busy} onClick={() => void changeTrash(confirm, false)}>
              Move to Trash
            </button>
          </div>
        </div>
      )}
      {loading ? (
        <p role="status">Loading files…</p>
      ) : (
        <>
          <p aria-live="polite">
            {visible.length} file{visible.length === 1 ? '' : 's'}
          </p>
          {!visible.length && (
            <p>{trash ? 'Trash is empty.' : query ? 'No matching files.' : 'No files here yet.'}</p>
          )}
          <CloudFileTable
            files={visible}
            projects={listing?.projects || []}
            actions={(file) =>
              trash ? (
                <button disabled={busy} onClick={() => void changeTrash(file, true)}>
                  Restore
                </button>
              ) : (
                <>
                  <a
                    href={file.url}
                    download={file.name}
                    className="cloud-download"
                    title={'Download ' + file.name}
                    aria-label={'Download ' + file.name}
                  >
                    <I.Download />
                  </a>
                  <IconButton
                    label={'Move ' + file.name + ' to Trash'}
                    disabled={busy}
                    onClick={() => setConfirm(file)}
                  >
                    <I.Trash />
                  </IconButton>
                </>
              )
            }
          />
        </>
      )}
    </section>
  );
  return embedded ? (
    content
  ) : (
    <Dialog title="Cloud" onClose={onClose} busy={busy}>
      {content}
    </Dialog>
  );
}

function CloudFileTable({
  files,
  projects,
  actions,
}: {
  files: CloudFile[];
  projects: Listing['projects'];
  actions: (file: CloudFile) => ReactNode;
}) {
  return (
    <div className="cloud-table-scroll">
      <table className="cloud-file-table">
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col">Project</th>
            <th scope="col">Size</th>
            <th scope="col">Added</th>
            <th scope="col">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {files.map((file) => (
            <tr key={file.kind + ':' + file.id}>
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
                  <span title={file.name}>{file.name}</span>
                </span>
              </td>
              <td>
                <span className="cloud-file-project">
                  {projects.find((p) => p.id === file.projectId)?.name ||
                    (file.kind === 'render' ? 'Renders' : '—')}
                </span>
              </td>
              <td>{size(file.size)}</td>
              <td>
                {file.createdAt ? (
                  <time
                    dateTime={new Date(file.createdAt).toISOString()}
                    title={new Date(file.createdAt).toLocaleString()}
                  >
                    {updated(file.createdAt)}
                  </time>
                ) : (
                  '—'
                )}
              </td>
              <td>
                <div className="cloud-file-actions">{actions(file)}</div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function RecentCloudFiles({ onOpen }: { onOpen: () => void }) {
  const [listing, setListing] = useState<Listing | null>(null);
  const [error, setError] = useState('');
  const [limit, setLimit] = useState(5);
  const [busy, setBusy] = useState(false);
  const deleting = useRef(false);
  async function remove(file: CloudFile) {
    if (
      deleting.current ||
      !window.confirm('Move “' + file.name + '” to Trash? You can restore it from Cloud.')
    )
      return;
    deleting.current = true;
    setBusy(true);
    setError('');
    try {
      await api('/api/cloud/files/' + file.kind + '/' + file.id, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sha256: file.sha256 }),
      });
      setListing(
        (current) =>
          current && {
            ...current,
            files: current.files.filter((item) => item.kind !== file.kind || item.id !== file.id),
          },
      );
      window.dispatchEvent(new Event('cloud-files-changed'));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not move the file to Trash.');
    } finally {
      deleting.current = false;
      setBusy(false);
    }
  }
  useEffect(() => {
    const controller = new AbortController();
    let loading = false;
    const refresh = async () => {
      if (loading) return;
      loading = true;
      try {
        const data = await api<Listing>('/api/cloud/files', { signal: controller.signal });
        setListing(data);
        setError('');
      } catch (e) {
        if (!controller.signal.aborted)
          setError(e instanceof Error ? e.message : 'Could not load recent files.');
      } finally {
        loading = false;
      }
    };
    void refresh();
    window.addEventListener('focus', refresh);
    window.addEventListener('cloud-files-changed', refresh);
    return () => {
      controller.abort();
      window.removeEventListener('focus', refresh);
      window.removeEventListener('cloud-files-changed', refresh);
    };
  }, []);
  const files = (listing?.files ?? [])
    .filter((file) => !file.trashedAt)
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  return (
    <section className="home-recent-cloud" aria-label="Recent cloud files">
      <div className="home-projects-heading">
        <h2>Recent cloud files {listing && <span>{files.length}</span>}</h2>
        <button onClick={onOpen}>View all files</button>
      </div>
      {error && <p role="alert">{error}</p>}
      {!listing ? (
        <p role="status">Loading files…</p>
      ) : !files.length ? (
        <p>No cloud files yet.</p>
      ) : (
        <CloudFileTable
          files={files.slice(0, limit)}
          projects={listing.projects}
          actions={(file) => (
            <>
              <a
                href={file.url}
                download={file.name}
                className="cloud-download"
                title={'Download ' + file.name}
                aria-label={'Download ' + file.name}
              >
                <I.Download />
              </a>
              <IconButton
                label={'Move ' + file.name + ' to Trash'}
                disabled={busy}
                onClick={() => void remove(file)}
              >
                <I.Trash />
              </IconButton>
            </>
          )}
        />
      )}
      {files.length > 5 && (
        <div className="file-list-footer">
          <button
            aria-label={limit === 5 ? 'Show more' : 'Show less'}
            title={limit === 5 ? 'Show more' : 'Show less'}
            aria-expanded={limit === 10}
            onClick={() => setLimit(limit === 5 ? 10 : 5)}
          >
            <I.ChevronUp />
          </button>
        </div>
      )}
    </section>
  );
}
