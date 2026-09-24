export const meta = {
  title: 'Client · Templates',
  viewport: 'laptop',
  description: 'Client · Templates — écran existant avec données fictives, sans accès au compte.',
};
import AdminDashboard from '../../../src/AdminDashboard';
import Preview from '../../screens/Preview';
import { client } from '../../fixtures';
import { go } from '@marver-design/marver/runtime';
export default function Frame() {
  return (
    <Preview>
      <AdminDashboard
        initialClient={client}
        initialSection="templates"
        onClose={() => go('workspace/projects')}
      />
    </Preview>
  );
}
