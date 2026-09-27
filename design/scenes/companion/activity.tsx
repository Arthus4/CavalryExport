export const meta = {
  title: 'Activity',
  viewport: 'mobile',
  description: 'Activity — écran existant avec données fictives, sans accès au compte.',
};
import CloudDesktopHome from '../../../src/CloudDesktopHome';
import Preview from '../../screens/Preview';
export default function Frame() {
  return (
    <Preview state="activity">
      <CloudDesktopHome initialView="activity" />
    </Preview>
  );
}
