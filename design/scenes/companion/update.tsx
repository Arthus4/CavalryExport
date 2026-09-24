export const meta = {
  title: 'Update available',
  viewport: 'mobile',
  description: 'Update available — écran existant avec données fictives, sans accès au compte.',
};
import DesktopHome from '../../../src/DesktopHome';
import Preview from '../../screens/Preview';
export default function Frame() {
  return (
    <Preview state="update">
      <DesktopHome initialView="settings" />
    </Preview>
  );
}
