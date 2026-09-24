export const meta = {
  title: 'Self-hosted',
  viewport: 'laptop',
  description: 'Self-hosted — écran existant avec données fictives, sans accès au compte.',
};
import AccountSettings from '../../../src/AccountSettings';
import Preview from '../../screens/Preview';
import { go } from '@marver-design/marver/runtime';
export default function Frame() {
  return (
    <Preview>
      <AccountSettings initialSection="self-hosted" onClose={() => go('workspace/projects')} />
    </Preview>
  );
}
