export const meta = {
  title: 'Companion unavailable',
  viewport: 'mobile',
  description:
    'Companion unavailable — écran existant avec données fictives, sans accès au compte.',
};
import CompanionUnavailable from '../../../src/CompanionUnavailable';
import Preview from '../../screens/Preview';
export default function Frame() {
  return (
    <Preview>
      <CompanionUnavailable message="Cannot reach Cavalry Export. Open the latest version and allow local network access in your browser." />
    </Preview>
  );
}
