import type { ReactNode } from 'react';
import { go } from '@marver-design/marver/runtime';
import I from '../../src/editor/Icons';
import { WorkspaceTopbar } from '../../src/editor/ProjectBar';
import WorkspaceNavigation from '../../src/workspace/WorkspaceNavigation';
import Preview from './Preview';

export default function WorkspaceChrome({ children }: { children: ReactNode }) {
  return (
    <Preview>
      <main className="projects-home">
        <WorkspaceTopbar
          tabs={
            <WorkspaceNavigation>
              <button aria-label="Home" title="Home" aria-current="page">
                <I.Home />
              </button>
              <button>Files</button>
              <button data-goto="studio/editor" onClick={() => go('studio/editor')}>
                Studio
              </button>
              <button disabled>Render</button>
            </WorkspaceNavigation>
          }
        >
          <button className="export-primary" disabled>
            Render
          </button>
        </WorkspaceTopbar>
        <div className="ui-page home-content">{children}</div>
      </main>
    </Preview>
  );
}
