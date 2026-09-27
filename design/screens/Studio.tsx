import { useState } from 'react';
import { go } from '@marver-design/marver/runtime';
import Editor from '../../src/studio/Editor';
import ProjectBar from '../../src/editor/ProjectBar';
import ProjectTabMenu from '../../src/editor/ProjectTabMenu';
import { WorkspaceContext } from '../../src/WorkspaceContext';
import { projects } from '../scenes/cavalry/_fixtures';
import Preview from './Preview';

export default function Studio() {
  const [project, setProject] = useState(projects[0]);
  return (
    <Preview studio>
      <WorkspaceContext.Provider
        value={{
          projects: [project],
          active: project.id,
          busy: false,
          save: async () => {},
          openExport: () => {},
          openBatch: () => {},
          navigate: () => {},
          duplicate: () => {},
          create: () => go('workspace/empty'),
          open: () => {},
          rename: (name) => setProject({ ...project, name }),
          compositions: [{ ...project, id: 'composition-1', name: 'Composition 1' }],
          activeComposition: 'composition-1',
          closedCompositionIds: [],
          closeComposition: () => {},
          renameComposition: () => {},
          createComposition: () => {},
          openComposition: () => {},
          deleteComposition: () => {},
          deleteCompositions: () => {},
          duplicateCompositions: () => {},
          reorderCompositions: () => {},
          assetGroups: [],
          assetGroupIds: {},
          createAssetGroup: () => {},
          renameAssetGroup: () => {},
          deleteAssetGroup: () => {},
          assignAssetGroup: () => {},
        }}
      >
        <Editor
          initial={project}
          onProjectChange={setProject}
          workspaceBar={(workspaceTabs) => (
            <ProjectBar
              busy={false}
              workspaceTabs={workspaceTabs}
              onHome={() => go('workspace/projects')}
              onCreate={() => go('workspace/empty')}
            >
              <div className="montage-tab-item" data-active="true">
                <button className="montage-tab" aria-pressed="true">
                  {project.name}
                </button>
                <ProjectTabMenu
                  id={project.id}
                  name={project.name}
                  busy={false}
                  onRename={(name) => setProject({ ...project, name })}
                  onSave={() => {}}
                  onDuplicate={() => go('workspace/projects')}
                  onClose={() => go('workspace/projects')}
                  onDelete={() => go('workspace/empty')}
                />
              </div>
            </ProjectBar>
          )}
        />
      </WorkspaceContext.Provider>
    </Preview>
  );
}
