import { go } from '@marver-design/marver/runtime';
import ProjectHome from '../../src/workspace/ProjectHome';
import { projects } from '../scenes/cavalry/_fixtures';
import Preview from './Preview';
export default function ProjectList({ empty = false }: { empty?: boolean }) {
  return (
    <Preview>
      <ProjectHome
        projects={empty ? [] : projects}
        busy={false}
        onCreate={() => go('studio/editor')}
        onOpen={() => go('studio/editor')}
      />
    </Preview>
  );
}
