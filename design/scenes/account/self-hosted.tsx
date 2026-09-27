export const meta = {
  title: 'Desktop',
  viewport: 'laptop',
  description:
    'CavalryExport Desktop — écran existant avec données fictives, sans accès au compte.',
};
import AccountSettings from '../../../src/AccountSettings';
import Preview from '../../screens/Preview';
import { go } from '@marver-design/marver/runtime';
export default function Frame() {
  return (
    <Preview>
      <AccountSettings initialSection="desktop" onClose={() => go('workspace/projects')} />
    </Preview>
  );
}
