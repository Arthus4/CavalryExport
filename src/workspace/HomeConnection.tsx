import { useContext, useEffect, useState } from 'react';
import { AccountContext } from '../AccountContext';
import { DeploymentContext } from '../DeploymentContext';
import { api } from '../templates/Catalog';
import {
  connectLocalCompanion,
  connectAvailableLocalCompanion,
  localCompanionStatus,
  useRemoteDesktop,
  disconnectLocalCompanion,
} from '../localCompanion';
import {
  listRemoteDesktops,
  remoteOnline,
  remoteSelected,
  type RemoteDevice,
} from '../remoteCompanion';
import I from '../editor/Icons';
import CloudFiles from './CloudFiles';
export default function HomeConnection(props: {
  compact?: boolean;
  summary?: boolean;
  returnTo?: string;
}) {
  const deployment = useContext(DeploymentContext);
  if (deployment.cloud) return <CloudFiles />;
  return <LegacyHomeConnection {...props} />;
}
function LegacyHomeConnection({
  compact = false,
  summary = false,
  returnTo = '/',
}: {
  compact?: boolean;
  summary?: boolean;
  returnTo?: string;
}) {
  const account = useContext(AccountContext),
    deployment = useContext(DeploymentContext);
  const native =
    deployment.companion && !deployment.browserCompanion && !deployment.remoteCompanion;
  const [online, setOnline] = useState<boolean | null>(null),
    [devices, setDevices] = useState<RemoteDevice[]>([]);
  const [folder, setFolder] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const [revision, setRevision] = useState(0),
    [refreshing, setRefreshing] = useState(false);
  useEffect(() => {
    let stopped = false,
      running = false;
    const controller = new AbortController();
    const refresh = async () => {
      if (running) return;
      running = true;
      setRefreshing(true);
      // Device discovery failing must not mark a healthy local connection offline.
      const discovery = listRemoteDesktops(controller.signal)
        .then((d) => {
          if (!stopped) setDevices(d.devices);
        })
        .catch(() => {
          if (!stopped) setDevices([]);
        });
      let connected = false;
      try {
        if (native) {
          const d = await api<{ folder: string }>('/api/desktop-shell/workspace', {
            signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
          });
          if (!stopped) setFolder(d.folder);
          connected = true;
        } else if (deployment.companion)
          connected = deployment.remoteCompanion ? remoteOnline() : await localCompanionStatus();
        else if (deployment.projectStorage === 'central' && account.email) {
          setBusy(true);
          try {
            connected = await connectAvailableLocalCompanion();
          } finally {
            setBusy(false);
          }
        }
      } catch {
        /* A failed presence check cannot be reported as connected. */
      }
      if (stopped) return;
      setOnline(connected);
      await discovery;
      running = false;
      if (!stopped) setRefreshing(false);
    };
    setOnline(null);
    void refresh();
    const timer = setInterval(() => {
      if (!document.hidden) void refresh();
    }, 10000);
    return () => {
      stopped = true;
      controller.abort();
      clearInterval(timer);
    };
  }, [
    account.email,
    native,
    deployment.companion,
    deployment.remoteCompanion,
    deployment.projectStorage,
    revision,
    summary,
  ]);
  async function action(task: () => Promise<unknown>, reload = true) {
    setBusy(true);
    setError('');
    try {
      await task();
      if (reload) location.assign(returnTo);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Connection failed.');
    } finally {
      setBusy(false);
    }
  }
  if (summary)
    return (
      <section
        className="home-connection home-connection-summary"
        aria-label="Companion connection"
      >
        <div className="home-connection-title">
          <h2>Connections</h2>
          <button
            className="home-connection-refresh"
            disabled={refreshing || busy}
            onClick={() => setRevision((n) => n + 1)}
            aria-label="Refresh companion status"
            title="Refresh connection status"
            aria-busy={refreshing}
          >
            <I.Loop />
          </button>
        </div>
        <div className="home-connection-statuses" role="status" aria-live="polite">
          <span
            className="connection-state"
            data-state={online === null ? 'pending' : online ? 'online' : 'offline'}
          >
            Companion · {online === null ? 'Checking…' : online ? 'Connected' : 'Disconnected'}
          </span>
        </div>
        {error && <p role="alert">{error}</p>}
      </section>
    );
  return (
    <section className="home-connection" aria-label="Desktop connection">
      <div className="home-connection-title">
        <div>
          <h2>{compact ? 'Connection' : 'Cavalry Export'}</h2>
          {!compact && <p>Your local files and rendering. Montages are saved to your account.</p>}
        </div>
      </div>
      <div className="home-connection-details">
        <span>{account.email}</span>
        <span
          className="connection-state"
          data-state={online === null ? 'pending' : online ? 'online' : 'offline'}
          role="status"
        >
          {!deployment.companion
            ? 'Desktop not connected'
            : online === null
              ? 'Checking Desktop…'
              : online
                ? deployment.remoteCompanion
                  ? 'Direct connection · Home computer'
                  : 'Desktop connected'
                : 'Desktop disconnected'}
        </span>
      </div>
      {native ? (
        <>
          {compact ? (
            <details className="desktop-folder">
              <summary>
                <span>Working folder</span>
                <small>
                  {folder ? folder.split(/[\\/]/).filter(Boolean).at(-1) : 'Default folder'}
                </small>
              </summary>
              <p className="home-folder">
                <strong>{folder || 'Default Cavalry folder'}</strong>
                <span>Projects · Template</span>
              </p>
              <div className="home-connection-actions">
                <button
                  disabled={busy}
                  onClick={() =>
                    void action(
                      () =>
                        api('/api/desktop-shell/choose-folder', {
                          method: 'POST',
                        }),
                      false,
                    )
                  }
                >
                  Change folder
                </button>
                <button
                  disabled={busy}
                  onClick={() =>
                    void action(
                      () =>
                        api('/api/desktop-shell/open-folder', {
                          method: 'POST',
                        }),
                      false,
                    )
                  }
                >
                  Open folder
                </button>
              </div>
            </details>
          ) : (
            <>
              <p className="home-folder">
                Working folder <strong>{folder || 'Default Cavalry folder'}</strong>
                <span>Projects · Template</span>
              </p>
              <div className="home-connection-actions">
                <button
                  disabled={busy}
                  onClick={() =>
                    void action(
                      () =>
                        api('/api/desktop-shell/choose-folder', {
                          method: 'POST',
                        }),
                      false,
                    )
                  }
                >
                  Change folder
                </button>
                <button
                  disabled={busy}
                  onClick={() =>
                    void action(
                      () =>
                        api('/api/desktop-shell/open-folder', {
                          method: 'POST',
                        }),
                      false,
                    )
                  }
                >
                  Open folder
                </button>
              </div>
            </>
          )}
          <div className="home-connection-actions">
            <button onClick={account.logout}>{compact ? 'Switch account' : 'Sign out'}</button>
          </div>
          <p className="home-connection-note">
            {compact
              ? 'Keep this computer awake for remote access.'
              : 'Leave this app running and this PC awake to use its media while away. Closing the window keeps Desktop in the tray.'}
          </p>
        </>
      ) : (
        <div className="home-connection-actions">
          {!deployment.remoteCompanion && (
            <button disabled={busy} onClick={() => void action(connectLocalCompanion)}>
              {busy
                ? 'Connecting…'
                : deployment.companion
                  ? 'Reconnect this computer'
                  : 'Use this computer'}
            </button>
          )}
          {devices.map((device) => (
            <button
              key={device.id}
              disabled={busy || (remoteSelected() === device.id && online === true)}
              onClick={() => void action(() => useRemoteDesktop(device.id))}
            >
              {remoteSelected() === device.id && online ? 'Connected · ' : 'Connect remotely · '}
              {device.name}
            </button>
          ))}
          {deployment.companion && (
            <button disabled={busy} onClick={() => void action(disconnectLocalCompanion)}>
              Disconnect Desktop
            </button>
          )}
        </div>
      )}
      {!native && !devices.length && !deployment.companion && (
        <p className="home-connection-note">
          Open Cavalry Export on your home computer and sign in with this account to connect
          remotely.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
