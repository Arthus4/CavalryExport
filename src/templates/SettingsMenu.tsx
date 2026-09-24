import { useContext, useEffect, useRef } from 'react';
import { AccountContext } from '../AccountContext';
import { WorkspaceContext } from '../WorkspaceContext';
import { useTheme } from '../theme';
import I from '../editor/Icons';
export default function SettingsMenu({
  onImport,
  showProjectActions = false,
}: {
  onImport?: () => void;
  showProjectActions?: boolean;
}) {
  const menu = useRef<HTMLDetailsElement>(null);
  const { theme, toggle } = useTheme();
  useEffect(() => {
    const dismiss = (event: PointerEvent) => {
      if (!menu.current?.contains(event.target as Node)) menu.current?.removeAttribute('open');
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, []);
  function navigate(event: React.KeyboardEvent<HTMLDetailsElement>) {
    const details = event.currentTarget,
      trigger = details.querySelector('summary')!;
    if (event.key === 'Escape') {
      event.preventDefault();
      details.open = false;
      trigger.focus();
      return;
    }
    const items = Array.from(
      details.querySelectorAll<HTMLButtonElement>('[role=menuitem]:not(:disabled)'),
    );
    if (!items.length || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    details.open = true;
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? items.length - 1
          : event.key === 'ArrowDown'
            ? (index + 1) % items.length
            : (index <= 0 ? items.length : index) - 1;
    items[next].focus();
  }
  const account = useContext(AccountContext),
    workspace = useContext(WorkspaceContext);
  const items = [
    ...(showProjectActions && workspace.active
      ? [
          {
            label: 'Save project',
            action: workspace.save,
            icon: I.Save,
            danger: false,
          },
          {
            label: 'Duplicate project',
            action: workspace.duplicate,
            icon: I.Copy,
            danger: false,
          },
        ]
      : []),
    ...(account.email
      ? [
          {
            label: 'My account',
            action: account.settings,
            icon: I.Gear,
            danger: false,
          },
        ]
      : []),
    ...(account.owner
      ? [
          ...(onImport
            ? [
                {
                  label: 'Import Motion template',
                  action: onImport,
                  icon: I.Upload,
                  danger: false,
                },
              ]
            : []),
          {
            label: 'Administration',
            action: account.admin,
            icon: I.Shield,
            danger: false,
          },
        ]
      : []),
    {
      label: account.email ? 'Sign out' : 'Sign in',
      action: account.email ? account.logout : account.login,
      icon: account.email ? I.LogOut : I.LogIn,
      danger: !!account.email,
    },
  ];
  return (
    <div className="settings-controls">
      <details
        ref={menu}
        className="settings-menu"
        onKeyDown={navigate}
        onBlur={(event) => {
          if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget as Node))
            event.currentTarget.open = false;
        }}
      >
        <summary title="Settings" aria-label="Settings" aria-haspopup="menu">
          <I.Gear />
        </summary>
        <div className="settings-menu-panel" role="menu" aria-label="Workspace settings">
          <div className="settings-menu-entry">
            <button
              className="settings-menu-item"
              role="menuitem"
              onClick={() => {
                toggle();
                menu.current?.removeAttribute('open');
              }}
            >
              {theme === 'dark' ? <I.Sun /> : <I.Moon />}
              <span>{theme === 'dark' ? 'Light mode' : 'Dark mode'}</span>
            </button>
          </div>
          {items.map((item) => {
            const Icon = item.icon;
            return (
              <div className="settings-menu-entry" key={item.label}>
                <button
                  className="settings-menu-item"
                  role="menuitem"
                  data-danger={item.danger || undefined}
                  disabled={workspace.busy}
                  onClick={async (e) => {
                    e.currentTarget.closest('details')?.removeAttribute('open');
                    try {
                      if (workspace.active) await workspace.save();
                      await item.action();
                    } catch {}
                  }}
                >
                  <Icon />
                  <span>{item.label}</span>
                </button>
              </div>
            );
          })}
        </div>
      </details>
    </div>
  );
}
