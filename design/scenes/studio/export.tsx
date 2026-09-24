export const meta = {
  title: 'Export video',
  viewport: 'laptop',
  description: 'Export video — écran existant avec données fictives, sans accès au compte.',
};
import ExportDialog from '../../../src/templates/ExportDialog';
import Preview from '../../screens/Preview';
import { go } from '@marver-design/marver/runtime';
export default function Frame() {
  return (
    <Preview studio>
      <ExportDialog
        comp={null}
        blocks={[]}
        montage={{ motion: [], media: [], sources: [], blocks: [] }}
        onSave={() => {}}
        onClose={() => go('studio/editor')}
      />
    </Preview>
  );
}
