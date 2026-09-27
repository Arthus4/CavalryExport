import { useEffect, useRef, useState, type ReactNode } from 'react';
import Dialog from '../templates/Dialog';
import { api } from '../api';
import { EmptyState, IconButton, SelectionActions } from '../UI';
import I from '../editor/Icons';
import './cloud-files.css';
import { updated, fileSize as size } from './fileMetadata';

export type CloudFile = {
  folderId?: string;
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
export type Listing = {
  folders?: { id: string; name: string }[];
  files: CloudFile[];
  projects: { id: string; name: string; folderId?: string }[];
  limits: { maxFile: number; maxBytes: number };
  usage: { mediaBytes: number; renderBytes: number };
};
let cachedListing: Listing | null = null;
let listingRequest: Promise<Listing> | null = null;
function loadCloudListing() {
  if (!listingRequest)
    listingRequest = api<Listing>('/api/cloud/files')
      .then((data) => (cachedListing = data))
      .finally(() => {
        listingRequest = null;
      });
  return listingRequest;
}
type Removal = {
  files: CloudFile[];
  folders: NonNullable<Listing['folders']>;
  projects: Listing['projects'];
};
const accept =
  '.png,.jpg,.jpeg,.webp,.gif,.bmp,.avif,.mp4,.mov,.webm,.m4v,.avi,.mp3,.wav,.m4a,.aac,.flac,.ogg,.opus';
const fileKey = (file: CloudFile) => file.kind + ':' + file.id;
const draggedFileKeys = (transfer: DataTransfer, files: CloudFile[]) => {
  try {
    const keys: unknown = JSON.parse(transfer.getData('application/x-cavalry-files'));
    return Array.isArray(keys) &&
      keys.length &&
      keys.every((key) => typeof key === 'string' && files.some((file) => fileKey(file) === key))
      ? (keys as string[])
      : [];
  } catch {
    return [];
  }
};
const draggedProjectIds = (transfer: DataTransfer, projects: Listing['projects']) => {
  try {
    const ids: unknown = JSON.parse(transfer.getData('application/x-cavalry-projects'));
    return Array.isArray(ids) &&
      ids.length &&
      ids.every((id) => typeof id === 'string' && projects.some((project) => project.id === id))
      ? (ids as string[])
      : [];
  } catch {
    return [];
  }
};
export const updateCloudTrash = (file: CloudFile, restore = false) =>
  api('/api/cloud/files/' + file.kind + '/' + file.id, {
    method: restore ? 'POST' : 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sha256: file.sha256 }),
  });

export function ListExpandFooter({
  expanded,
  onToggle,
}: {
  expanded: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="list-footer">
      <button
        aria-label={expanded ? 'Show less' : 'Show more'}
        title={expanded ? 'Show less' : 'Show more'}
        aria-expanded={expanded}
        onClick={onToggle}
      >
        <I.ExpandArrow />
      </button>
    </div>
  );
}

export default function CloudFiles({ onOpen }: { onOpen: () => void }) {
  return (
    <button className="shortcut-card" onClick={onOpen} aria-label="Open Cloud">
      <span className="shortcut-card-icon" aria-hidden="true">
        <I.Folder />
      </span>
      <span className="shortcut-card-content">
        <strong>Files</strong>
        <small>Manage your files</small>
      </span>
    </button>
  );
}

export function CloudBrowser({
  onClose = () => {},
  embedded = false,
  onTrashProjects,
  onOpenTrash,
}: {
  onClose?: () => void;
  embedded?: boolean;
  onTrashProjects?: (ids: string[]) => Promise<boolean>;
  onOpenTrash?: () => void;
}) {
  const [listing, setListing] = useState<Listing | null>(cachedListing),
    [project, setProject] = useState(''),
    [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(!cachedListing),
    [error, setError] = useState('');
  const [confirm, setConfirm] = useState<Removal | null>(null),
    [progress, setProgress] = useState<{ name: string; percent: number } | null>(null);
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [folder, setFolder] = useState('all');
  const [uploadProject, setUploadProject] = useState('');
  const [uploadDialog, setUploadDialog] = useState(false);
  const [dropRoot, setDropRoot] = useState(false);
  const [folderName, setFolderName] = useState('');
  const [folderDialog, setFolderDialog] = useState<'create' | 'rename' | null>(null);
  async function organize(value: object) {
    setBusy(true);
    setError('');
    try {
      await api('/api/cloud/organization', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(value),
      });
      setFolderDialog(null);
      setSelectedKeys([]);
      await refresh();
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not organize files.');
    } finally {
      setBusy(false);
    }
  }
  const input = useRef<HTMLInputElement>(null),
    sessions = useRef(new Map<string, string>());
  useEffect(() => {
    let active = true;
    void loadCloudListing()
      .then((data) => {
        if (active) setListing(data);
      })
      .catch((e) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);
  async function refresh() {
    setLoading(true);
    setError('');
    try {
      const data = await loadCloudListing();
      setListing(data);
      setProject((current) =>
        current && !data.projects.some((item) => item.id === current) ? '' : current,
      );
      window.dispatchEvent(new Event('cloud-files-changed'));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load files.');
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    const onFilesChanged = () => {
      void refresh();
    };
    window.addEventListener('cloud-projects-changed', onFilesChanged);
    return () => window.removeEventListener('cloud-projects-changed', onFilesChanged);
  }, []);
  async function changeTrash(selection: Removal) {
    setBusy(true);
    setError('');
    let failure = '';
    try {
      for (const file of selection.files) await updateCloudTrash(file);
      for (const folder of selection.folders)
        await api('/api/cloud/organization', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'delete', id: folder.id }),
        });
      if (
        selection.projects.length &&
        (!onTrashProjects || !(await onTrashProjects(selection.projects.map((item) => item.id))))
      )
        throw Error('Could not move every selected project to Trash.');
    } catch (e) {
      failure = e instanceof Error ? e.message : 'Could not remove the selected items.';
    } finally {
      setConfirm(null);
      setSelectedKeys([]);
      await refresh();
      if (failure) setError(failure);
      setBusy(false);
    }
  }
  async function upload(files: File[]) {
    const targetProject = project || uploadProject;
    if (!listing || !targetProject || busy || !files.length) return;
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
        const key = targetProject + ':' + file.name + ':' + sha256;
        const id = sessions.current.get(key) || crypto.randomUUID();
        sessions.current.set(key, id);
        const url = '/api/cloud/uploads/' + id;
        const status = await api<{ offset: number; complete: boolean }>(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            projectId: targetProject,
            name: file.name,
            size: file.size,
            sha256,
          }),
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
        if (folder !== 'all')
          await api('/api/cloud/organization', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'move', folderId: folder, files: ['media:' + id] }),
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
        !file.trashedAt &&
        (project
          ? file.projectId === project && !file.folderId
          : folder !== 'all'
            ? (file.folderId || '') === folder
            : !file.folderId &&
              (!file.projectId || !listing?.projects.some((item) => item.id === file.projectId))) &&
        file.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
    ) ?? [];
  visible.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const selected = visible.filter((file) => selectedKeys.includes(fileKey(file)));
  const atRoot = folder === 'all' && !project;
  const matchesQuery = (item: { name: string }) =>
    item.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
  const shownProjects = !project
    ? (listing?.projects ?? [])
        .filter((item) => (folder === 'all' ? !item.folderId : item.folderId === folder))
        .filter(matchesQuery)
    : [];
  const shownFolders = atRoot ? (listing?.folders ?? []).filter(matchesQuery) : [];
  const selectedFolders = shownFolders.filter((item) => selectedKeys.includes('folder:' + item.id));
  const selectedProjects = shownProjects.filter((item) =>
    selectedKeys.includes('project:' + item.id),
  );
  const selectedCount = selected.length + selectedFolders.length + selectedProjects.length;
  const itemCount = shownProjects.length + shownFolders.length + visible.length;
  const projectFolderId = project
    ? listing?.projects.find((item) => item.id === project)?.folderId
    : undefined;
  const parentFolder = listing?.folders?.find((item) => item.id === projectFolderId);
  const locationName = project
    ? listing?.projects.find((item) => item.id === project)?.name
    : folder === ''
      ? 'Unfiled'
      : listing?.folders?.find((item) => item.id === folder)?.name;
  const goAll = () => {
    setFolder('all');
    setProject('');
    setQuery('');
    setSelectedKeys([]);
    setDropRoot(false);
  };
  const goBack = () => {
    setFolder(parentFolder?.id || 'all');
    setProject('');
    setQuery('');
    setSelectedKeys([]);
    setDropRoot(false);
  };
  const content = (
    <section
      className="cloud-files"
      aria-label="Cloud files"
      aria-busy={loading || busy}
      onDragEnd={() => setDropRoot(false)}
    >
      {folderDialog && (
        <Dialog
          title={folderDialog === 'create' ? 'New folder' : 'Rename folder'}
          onClose={() => setFolderDialog(null)}
          busy={busy}
        >
          <form
            className="cloud-folder-form"
            onSubmit={(event) => {
              event.preventDefault();
              void organize({ action: folderDialog, id: folder, name: folderName });
            }}
          >
            <label className="cloud-upload-project">
              Folder name{' '}
              <input
                autoFocus
                required
                maxLength={80}
                value={folderName}
                onChange={(event) => setFolderName(event.target.value)}
              />
            </label>
            <div className="cloud-upload-actions">
              <button type="button" disabled={busy} onClick={() => setFolderDialog(null)}>
                Cancel
              </button>
              <button className="primary" type="submit" disabled={busy || !folderName.trim()}>
                {folderDialog === 'create' ? 'Create folder' : 'Save'}
              </button>
            </div>
            {error && <p role="alert">{error}</p>}
          </form>
        </Dialog>
      )}
      {uploadDialog && (
        <Dialog title="Add files" onClose={() => setUploadDialog(false)} busy={busy}>
          <label className="cloud-upload-project">
            Project
            <select
              autoFocus
              aria-label="Project for new files"
              value={uploadProject}
              onChange={(event) => setUploadProject(event.target.value)}
            >
              <option value="">Choose a project…</option>
              {listing?.projects.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <div className="cloud-upload-actions">
            <button
              className="primary"
              disabled={!uploadProject}
              onClick={() => {
                setUploadDialog(false);
                input.current?.click();
              }}
            >
              Choose files
            </button>
          </div>
        </Dialog>
      )}
      <div className="cloud-location-bar">
        <nav className="cloud-breadcrumbs" aria-label="File location">
          {!atRoot && (
            <IconButton
              label={parentFolder ? 'Back to ' + parentFolder.name : 'Back to All files'}
              onClick={goBack}
            >
              <I.Back />
            </IconButton>
          )}
          <button
            className="cloud-root-crumb"
            aria-current={atRoot ? 'page' : undefined}
            data-drop-target={dropRoot || undefined}
            title={
              folder !== 'all'
                ? 'Drop files or projects here to move them out of this folder'
                : 'All files'
            }
            onClick={goAll}
            onDragOver={(event) => {
              if (
                folder === 'all' ||
                busy ||
                !['application/x-cavalry-files', 'application/x-cavalry-projects'].some((type) =>
                  event.dataTransfer.types.includes(type),
                )
              )
                return;
              event.preventDefault();
              event.dataTransfer.dropEffect = 'move';
              setDropRoot(true);
            }}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node)) setDropRoot(false);
            }}
            onDrop={(event) => {
              event.preventDefault();
              setDropRoot(false);
              if (busy || folder === 'all') return;
              if (event.dataTransfer.types.includes('application/x-cavalry-projects')) {
                const ids = draggedProjectIds(event.dataTransfer, listing?.projects || []);
                if (ids.length)
                  void organize({ action: 'move-projects', folderId: '', projects: ids });
              } else {
                const keys = draggedFileKeys(event.dataTransfer, visible);
                if (keys.length) void organize({ action: 'move', folderId: '', files: keys });
              }
            }}
          >
            <I.Folder /> All files
          </button>
          {parentFolder && (
            <>
              <span className="cloud-path-separator" aria-hidden="true">
                /
              </span>
              <button className="cloud-root-crumb" onClick={goBack}>
                {parentFolder.name}
              </button>
            </>
          )}
          {!atRoot && (
            <>
              <span className="cloud-path-separator" aria-hidden="true">
                /
              </span>
              <strong className="cloud-folder-current" aria-current="page" title={locationName}>
                {locationName}
              </strong>
            </>
          )}
        </nav>
        <div className="cloud-path-actions">
          <input
            type="search"
            aria-label="Search cloud files"
            placeholder={atRoot ? 'Search all files…' : 'Search this folder…'}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setSelectedKeys([]);
            }}
          />
          {atRoot && (
            <button
              disabled={busy}
              onClick={() => {
                setFolderName('');
                setFolderDialog('create');
              }}
            >
              <I.Folder /> New folder
            </button>
          )}
          {onOpenTrash && (
            <button onClick={onOpenTrash}>
              <I.Trash /> Trash
            </button>
          )}
          {folder && folder !== 'all' && (
            <button
              disabled={busy}
              onClick={() => {
                setFolderName(listing?.folders?.find((item) => item.id === folder)?.name || '');
                setFolderDialog('rename');
              }}
            >
              <I.Edit /> Rename
            </button>
          )}
          <button
            className="primary"
            disabled={busy || !listing || (!project && !listing.projects.length)}
            onClick={() => (project ? input.current?.click() : setUploadDialog(true))}
          >
            <I.Plus /> Add files
          </button>
        </div>
      </div>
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
      {listing && !listing.projects.length && (
        <p className="cloud-upload-hint">Create a project in Studio to add your first files.</p>
      )}
      {progress && (
        <div role="status">
          <p>{progress.name}</p>
          <progress aria-label="Upload progress" max={100} value={progress.percent} />
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {confirm && (
        <Dialog title="Remove selected items?" onClose={() => setConfirm(null)} busy={busy}>
          <div className="cloud-confirm">
            <p>
              Remove {confirm.files.length + confirm.folders.length + confirm.projects.length}{' '}
              selected item(s)?
            </p>
            {(confirm.files.length > 0 || confirm.projects.length > 0) && (
              <p>Files and projects go to Trash and can be restored.</p>
            )}
            {confirm.folders.length > 0 && (
              <p>
                Folders are deleted. Their files return to their projects, and their projects return
                to All files, unless also selected.
              </p>
            )}
            <div className="cloud-toolbar">
              <button disabled={busy} onClick={() => setConfirm(null)}>
                Cancel
              </button>
              <button disabled={busy} onClick={() => void changeTrash(confirm)}>
                Remove
              </button>
            </div>
          </div>
        </Dialog>
      )}
      {loading && !listing ? (
        <p role="status">Loading files…</p>
      ) : listing ? (
        <>
          {selectedCount > 0 && (
            <div className="cloud-list-heading">
              <SelectionActions
                count={selectedCount}
                disabled={busy}
                onClear={() => setSelectedKeys([])}
                onTrash={() =>
                  setConfirm({
                    files: selected,
                    folders: selectedFolders,
                    projects: selectedProjects,
                  })
                }
                label="File actions"
                trashLabel={'Remove ' + selectedCount + ' selected items'}
              >
                {selected.length > 0 && !selectedFolders.length && !selectedProjects.length && (
                  <select
                    aria-label="Move selected files to folder"
                    value=""
                    disabled={busy}
                    onChange={(event) => {
                      if (event.target.value)
                        void organize({
                          action: 'move',
                          folderId: event.target.value === 'unfiled' ? '' : event.target.value,
                          files: selected.map(fileKey),
                        });
                    }}
                  >
                    <option value="">Move to…</option>
                    <option value="unfiled">Project / All files</option>
                    {listing?.folders?.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                )}
                {selectedProjects.length > 0 && !selected.length && !selectedFolders.length && (
                  <select
                    aria-label="Move selected projects to folder"
                    value=""
                    disabled={busy}
                    onChange={(event) => {
                      if (event.target.value)
                        void organize({
                          action: 'move-projects',
                          folderId: event.target.value === 'unfiled' ? '' : event.target.value,
                          projects: selectedProjects.map((item) => item.id),
                        });
                    }}
                  >
                    <option value="">Move to…</option>
                    <option value="unfiled">All files</option>
                    {listing?.folders?.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                )}
              </SelectionActions>
            </div>
          )}
          {!itemCount ? (
            <EmptyState
              className="cloud-empty"
              icon={query.trim() ? <I.Search /> : <I.Folder />}
              title={
                query.trim()
                  ? 'No results'
                  : atRoot
                    ? 'Your files start here'
                    : 'This folder is empty'
              }
              description={
                query.trim()
                  ? 'Try another name or clear your search.'
                  : atRoot
                    ? 'Create a folder to organize your files, or add media to a project.'
                    : 'Add files here, or move them from All files.'
              }
            >
              {query.trim() ? (
                <button onClick={() => setQuery('')}>Clear search</button>
              ) : !atRoot ? (
                <button onClick={goAll}>Back to All files</button>
              ) : null}
            </EmptyState>
          ) : (
            <CloudFileTable
              projectFolders={shownProjects}
              onOpenProject={(id) => {
                setProject(id);
                setFolder('all');
                setQuery('');
                setSelectedKeys([]);
              }}
              folders={shownFolders}
              onOpenFolder={(id) => {
                setFolder(id);
                setProject('');
                setQuery('');
                setSelectedKeys([]);
              }}
              onMoveFiles={(folderId, files) => void organize({ action: 'move', folderId, files })}
              onMoveProjects={(folderId, projects) =>
                void organize({ action: 'move-projects', folderId, projects })
              }
              files={visible}
              projects={listing?.projects || []}
              selectedKeys={selectedKeys}
              onSelect={setSelectedKeys}
              disabled={busy}
            />
          )}
        </>
      ) : null}
      {listing && (
        <footer className="cloud-usage" aria-label="Storage usage">
          <span>
            Media {size(listing.usage.mediaBytes)} / {size(listing.limits.maxBytes)}
          </span>
          <span>Renders {size(listing.usage.renderBytes)}</span>
        </footer>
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
  projectFolders = [],
  onOpenProject,
  onOpenFile,
  folders = [],
  onOpenFolder,
  onMoveFiles,
  onMoveProjects,
  footer,
  files,
  projects,
  selectedKeys,
  onSelect,
  disabled,
}: {
  projectFolders?: Listing['projects'];
  onOpenProject?: (id: string) => void;
  onOpenFile?: (file: CloudFile) => void;
  folders?: { id: string; name: string }[];
  onOpenFolder?: (id: string) => void;
  onMoveFiles?: (folderId: string, files: string[]) => void;
  onMoveProjects?: (folderId: string, projects: string[]) => void;
  footer?: ReactNode;
  files: CloudFile[];
  projects: Listing['projects'];
  selectedKeys: string[];
  onSelect: (keys: string[]) => void;
  disabled: boolean;
}) {
  const [dropFolder, setDropFolder] = useState<string | null>(null);
  const keys = [
    ...projectFolders.map((item) => 'project:' + item.id),
    ...folders.map((item) => 'folder:' + item.id),
    ...files.map(fileKey),
  ];
  const count = keys.filter((key) => selectedKeys.includes(key)).length;
  const select = (key: string, name: string) => (
    <div className="cloud-file-actions">
      <label className="cloud-file-select">
        <input
          type="checkbox"
          aria-label={'Select ' + name}
          disabled={disabled}
          checked={selectedKeys.includes(key)}
          onChange={() =>
            onSelect(
              selectedKeys.includes(key)
                ? selectedKeys.filter((item) => item !== key)
                : [...selectedKeys, key],
            )
          }
        />
      </label>
    </div>
  );
  return (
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
                    disabled={disabled || !keys.length}
                    checked={keys.length > 0 && count === keys.length}
                    ref={(input) => {
                      if (input) input.indeterminate = count > 0 && count < keys.length;
                    }}
                    onChange={() => {
                      onSelect(count === keys.length ? [] : keys);
                    }}
                  />
                </label>
              </th>
              <th scope="col">Name</th>
              <th scope="col">Project</th>
              <th scope="col">Size</th>
              <th scope="col">Added</th>
            </tr>
          </thead>
          <tbody>
            {projectFolders.map((item) => (
              <tr
                key={'project:' + item.id}
                className="cloud-folder-row"
                data-selected={selectedKeys.includes('project:' + item.id) || undefined}
                draggable={!!onMoveProjects && !disabled}
                onDragStart={(event) => {
                  const key = 'project:' + item.id;
                  event.dataTransfer.effectAllowed = 'move';
                  event.dataTransfer.setData(
                    'application/x-cavalry-projects',
                    JSON.stringify(
                      selectedKeys.includes(key)
                        ? projectFolders
                            .filter((project) => selectedKeys.includes('project:' + project.id))
                            .map((project) => project.id)
                        : [item.id],
                    ),
                  );
                }}
                onDragEnd={() => setDropFolder(null)}
              >
                <td>{select('project:' + item.id, item.name)}</td>
                <td>
                  <div className="cloud-file-name">
                    <button
                      className="cloud-folder-open cloud-file-name"
                      disabled={disabled}
                      onClick={() => onOpenProject?.(item.id)}
                      aria-label={'Open project ' + item.name}
                    >
                      <span className="cloud-file-icon">
                        <I.Project />
                      </span>
                      <span className="cloud-file-label">{item.name}</span>
                    </button>
                  </div>
                </td>
                <td>Project</td>
                <td>—</td>
                <td>—</td>
              </tr>
            ))}
            {folders.map((folder) => (
              <tr
                key={'folder:' + folder.id}
                className="cloud-folder-row"
                data-selected={selectedKeys.includes('folder:' + folder.id) || undefined}
                data-drop-target={dropFolder === folder.id || undefined}
                onDragOver={(event) => {
                  if (
                    disabled ||
                    !['application/x-cavalry-files', 'application/x-cavalry-projects'].some(
                      (type) => event.dataTransfer.types.includes(type),
                    )
                  )
                    return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = 'move';
                  setDropFolder(folder.id);
                }}
                onDragLeave={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget as Node))
                    setDropFolder(null);
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  setDropFolder(null);
                  if (disabled) return;
                  if (event.dataTransfer.types.includes('application/x-cavalry-projects')) {
                    const ids = draggedProjectIds(event.dataTransfer, projectFolders);
                    if (ids.length) onMoveProjects?.(folder.id, ids);
                  } else {
                    const keys = draggedFileKeys(event.dataTransfer, files);
                    if (keys.length) onMoveFiles?.(folder.id, keys);
                  }
                }}
              >
                <td>{select('folder:' + folder.id, folder.name)}</td>
                <td>
                  <div className="cloud-file-name">
                    <button
                      className="cloud-folder-open cloud-file-name"
                      disabled={disabled}
                      onClick={() => onOpenFolder?.(folder.id)}
                      aria-label={'Open folder ' + folder.name}
                    >
                      <span className="cloud-file-icon">
                        <I.Folder />
                      </span>
                      <span className="cloud-file-label">{folder.name}</span>
                    </button>
                  </div>
                </td>
                <td>Folder</td>
                <td>—</td>
                <td>—</td>
              </tr>
            ))}
            {files.map((file) => (
              <tr
                onClick={(event) => {
                  if (
                    !disabled &&
                    onOpenFile &&
                    !(event.target as HTMLElement).closest('label, a, button')
                  )
                    onOpenFile(file);
                }}
                draggable={!!onMoveFiles && !disabled}
                onDragStart={(event) => {
                  const key = fileKey(file);
                  event.dataTransfer.effectAllowed = 'move';
                  event.dataTransfer.setData(
                    'application/x-cavalry-files',
                    JSON.stringify(
                      selectedKeys.includes(key)
                        ? files.filter((item) => selectedKeys.includes(fileKey(item))).map(fileKey)
                        : [key],
                    ),
                  );
                }}
                onDragEnd={() => setDropFolder(null)}
                key={fileKey(file)}
                data-selected={selectedKeys.includes(fileKey(file)) || undefined}
              >
                <td>{select(fileKey(file), file.name)}</td>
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
                    {onOpenFile ? (
                      <a
                        className="cloud-file-label"
                        href={file.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={file.name}
                      >
                        {file.name}
                      </a>
                    ) : (
                      <span className="cloud-file-label" title={file.name}>
                        {file.name}
                      </span>
                    )}
                    <a
                      href={file.url}
                      download={file.name}
                      className="cloud-download"
                      title={'Download ' + file.name}
                      aria-label={'Download ' + file.name}
                    >
                      <I.Download />
                    </a>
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
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {footer}
    </div>
  );
}

export function RecentFiles({ onOpen }: { onOpen: () => void }) {
  const [listing, setListing] = useState<Listing | null>(cachedListing);
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const deleting = useRef(false);
  async function remove(files: CloudFile[]) {
    if (
      deleting.current ||
      !window.confirm(
        'Move ' +
          (files.length === 1 ? '“' + files[0].name + '”' : files.length + ' files') +
          ' to Trash? You can restore them from Trash.',
      )
    )
      return;
    deleting.current = true;
    setBusy(true);
    setError('');
    try {
      for (const file of files) await updateCloudTrash(file);
      const keys = files.map(fileKey);
      if (cachedListing)
        cachedListing = {
          ...cachedListing,
          files: cachedListing.files.filter((item) => !keys.includes(fileKey(item))),
        };
      setListing(
        (current) =>
          current && {
            ...current,
            files: current.files.filter((item) => !keys.includes(fileKey(item))),
          },
      );
      setSelectedKeys([]);
      window.dispatchEvent(new Event('cloud-files-changed'));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not move the file to Trash.');
    } finally {
      deleting.current = false;
      setBusy(false);
    }
  }
  useEffect(() => {
    let active = true;
    let loading = false;
    const refresh = async () => {
      if (loading) return;
      loading = true;
      try {
        const data = await loadCloudListing();
        if (active) {
          setListing(data);
          setError('');
        }
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : 'Could not load recent files.');
      } finally {
        loading = false;
      }
    };
    void refresh();
    window.addEventListener('focus', refresh);
    window.addEventListener('cloud-files-changed', refresh);
    return () => {
      active = false;
      window.removeEventListener('focus', refresh);
      window.removeEventListener('cloud-files-changed', refresh);
    };
  }, []);
  const files = (listing?.files ?? [])
    .filter((file) => !file.trashedAt)
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const shown = expanded ? files : files.slice(0, 5);
  const selected = shown.filter((file) => selectedKeys.includes(fileKey(file)));
  return (
    <section className="recent-files" aria-label="Recent files">
      <div className="workspace-section-heading">
        <h2>Recent files {listing && <span>{files.length}</span>}</h2>
        {selected.length > 0 ? (
          <SelectionActions
            count={selected.length}
            disabled={busy}
            onClear={() => setSelectedKeys([])}
            onTrash={() => void remove(selected)}
            label="Recent cloud file actions"
          />
        ) : (
          <button className="workspace-view-all" onClick={onOpen}>
            View all
          </button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {!listing ? (
        <p role="status">Loading files…</p>
      ) : !files.length ? (
        <p>No cloud files yet.</p>
      ) : (
        <CloudFileTable
          footer={
            files.length > 5 && (
              <ListExpandFooter
                expanded={expanded}
                onToggle={() => {
                  setSelectedKeys([]);
                  setExpanded(!expanded);
                }}
              />
            )
          }
          files={shown}
          onOpenFile={(file) => window.open(file.url, '_blank', 'noopener,noreferrer')}
          projects={listing.projects}
          selectedKeys={selectedKeys}
          onSelect={setSelectedKeys}
          disabled={busy}
        />
      )}
    </section>
  );
}
