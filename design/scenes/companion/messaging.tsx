export const meta = {
  title: 'Messaging',
  viewport: 'mobile',
  description: 'Messaging — écran existant avec données fictives, sans accès au compte.',
};
import DesktopHome from '../../../src/DesktopHome';
import Preview from '../../screens/Preview';
export default function Frame() {
  return (
    <Preview state="messaging">
      <DesktopHome initialView="messaging" />
    </Preview>
  );
}
