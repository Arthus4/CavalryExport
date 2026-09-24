export const meta = {
  title: 'Model',
  viewport: 'mobile',
  description: 'Model — écran existant avec données fictives, sans accès au compte.',
};
import DesktopHome from '../../../src/DesktopHome';
import Preview from '../../screens/Preview';
export default function Frame() {
  return (
    <Preview state="model">
      <DesktopHome initialView="model" />
    </Preview>
  );
}
