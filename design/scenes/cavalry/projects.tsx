export const meta = {
  title: 'Your projects',
  viewport: 'laptop',
  description: 'Accueil existant avec projets fictifs, recherche et tri locaux.',
};
import { useState } from 'react';
import ProjectHome from '../../../src/workspace/ProjectHome';
import Toast from '../../../src/Toast';
import { projects } from './_fixtures';
export default function Projects() {
  const [notice, setNotice] = useState('');
  return (
    <>
      <ProjectHome
        projects={projects}
        busy={false}
        onOpen={(id) =>
          setNotice(
            `${projects.find((project) => project.id === id)?.name}: Studio navigation is not connected in this preview.`,
          )
        }
        onCreate={() => setNotice('Project creation is not connected in this preview.')}
      />
      {notice && <Toast message={notice} onDismiss={() => setNotice('')} />}
    </>
  );
}
