export const meta = {
  title: 'Activity · Offline',
  viewport: 'mobile',
  description: 'Activity · Offline — écran existant avec données fictives, sans accès au compte.',
};
import CloudDesktopHome from '../../../src/CloudDesktopHome';
import Preview from '../../screens/Preview';
export default function Frame() {
  return (
    <Preview state="error">
      <CloudDesktopHome initialView="activity" />
    </Preview>
  );
}
