export const meta = {
  title: 'Import motion',
  viewport: 'laptop',
  description: 'Import motion — écran existant avec données fictives, sans accès au compte.',
};
import ImportDialog from '../../../src/templates/ImportDialog';
import Preview from '../../screens/Preview';
import { go } from '@marver-design/marver/runtime';
export default function Frame() {
  return (
    <Preview studio>
      <ImportDialog onClose={() => go('studio/editor')} onImported={() => go('studio/editor')} />
    </Preview>
  );
}
