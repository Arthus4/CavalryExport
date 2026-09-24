export const meta = {
  title: 'Projects · Empty',
  viewport: 'laptop',
  description: 'Projects · Empty — écran existant avec données fictives, sans accès au compte.',
};
import ProjectList from '../../screens/ProjectList';
export default function Frame() {
  return <ProjectList empty />;
}
