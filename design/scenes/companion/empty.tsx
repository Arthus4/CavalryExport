export const meta = {
  title: 'Activity · Empty',
  viewport: 'mobile',
  description: 'Activity · Empty — écran existant avec données fictives, sans accès au compte.',
};
import CloudDesktopHome from '../../../src/CloudDesktopHome';
import Preview from '../../screens/Preview';
export default function Frame() {
  return (
    <Preview state="empty">
      <CloudDesktopHome initialView="activity" />
    </Preview>
  );
}
