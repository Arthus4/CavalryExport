export const meta = {
  title: 'Clients',
  viewport: 'laptop',
  description: 'Clients — écran existant avec données fictives, sans accès au compte.',
};
import AdminDashboard from '../../../src/AdminDashboard';
import Preview from '../../screens/Preview';
import { client } from '../../fixtures';
import { go } from '@marver-design/marver/runtime';
export default function Frame() {
  return (
    <Preview>
      <AdminDashboard onClose={() => go('workspace/projects')} />
    </Preview>
  );
}
