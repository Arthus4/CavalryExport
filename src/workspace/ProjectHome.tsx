import { PageHeading, EmptyState, SelectionActions } from '../UI';
import CloudFiles, { CloudBrowser, ListExpandFooter, RecentFiles } from './CloudFiles';
import { useEffect, useState, type ReactNode } from 'react';
import type { Project } from '../editor/projectStore';
import I from '../editor/Icons';
import { updated } from './fileMetadata';
import ProjectTrash from './ProjectTrash';
import DesktopDownload from '../DesktopDownload';
import Dialog from '../templates/Dialog';
import { WorkspaceTopbar } from '../editor/ProjectBar';
import WorkspaceNavigation from './WorkspaceNavigation';
export default function ProjectHome({
  projects,
  busy,
  onOpen,
  onCreate,
  onBatch,
  onDeleteMany,
  onTrashProjects,
  onRestored,
  workspaceBar,
  view,
  onViewChange,
}: {
  projects: Project[];
  busy: boolean;
  onOpen: (id: string) => void;
  onCreate: () => void;
  onBatch?: () => void;
  onDelete: (id: string) => void;
  onDeleteMany: (ids: string[]) => void;
  onTrashProjects?: (ids: string[]) => Promise<boolean>;
  onRestored: () => void;
  workspaceBar: (tabs: ReactNode) => ReactNode;
  view: 'home' | 'projects' | 'files' | 'trash';
  onViewChange: (view: 'home' | 'projects' | 'files' | 'trash') => void;
}) {
  const [query, setQuery] = useState('');
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [projectsExpanded, setProjectsExpanded] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  useEffect(() => {
    setSelectedIds((ids) => {
      const kept = ids.filter((id) => projects.some((project) => project.id === id));
      return kept.length === ids.length ? ids : kept;
    });
  }, [projects]);
  const ordered = [...projects].sort((a, b) => b.updatedAt - a.updatedAt);
  const visible = ordered.filter(
    (p) => view !== 'home' || p.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
  );
  const displayed = view === 'projects' ? visible : visible.slice(0, projectsExpanded ? 10 : 5);
  const selected = displayed.filter((project) => selectedIds.includes(project.id));
  const selectProject = (id: string) =>
    setSelectedIds((ids) => (ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id]));
  return (
    <main className="workspace-home">
      {shortcutsOpen && (
        <Dialog title="Project shortcuts" onClose={() => setShortcutsOpen(false)}>
          <dl className="project-shortcuts">
            <dt>Open project</dt>
            <dd>Click / Enter</dd>
            <dt>Select project</dt>
            <dd>Checkbox / Space</dd>
            <dt>Move between projects</dt>
            <dd>↑ ↓ · Home · End</dd>
            <dt>Move to Trash</dt>
            <dd>Delete / Backspace</dd>
            <dt>Clear selection</dt>
            <dd>Esc</dd>
          </dl>
        </Dialog>
      )}
      {downloadOpen && (
        <Dialog title="Desktop app" onClose={() => setDownloadOpen(false)}>
          <DesktopDownload />
        </Dialog>
      )}
      <WorkspaceTopbar
        navigation={workspaceBar}
        tabs={
          <WorkspaceNavigation>
            <button
              aria-label="Home"
              title="Home"
              aria-current={view === 'home' || view === 'projects' ? 'page' : undefined}
              onClick={() => onViewChange('home')}
            >
              <I.Home />
            </button>
            <button
              aria-current={view === 'files' ? 'page' : undefined}
              onClick={() => onViewChange('files')}
            >
              Files
            </button>
            <button
              disabled={busy}
              onClick={() => (ordered[0] ? onOpen(ordered[0].id) : onCreate())}
            >
              Studio
            </button>
            <button disabled={busy || !onBatch} onClick={onBatch}>
              Export
            </button>
          </WorkspaceNavigation>
        }
      />
      {view !== 'files' && (
        <div key={view} className="ui-page workspace-content">
          {view === 'trash' ? (
            <ProjectTrash onRestored={onRestored} onBack={() => onViewChange('files')} />
          ) : (
            <>
              <PageHeading
                title={view === 'home' ? 'Start creating' : 'Your projects'}
                description={
                  projects.length
                    ? projects.length +
                      ' project' +
                      (projects.length === 1 ? '' : 's') +
                      ' in your workspace'
                    : 'Everything you create starts here.'
                }
              ></PageHeading>
              {view === 'home' && (
                <section className="workspace-shortcuts" aria-label="Workspace shortcuts">
                  <button
                    className="shortcut-card shortcut-card-primary"
                    disabled={busy}
                    onClick={onCreate}
                    aria-label="Open Studio"
                  >
                    <span className="shortcut-card-icon" aria-hidden="true">
                      <I.Plus />
                    </span>
                    <span className="shortcut-card-content">
                      <strong>Studio</strong>
                      <small>Start a new project</small>
                    </span>
                  </button>
                  <button
                    className="shortcut-card"
                    disabled={busy || !onBatch}
                    onClick={onBatch}
                    aria-label="Open Export"
                  >
                    <span className="shortcut-card-icon">
                      <I.Copy />
                    </span>
                    <span className="shortcut-card-content">
                      <strong>Export</strong>
                      <small>Render and batches</small>
                    </span>
                  </button>
                  <CloudFiles onOpen={() => onViewChange('files')} />
                  <button className="shortcut-card" onClick={() => setDownloadOpen(true)}>
                    <span className="shortcut-card-icon" aria-hidden="true">
                      <I.Monitor />
                    </span>
                    <span className="shortcut-card-content">
                      <strong>Desktop App</strong>
                      <small>Local Sync</small>
                    </span>
                    <span className="shortcut-card-action" aria-hidden="true">
                      <I.Download />
                    </span>
                  </button>
                </section>
              )}
              <section aria-label="Projects">
                <div className="workspace-section-heading">
                  <h2>{view === 'projects' ? 'All projects' : 'Last projects'}</h2>
                  <div className="project-list-actions">
                    <SelectionActions
                      count={selected.length}
                      disabled={busy}
                      inactive={!selected.length}
                      label="Project actions"
                      clearLabel="Clear selection (Esc)"
                      trashLabel={'Move ' + selected.length + ' to Trash'}
                      onClear={() => setSelectedIds([])}
                      onTrash={() => onDeleteMany(selected.map((project) => project.id))}
                    />
                    {view === 'home' && (
                      <div
                        className="project-list-filters"
                        data-hidden={!!selected.length || undefined}
                        aria-hidden={!!selected.length}
                      >
                        <input
                          aria-label="Search projects"
                          type="search"
                          placeholder="Search…"
                          value={query}
                          onChange={(e) => {
                            setQuery(e.target.value);
                            setSelectedIds([]);
                          }}
                        />
                        <button className="workspace-view-all" onClick={() => onViewChange('projects')}>
                          View all
                        </button>
                      </div>
                    )}
                  </div>
                </div>
                {visible.length > 0 ? (
                  <div
                    className="project-list-container"
                    onKeyDown={(event) => {
                      if (
                        busy ||
                        (event.target as HTMLElement).closest(
                          'input:not([type="checkbox"]), textarea, select',
                        )
                      )
                        return;
                      const key = event.key;
                      if (key === 'Escape') {
                        event.preventDefault();
                        setSelectedIds([]);
                      } else if ((key === 'Delete' || key === 'Backspace') && selected.length) {
                        event.preventDefault();
                        onDeleteMany(selected.map((project) => project.id));
                      } else if (key === '?') {
                        event.preventDefault();
                        setShortcutsOpen(true);
                      } else if (['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(key)) {
                        const buttons = [
                          ...event.currentTarget.querySelectorAll<HTMLButtonElement>(
                            '.project-row',
                          ),
                        ];
                        const index = buttons.indexOf(event.target as HTMLButtonElement);
                        if (index < 0) return;
                        event.preventDefault();
                        const next =
                          key === 'Home'
                            ? 0
                            : key === 'End'
                              ? buttons.length - 1
                              : Math.max(
                                  0,
                                  Math.min(
                                    buttons.length - 1,
                                    index + (key === 'ArrowDown' ? 1 : -1),
                                  ),
                                );
                        buttons[next]?.focus();
                      }
                    }}
                  >
                    <div
                      className="project-list-table"
                      data-selecting={selected.length > 0 || undefined}
                    >
                      <div className="project-list-header">
                        <span className="project-selection-heading">
                          <label className="project-select-all">
                            <input
                              type="checkbox"
                              aria-label="Select all visible projects"
                              disabled={busy}
                              checked={selected.length === displayed.length}
                              ref={(input) => {
                                if (input)
                                  input.indeterminate =
                                    selected.length > 0 && selected.length < displayed.length;
                              }}
                              onChange={() => {
                                setSelectedIds(
                                  selected.length === displayed.length
                                    ? []
                                    : displayed.map((project) => project.id),
                                );
                              }}
                            />
                          </label>
                        </span>
                        <span>Project</span>
                        <span>Duration</span>
                        <span>Last edited</span>
                      </div>
                      <ul className="project-list">
                        {displayed.map((p) => {
                          const blocks = [
                              ...p.motionBlocks,
                              ...p.overlayBlocks,
                              ...p.videoMediaBlocks,
                              ...p.audioBlocks,
                            ],
                            duration = Math.ceil(
                              Math.max(0, ...blocks.map((b) => b.startTime + b.duration)),
                            );
                          return (
                            <li key={p.id} data-selected={selectedIds.includes(p.id) || undefined}>
                              <button
                                className="project-row"
                                disabled={busy}
                                onClick={() => onOpen(p.id)}
                                aria-label={'Open ' + p.name}
                              >
                                <span className="project-name">
                                  <span className="project-icon" aria-hidden="true">
                                    <I.Project />
                                  </span>
                                  <span>
                                    <strong title={p.name}>{p.name}</strong>
                                  </span>
                                </span>
                                <span className="project-duration" title="Duration">
                                  {Math.floor(duration / 60)}:
                                  {String(duration % 60).padStart(2, '0')}
                                </span>
                                <time
                                  dateTime={new Date(p.updatedAt).toISOString()}
                                  title={new Date(p.updatedAt).toLocaleString()}
                                >
                                  {updated(p.updatedAt)}
                                </time>
                              </button>
                              <label className="project-select">
                                <input
                                  type="checkbox"
                                  aria-label={'Select ' + p.name}
                                  checked={selectedIds.includes(p.id)}
                                  disabled={busy}
                                  onChange={() => selectProject(p.id)}
                                />
                              </label>
                            </li>
                          );
                        })}
                      </ul>
                      {view === 'home' && visible.length > 5 && (
                        <ListExpandFooter
                          expanded={projectsExpanded}
                          onToggle={() => {
                            setSelectedIds([]);
                            setProjectsExpanded(!projectsExpanded);
                          }}
                        />
                      )}
                    </div>
                  </div>
                ) : (
                  <EmptyState
                    className="project-list-empty"
                    icon={<I.Vid />}
                    title={query.trim() ? 'No matching projects' : 'Create your first project'}
                    description={
                      query.trim()
                        ? 'Try another name or clear your search.'
                        : 'Start with a blank timeline, then add your media and motion templates.'
                    }
                  >
                    <button disabled={busy} onClick={query.trim() ? () => setQuery('') : onCreate}>
                      {query.trim() ? 'Clear search' : 'Create a project'}
                    </button>
                  </EmptyState>
                )}
              </section>
              {view === 'home' && <RecentFiles onOpen={() => onViewChange('files')} />}
            </>
          )}
        </div>
      )}
      <div className="ui-page workspace-content" hidden={view !== 'files'}>
        <PageHeading title="Files" description="Projects, folders and media in one place." />
        <CloudBrowser
          embedded
          onTrashProjects={onTrashProjects}
          onOpenTrash={() => onViewChange('trash')}
        />
      </div>
    </main>
  );
}
