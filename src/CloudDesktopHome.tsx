import { useContext, useEffect, useId, useState } from 'react';
import { AccountContext } from './AccountContext';
import { AppHeader, IconButton, ProgressRing } from './UI';
import Brand from './Brand';
import ThemeToggle from './ThemeToggle';
import DesktopActivity from './DesktopActivity';
import Toast from './Toast';
import I from './editor/Icons';
import { api } from './api';
import './desktop-panel.css';
import './admin.css';

type SyncState = {
  status: 'checking' | 'syncing' | 'synced' | 'paused' | 'error';
  folder: string;
  current: string;
  transferred: number;
  total: number;
  files: number;
  error: string;
  update?: { current: string; status: string; version: string | null; error: string };
};
export default function CloudDesktopHome({
  initialView = 'activity',
}: {
  initialView?: 'activity' | 'settings';
}) {
  const account = useContext(AccountContext),
    menu = useId();
  const [state, setState] = useState<SyncState | null>(null),
    [settings, setSettings] = useState(initialView === 'settings'),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [connectionError, setConnectionError] = useState('');
  useEffect(() => {
    let active = true,
      running = false;
    const refresh = async () => {
      if (running) return;
      running = true;
      try {
        const value = await api<SyncState>('/api/desktop-shell/sync');
        if (active) {
          setState(value);
          setConnectionError('');
        }
      } catch (e) {
        if (active)
          setConnectionError(e instanceof Error ? e.message : 'Could not refresh synchronization.');
      } finally {
        running = false;
      }
    };
    void refresh();
    const timer = setInterval(() => void refresh(), 3000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);
  async function action(name: string) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await api('/api/desktop-shell/' + name, { method: 'POST' });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Action unavailable.');
    } finally {
      setBusy(false);
    }
  }
  const labels = {
    checking: 'Checking files…',
    syncing: 'Syncing…',
    synced: 'Up to date',
    paused: 'Sync paused',
    error: 'Needs attention',
  };
  return (
    <main className="desktop-home">
      <AppHeader>
        <div className="desktop-brand">
          <Brand markOnly />
        </div>
        <nav className="desktop-window-actions" aria-label="Desktop controls">
          <ThemeToggle />
          <IconButton
            className="desktop-icon-button"
            label={settings ? 'Back to activity' : 'Settings'}
            onClick={() => setSettings((v) => !v)}
          >
            <I.Gear />
          </IconButton>
          <IconButton
            className="desktop-icon-button desktop-window-close"
            label="Hide CavalryExport Desktop"
            onClick={() => void action('hide')}
          >
            <I.Close />
          </IconButton>
        </nav>
      </AppHeader>
      <div className="desktop-launch-actions">
        <button className="primary desktop-open" onClick={() => void action('open-studio')}>
          <I.Play />
          Open Studio
        </button>
        <button className="desktop-assistant-open" onClick={() => void action('open-assistant')}>
          <I.Robot />
          Assistants
        </button>
      </div>
      <section className="home-connection" aria-label="Cloud synchronization">
        <div className="home-connection-title">
          <h2 role="status">{state ? labels[state.status] : 'Connecting…'}</h2>
          <IconButton
            label="Refresh synchronization"
            className="home-connection-refresh"
            disabled={busy}
            onClick={() => void action('refresh-sync')}
          >
            <I.Loop />
          </IconButton>
        </div>
        {state?.status === 'syncing' && (
          <p>
            <ProgressRing
              label="File transfer"
              value={state.total ? (100 * state.transferred) / state.total : undefined}
            />{' '}
            {state.current || 'Checking your files'}
          </p>
        )}
        {state?.status === 'synced' && <p>{state.files} files · Available offline</p>}
        {state?.error && <p role="alert">{state.error}</p>}
        <div className="home-connection-actions">
          <button disabled={busy || !state} onClick={() => void action('open-folder')}>
            <I.Folder />
            Open folder
          </button>
          <button
            disabled={busy || !state}
            onClick={() => void action(state?.status === 'paused' ? 'resume-sync' : 'pause-sync')}
          >
            {state?.status === 'paused' ? 'Resume' : 'Pause'}
          </button>
        </div>
      </section>
      <div className="desktop-content">
        {settings ? (
          <div className="desktop-preferences">
            <div className="desktop-section-heading">
              <h2>Settings</h2>
            </div>
            <section className="settings-help">
              <h3>Synchronized folder</h3>
              <p className="home-folder">
                <strong>{state?.folder || 'Loading…'}</strong>
              </p>
              <button disabled={busy || !state} onClick={() => void action('choose-folder')}>
                Change folder
              </button>
              <p>
                Original files stay in the previous folder. The new folder downloads your cloud
                files.
              </p>
            </section>
            <section className="settings-help">
              <h3>Hermes MCP</h3>
              <p>
                Connect your existing assistant to Cavalry. Manage its model and messaging in
                Hermes.
              </p>
              <button disabled={busy} onClick={() => void action('open-assistant')}>
                Connect Hermes
              </button>
            </section>
            <section className="settings-help">
              <h3>Updates</h3>
              <p>{state?.update?.current}</p>
              <button disabled={busy} onClick={() => void action('check-updates')}>
                Check for updates
              </button>
              {state?.update?.status === 'available' && (
                <button disabled={busy} onClick={() => void action('download-update')}>
                  Download update
                </button>
              )}
              {state?.update?.status === 'ready' && (
                <button disabled={busy} onClick={() => void action('install-update')}>
                  Install update
                </button>
              )}
              {state?.update?.error && <p role="alert">{state.update.error}</p>}
            </section>
          </div>
        ) : (
          <DesktopActivity busy={busy} onReveal={(id) => void action('reveal-export/' + id)} />
        )}
      </div>
      {(error || connectionError) && (
        <Toast
          message={error || connectionError}
          onDismiss={() => {
            setError('');
            setConnectionError('');
          }}
        />
      )}
      <footer>
        <div className="desktop-account-bar">
          <button className="desktop-text-button desktop-account-trigger" popoverTarget={menu}>
            <span className="desktop-avatar" aria-hidden="true">
              {account.email?.slice(0, 2).toUpperCase()}
            </span>
            <span className="desktop-account-email">{account.email}</span>
          </button>
          <button className="desktop-text-button desktop-quit" onClick={() => void action('quit')}>
            <I.LogOut />
            Quit
          </button>
        </div>
      </footer>
      <div id={menu} className="desktop-account-menu" popover="auto">
        <button onClick={account.logout}>Switch account</button>
        <button onClick={account.logout}>Log out</button>
      </div>
    </main>
  );
}
