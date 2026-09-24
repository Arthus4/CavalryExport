import { PageHeading, EmptyState, IconButton } from '../UI';
import HomeConnection from './HomeConnection';
import { CloudBrowser, RecentCloudFiles } from './CloudFiles';
import { useState, useContext, type ReactNode } from 'react';
import { DeploymentContext } from '../DeploymentContext';
import { usesNodeStorage, type Project } from '../editor/projectStore';
import I from '../editor/Icons';
import { updated } from './fileMetadata';
import ProjectTrash from './ProjectTrash';
import DesktopDownload from '../DesktopDownload';
import Dialog from '../templates/Dialog';
import { WorkspaceTopbar } from '../editor/ProjectBar';
export default function ProjectHome({
  projects,
  busy,
  onOpen,
  onCreate,
  onBatch,
  onDelete,
  onRestored,
  workspaceBar,
}: {
  projects: Project[];
  busy: boolean;
  onOpen: (id: string) => void;
  onCreate: () => void;
  onBatch?: () => void;
  onDelete: (id: string) => void;
  onRestored: () => void;
  workspaceBar: ReactNode;
}) {
  const [query, setQuery] = useState(''),
    [sort, setSort] = useState('recent');
  const [limit, setLimit] = useState(5);
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [view, setView] = useState<'home' | 'projects' | 'files' | 'trash'>('home');
  const { companion, projectStorage, cloud } = useContext(DeploymentContext);
  const ordered = [...projects].sort((a, b) => b.updatedAt - a.updatedAt);
  const visible = ordered.filter((p) =>
    p.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
  );
  if (sort === 'name') visible.sort((a, b) => a.name.localeCompare(b.name));
  return (
    <main className="projects-home">
      {downloadOpen && (
        <Dialog title="Desktop app" onClose={() => setDownloadOpen(false)}>
          <DesktopDownload />
        </Dialog>
      )}
      <WorkspaceTopbar navigation={workspaceBar}>
        <button className="export-primary" disabled={busy || !onBatch} onClick={onBatch}>
          Export
        </button>
      </WorkspaceTopbar>
      <nav className="home-navigation" aria-label="Workspace">
        <button aria-current={view === 'home' ? 'page' : undefined} onClick={() => setView('home')}>
          Home
        </button>
        <button
          aria-current={view === 'projects' ? 'page' : undefined}
          onClick={() => setView('projects')}
        >
          Recent projects
        </button>
        <button
          aria-current={view === 'files' ? 'page' : undefined}
          onClick={() => setView('files')}
        >
          {cloud ? 'Cloud' : 'Files'}
        </button>
        <button
          aria-current={view === 'trash' ? 'page' : undefined}
          onClick={() => setView('trash')}
        >
          <I.Trash />
          Trash
        </button>
        <button disabled={busy || !onBatch} onClick={onBatch}>
          Export
        </button>
      </nav>
      <div className="ui-page home-content">
        {view === 'trash' ? (
          <ProjectTrash onRestored={onRestored} />
        ) : view === 'files' ? (
          <>
            <PageHeading
              title={cloud ? 'Cloud' : 'Files'}
              description="Your media, storage and connections."
            />
            {cloud ? <CloudBrowser embedded /> : <HomeConnection />}
          </>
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
              <section className="home-start" aria-label="Workspace shortcuts">
                <button
                  className="home-resume"
                  disabled={busy}
                  onClick={onCreate}
                  aria-label="Open Studio"
                >
                  <span className="home-resume-icon" aria-hidden="true">
                    <I.Plus />
                  </span>
                  <span className="home-resume-copy">
                    <strong>Studio</strong>
                    <small>Start a new project</small>
                  </span>
                  <span className="home-resume-action" aria-hidden="true">
                    <I.ExternalLink />
                  </span>
                </button>
                <button
                  className="home-resume"
                  disabled={busy || !onBatch}
                  onClick={onBatch}
                  aria-label="Open Export"
                >
                  <span className="home-resume-icon">
                    <I.Copy />
                  </span>
                  <span className="home-resume-copy">
                    <strong>Export</strong>
                    <small>Project videos and batch variants</small>
                  </span>
                  <span className="home-resume-action">
                    <I.ExternalLink />
                  </span>
                </button>
                {cloud || projectStorage === 'central' || companion ? (
                  <HomeConnection summary />
                ) : (
                  <aside className="home-device">
                    <I.Save />
                    <div>
                      <h2>{usesNodeStorage() ? 'Saved on your Node' : 'Saved on this device'}</h2>
                      <p>
                        {usesNodeStorage()
                          ? 'Projects and media stay on your server.'
                          : 'Your projects are stored in this browser.'}
                      </p>
                    </div>
                  </aside>
                )}
                <button className="home-resume" onClick={() => setDownloadOpen(true)}>
                  <span className="home-resume-icon" aria-hidden="true">
                    <I.Monitor />
                  </span>
                  <span className="home-resume-copy">
                    <strong>Desktop App</strong>
                    <small>Local Sync</small>
                  </span>
                  <span className="home-resume-action" aria-hidden="true">
                    <I.Download />
                  </span>
                </button>
              </section>
            )}
            <section aria-label="Projects">
              <div className="home-projects-heading">
                <h2>
                  Last projects{' '}
                  <span aria-live="polite">
                    {query.trim() ? visible.length + ' of ' + projects.length : projects.length}
                  </span>
                </h2>
                <div className="home-filters">
                  <input
                    aria-label="Search projects"
                    type="search"
                    placeholder="Search projects…"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setLimit(5);
                    }}
                  />
                  <select
                    aria-label="Sort projects"
                    value={sort}
                    onChange={(e) => {
                      setSort(e.target.value);
                      setLimit(5);
                    }}
                  >
                    <option value="recent">Recently edited</option>
                    <option value="name">Name A–Z</option>
                  </select>
                </div>
              </div>
              {visible.length > 0 ? (
                <div className="home-project-table">
                  <div className="home-project-columns" aria-hidden="true">
                    <span>Project</span>
                    <span>Format</span>
                    <span>Duration</span>
                    <span>Last edited</span>
                    <span />
                  </div>
                  <ul className="home-project-list">
                    {visible.slice(0, limit).map((p) => {
                      const blocks = [
                          ...p.motionBlocks,
                          ...p.overlayBlocks,
                          ...p.videoMediaBlocks,
                          ...p.audioBlocks,
                        ],
                        duration = Math.ceil(
                          Math.max(0, ...blocks.map((b) => b.startTime + b.duration)),
                        );
                      const format = p.outputFormat ?? p.resolution,
                        ratio =
                          format === 'portrait' ? '9:16' : format === 'square' ? '1:1' : '16:9',
                        FormatIcon =
                          format === 'portrait' ? I.Port : format === 'square' ? I.Sq : I.Land;
                      return (
                        <li key={p.id}>
                          <button
                            className="project-card"
                            disabled={busy}
                            onClick={() => onOpen(p.id)}
                            aria-label={'Open ' + p.name}
                          >
                            <span className="home-project-name">
                              <span className="home-project-icon" aria-hidden="true">
                                <FormatIcon />
                              </span>
                              <span>
                                <strong title={p.name}>{p.name}</strong>
                              </span>
                            </span>
                            <span className="home-project-format" title={format}>
                              {ratio}
                            </span>
                            <span className="home-project-duration" title="Duration">
                              {Math.floor(duration / 60)}:{String(duration % 60).padStart(2, '0')}
                            </span>
                            <time
                              dateTime={new Date(p.updatedAt).toISOString()}
                              title={new Date(p.updatedAt).toLocaleString()}
                            >
                              {updated(p.updatedAt)}
                            </time>
                            <span className="home-project-open" aria-hidden="true">
                              <I.ExternalLink />
                            </span>
                          </button>
                          <IconButton
                            className="home-project-delete"
                            label={'Delete ' + p.name}
                            disabled={busy}
                            onClick={() => onDelete(p.id)}
                          >
                            <I.Trash />
                          </IconButton>
                        </li>
                      );
                    })}
                  </ul>
                  {visible.length > 5 && (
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
                </div>
              ) : (
                <EmptyState
                  className="home-empty"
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
            {cloud && <RecentCloudFiles onOpen={() => setView('files')} />}
          </>
        )}
      </div>
    </main>
  );
}
