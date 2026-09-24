import { IconButton } from './UI';
import I from './editor/Icons';
import { useTheme } from './theme';
export default function ThemeToggle() {
  const { theme, toggle } = useTheme(),
    label = theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme';
  return (
    <IconButton className="theme-toggle" label={label} onClick={toggle}>
      {theme === 'dark' ? <I.Sun /> : <I.Moon />}
    </IconButton>
  );
}
