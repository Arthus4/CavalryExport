import { IconButton } from './UI';
import Toast from './Toast';
import { AppHeader, ProgressRing } from './UI';
import Brand from './Brand';
import { useContext, useEffect, useId, useRef, useState } from 'react';
import { AccountContext } from './AccountContext';
import ThemeToggle from './ThemeToggle';
import DesktopActivity from './DesktopActivity';
import { api } from './templates/Catalog';
import I from './editor/Icons';
import './desktop-panel.css';
import './admin.css';
export default function DesktopHome({
  initialView = 'activity',
}: {
  initialView?: 'activity' | 'settings' | 'model' | 'messaging';
}) {
  const account = useContext(AccountContext);
  const menuId = useId(),
    [menuOpen, setMenuOpen] = useState(initialView !== 'activity');
  const accountMenuId = useId(),
    [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (
        event.key !== 'Escape' ||
        event.defaultPrevented ||
        document.querySelector(':popover-open,dialog[open]')
      )
        return;
      if (menuOpen) {
        event.preventDefault();
        setMenuOpen(false);
        return;
      }
      event.preventDefault();
      void api('/api/desktop-shell/hide', { method: 'POST' }).catch(() =>
        setError('Could not hide the panel.'),
      );
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [menuOpen]);
  const [update, setUpdate] = useState<Update | null>(null);
  async function updateAction(name: string) {
    setBusy(true);
    setError('');
    try {
      setUpdate(await api<Update>('/api/desktop-shell/' + name, { method: 'POST' }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not check for updates.');
    } finally {
      setBusy(false);
    }
  }
  const [, setRefreshing] = useState(false),
    refreshConnections = useRef<() => void>(() => {});
  const [folder, setFolder] = useState(''),
    [online, setOnline] = useState<boolean | null>(null),
    [checked, setChecked] = useState(false);
  useEffect(() => {
    let stopped = false,
      running = false;
    const controller = new AbortController();
    async function refresh(manual = false) {
      if (document.hidden) return;
      if (manual) setRefreshing(true);
      if (running) return;
      running = true;
      const options = {
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
        cache: 'no-store' as const,
      };
      const [desktop] = await Promise.allSettled([
        api<{ folder: string; update?: Update }>('/api/desktop-shell/workspace', options),
      ]);
      if (!stopped) {
        if (desktop.status === 'fulfilled' && typeof desktop.value?.folder === 'string') {
          setOnline(true);
          setFolder(desktop.value.folder);
          setUpdate(desktop.value.update ?? null);
        } else setOnline(false);
        setChecked(true);
        setRefreshing(false);
      }
      running = false;
    }
    refreshConnections.current = () => void refresh(true);
    setOnline(null);
    setChecked(false);
    setFolder('');
    setUpdate(null);
    setRefreshing(false);
    void refresh();
    const timer = setInterval(() => void refresh(), 5000);
    const visible = () => void refresh();
    window.addEventListener('focus', visible);
    document.addEventListener('visibilitychange', visible);
    return () => {
      stopped = true;
      refreshConnections.current = () => {};
      controller.abort();
      clearInterval(timer);
      window.removeEventListener('focus', visible);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [account.email]);
  async function action(name: string) {
    setBusy(true);
    setError('');
    try {
      await api('/api/desktop-shell/' + name, { method: 'POST' });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not complete this action.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="desktop-home">
      <AppHeader>
        <h1 className="desktop-brand">
          <Brand markOnly />
        </h1>
        <nav className="desktop-window-actions" aria-label="Companion controls">
          <ThemeToggle />
          <IconButton
            className="desktop-icon-button"
            type="button"
            title="Settings"
            label="Settings"
            onClick={() => setMenuOpen((open) => !open)}
            aria-expanded={menuOpen}
            aria-controls={menuId}
          >
            <I.Gear />
          </IconButton>
          <IconButton
            className="desktop-icon-button desktop-window-close"
            title="Hide panel"
            label="Hide panel"
            onClick={() => void action('hide')}
          >
            <I.Close />
          </IconButton>
        </nav>
      </AppHeader>
      <div className="desktop-content">
        <div className="desktop-activity-view" hidden={menuOpen}>
          <DesktopActivity
            key={account.email}
            onReveal={(id) => void action('reveal-export/' + id)}
            busy={busy}
          />
        </div>
        <div
          id={menuId}
          className="desktop-preferences"
          hidden={!menuOpen}
          role="region"
          aria-label="Settings"
        >
          <div className="desktop-section-heading">
            <h2>Settings</h2>
            <IconButton
              className="desktop-icon-button"
              onClick={() => setMenuOpen(false)}
              label="Back to activity"
            >
              <I.Close />
            </IconButton>
          </div>
          <h2>Working folder</h2>
          <section className="desktop-working-folder" aria-label="Working folder">
            <button
              className="desktop-folder-path"
              disabled={busy || !folder || online !== true}
              onClick={() => void action('open-folder')}
              aria-label={folder ? 'Open folder: ' + folder : 'Working folder unavailable'}
            >
              <I.Folder />
              <span>{folder || (!checked ? 'Checking folder…' : 'Folder unavailable')}</span>
            </button>
            <button
              className="desktop-text-button"
              aria-label="Change working folder"
              disabled={busy || online !== true}
              onClick={() => void action('choose-folder')}
            >
              Change
            </button>
          </section>
          <button
            className="desktop-check-update"
            disabled={busy || update?.status === 'downloading' || update?.status === 'installing'}
            onClick={() => void updateAction('check-updates')}
          >
            <I.Loop />
            {update?.status === 'checking'
              ? 'Checking…'
              : update?.status === 'current'
                ? 'Up to date · ' + update.current
                : 'Check for updates'}
          </button>
        </div>
      </div>
      {update &&
        ['available', 'downloading', 'ready', 'installing', 'error'].includes(update.status) && (
          <section className="desktop-update" aria-label="Companion update">
            <div role="status">
              <strong>
                {update.status === 'error'
                  ? 'Update unavailable'
                  : update.status === 'ready'
                    ? 'Update ready'
                    : update.status === 'installing'
                      ? 'Opening installer…'
                      : 'Update ' + update.version}
              </strong>
              <small>
                {update.status === 'error'
                  ? 'Try checking again.'
                  : update.status === 'downloading'
                    ? 'Downloading · ' + Math.floor((update.downloaded / update.bytes) * 100) + '%'
                    : update.status === 'ready'
                      ? 'Save your work before installing. Your files and settings are kept.'
                      : update.status === 'available'
                        ? Math.ceil(update.bytes / 1024 ** 2) + ' MB · download when ready'
                        : 'Cavalry will close to finish the update.'}
              </small>
            </div>
            {update.status === 'downloading' && (
              <ProgressRing
                label="Update download"
                value={update.bytes > 0 ? (update.downloaded / update.bytes) * 100 : undefined}
              />
            )}
            {update.status === 'available' && (
              <button disabled={busy} onClick={() => void updateAction('download-update')}>
                Download
              </button>
            )}
            {update.status === 'ready' && (
              <button disabled={busy} onClick={() => void updateAction('install-update')}>
                Install update
              </button>
            )}
            {update.status === 'error' && (
              <button disabled={busy} onClick={() => void updateAction('check-updates')}>
                Retry
              </button>
            )}
          </section>
        )}
      {error && <Toast message={error} onDismiss={() => setError('')} />}
      {update?.error && <Toast message={update.error} />}
      <div className="desktop-launch-actions desktop-launch-single">
        <button
          className="primary desktop-open"
          disabled={busy}
          title="Open Studio in browser"
          onClick={() => void action('open-studio')}
        >
          <I.Play />
          <span>Open Studio</span>
        </button>
      </div>
      <footer>
        <div className="desktop-account-bar">
          <button
            className="desktop-text-button desktop-account-trigger"
            disabled={busy}
            popoverTarget={accountMenuId}
            aria-expanded={accountMenuOpen}
            aria-controls={accountMenuId}
            aria-label={'Account options for ' + account.email}
          >
            <span className="desktop-avatar" aria-hidden="true">
              {account.email?.slice(0, 2).toUpperCase()}
            </span>
            <span className="desktop-account-email">{account.email}</span>
            <span className="desktop-account-chevron" aria-hidden="true">
              <I.ChevronUp />
            </span>
          </button>
          <button
            className="desktop-text-button desktop-quit"
            disabled={busy}
            title="Quit Cavalry and stop local services"
            onClick={() => void action('quit')}
          >
            <I.LogOut />
            <span>Quit</span>
          </button>
        </div>
      </footer>
      <div
        id={accountMenuId}
        className="desktop-account-menu"
        popover="auto"
        aria-label="Account options"
        onToggle={(event) => setAccountMenuOpen(event.currentTarget.matches(':popover-open'))}
      >
        <button
          disabled={busy}
          popoverTarget={accountMenuId}
          popoverTargetAction="hide"
          onClick={account.logout}
        >
          <I.LogIn />
          Switch account
        </button>
        <button
          disabled={busy}
          popoverTarget={accountMenuId}
          popoverTargetAction="hide"
          onClick={account.logout}
        >
          <I.LogOut />
          Log out
        </button>
      </div>
    </main>
  );
}
type Update = {
  current: string;
  status: string;
  version: string | null;
  bytes: number;
  downloaded: number;
  error: string;
};
