export const meta = {
  title: 'Home · Index',
  viewport: 'laptop',
  description: 'Liste d’abord. Reprendre est une action de barre, pas un hero.',
};
import { go } from '@marver-design/marver/runtime';
import { PageHeading } from '../../../src/UI';
import I from '../../../src/editor/Icons';
import { updated } from '../../../src/workspace/fileMetadata';
import { projects } from '../cavalry/_fixtures';
import WorkspaceChrome from '../../screens/WorkspaceChrome';

export default function Frame() {
  return (
    <WorkspaceChrome>
      <PageHeading
        title="Projects"
        description={projects.length + ' in this workspace'}
        headingProps={{ style: { textWrap: 'balance' } }}
      >
        <button
          className="export-primary"
          data-goto="studio/editor"
          onClick={() => go('studio/editor')}
        >
          Open {projects[0].name}
        </button>
      </PageHeading>
      <section aria-label="Projects">
        <div className="home-projects-heading">
          <h2>
            All projects <span>{projects.length}</span>
          </h2>
          <div className="home-filters">
            <input aria-label="Search projects" type="search" placeholder="Search projects…" />
            <button>View all</button>
          </div>
        </div>
        <div className="home-project-table">
          <div className="home-project-columns">
            <span className="home-project-actions-heading" />
            <span>Project</span>
            <span>Duration</span>
            <span>Last edited</span>
          </div>
          <ul className="home-project-list">
            {projects.map((project, index) => (
              <li key={project.id}>
                <button
                  className="project-card"
                  data-goto="studio/editor"
                  onClick={() => go('studio/editor')}
                  onDoubleClick={() => go('studio/editor')}
                  aria-label={'Open ' + project.name}
                >
                  <span className="home-project-name">
                    <span className="home-project-icon" aria-hidden="true">
                      <I.Folder />
                    </span>
                    <span>
                      <strong title={project.name}>{project.name}</strong>
                    </span>
                  </span>
                  <span className="home-project-duration">{index === 0 ? '0:24' : '0:12'}</span>
                  <time dateTime={new Date(project.updatedAt).toISOString()}>
                    {updated(project.updatedAt)}
                  </time>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </WorkspaceChrome>
  );
}
