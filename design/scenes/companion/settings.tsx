export const meta = {
  title: 'Settings',
  viewport: 'mobile',
  description: 'Settings — écran existant avec données fictives, sans accès au compte.',
};
import CloudDesktopHome from '../../../src/CloudDesktopHome';
import Preview from '../../screens/Preview';
export default function Frame() {
  return (
    <Preview state="settings">
      <CloudDesktopHome initialView="settings" />
    </Preview>
  );
}
