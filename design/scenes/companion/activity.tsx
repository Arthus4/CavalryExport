export const meta = {
  title: 'Activity',
  viewport: 'mobile',
  description: 'Activity — écran existant avec données fictives, sans accès au compte.',
};
import DesktopHome from '../../../src/DesktopHome';
import Preview from '../../screens/Preview';
export default function Frame() {
  return (
    <Preview state="activity">
      <DesktopHome initialView="activity" />
    </Preview>
  );
}
