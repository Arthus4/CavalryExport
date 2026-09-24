export const meta = {
  title: 'Security',
  viewport: 'laptop',
  description: 'Security — écran existant avec données fictives, sans accès au compte.',
};
import AccountSettings from '../../../src/AccountSettings';
import Preview from '../../screens/Preview';
import { go } from '@marver-design/marver/runtime';
export default function Frame() {
  return (
    <Preview>
      <AccountSettings initialSection="security" onClose={() => go('workspace/projects')} />
    </Preview>
  );
}
