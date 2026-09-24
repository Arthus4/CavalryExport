import { remoteSelected } from './remoteCompanion';
import { useEffect, useState } from 'react';
import {
  connectLocalCompanion,
  disconnectLocalCompanion,
  localCompanionStatus,
  usingLocalCompanion,
} from './localCompanion';
export default function LocalCompanion() {
  const active = usingLocalCompanion() || !!remoteSelected();
  const [online, setOnline] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    const check = async () => {
      try {
        const ok = await localCompanionStatus();
        if (!cancelled) setOnline(ok);
      } catch {
        if (!cancelled) setOnline(false);
      }
    };
    void check();
    const timer = setInterval(() => void check(), 5000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [active]);
  async function connect() {
    setBusy(true);
    setError('');
    try {
      await connectLocalCompanion();
      location.assign('/');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Connection failed.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="desktop-sessions" aria-label="Local workspace">
      <div className="self-hosted-section-heading">
        <h2>Work with files on this computer</h2>
        {active && (
          <span className="desktop-session-status" data-online={online}>
            {online ? 'Desktop online' : 'Desktop not reachable'}
          </span>
        )}
      </div>
      <p>
        Use the Studio in this browser with media and rendering served directly by Cavalry Export.
        Montages are saved to your account on the platform. Sign in with the same account in both.
      </p>
      <p>
        In the desktop app, choose Cavalry → Choose working folder. Your media and renders are
        stored there; Cavalry templates stay on the platform.
      </p>
      {error && <p role="alert">{error}</p>}
      <div className="desktop-workspace-actions">
        <button className="primary" disabled={busy} onClick={() => void connect()}>
          {busy ? 'Connecting…' : active ? 'Reconnect desktop' : 'Use this computer'}
        </button>
        {active && (
          <button onClick={() => void disconnectLocalCompanion().then(() => location.assign('/'))}>
            Return to account projects
          </button>
        )}
      </div>
      <p>
        The browser may ask for permission to connect to your computer. Media and renders are never
        sent to the hosted server. Only montage documents and media references are saved to your
        account.
      </p>
    </section>
  );
}
