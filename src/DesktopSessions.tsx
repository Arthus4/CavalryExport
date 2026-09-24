import { useEffect, useState } from 'react';
import { api } from './templates/Catalog';
type DesktopSession = {
  id: string;
  current: boolean;
  createdAt: number;
  lastSeen: number;
  expiresAt: number;
};
const date = (value: number) =>
  new Date(value).toLocaleString(undefined, {
    dateStyle: 'short',
    timeStyle: 'short',
  });
export default function DesktopSessions() {
  const [sessions, setSessions] = useState<DesktopSession[]>([]),
    [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  useEffect(() => {
    let cancelled = false,
      running = false;
    const refresh = async () => {
      if (running) return;
      running = true;
      try {
        const result = await api<{ sessions: DesktopSession[] }>('/api/auth/desktop-sessions');
        if (!cancelled) {
          setSessions(result.sessions);
          setState('ready');
        }
      } catch {
        if (!cancelled) setState('error');
      } finally {
        running = false;
      }
    };
    void refresh();
    const timer = setInterval(() => {
      if (!document.hidden) void refresh();
    }, 15000);
    const focus = () => void refresh();
    window.addEventListener('focus', focus);
    return () => {
      cancelled = true;
      clearInterval(timer);
      window.removeEventListener('focus', focus);
    };
  }, []);
  return (
    <section className="desktop-sessions" aria-label="Desktop sessions">
      <div className="self-hosted-section-heading">
        <h2>Desktop sign-ins</h2>
        {state === 'ready' && sessions.length > 0 && (
          <span className="desktop-signin-count">
            {sessions.length === 1 ? '1 signed-in app' : sessions.length + ' signed-in apps'}
          </span>
        )}
      </div>
      {state === 'loading' ? (
        <p role="status">Checking desktop sessions…</p>
      ) : state === 'error' ? (
        <p role="status">
          Desktop sessions are temporarily unavailable. This page will retry automatically.
        </p>
      ) : sessions.length === 0 ? (
        <>
          <p>No desktop session connected to your account.</p>
          <p>
            If the app is already open, return to it and sign in again with this account. Restarting
            the account server expires existing sessions. This list updates automatically after
            sign-in.
          </p>
        </>
      ) : (
        <>
          <ul className="desktop-session-list">
            {sessions.map((s) => (
              <li key={s.id}>
                <div>
                  <strong>{s.current ? 'This desktop app' : 'Cavalry Export session'}</strong>
                  <span>Signed in {date(s.createdAt)}</span>
                </div>
                <div>
                  <span>Last activity {date(s.lastSeen)}</span>
                  <span>Session expires {date(s.expiresAt)}</span>
                </div>
              </li>
            ))}
          </ul>
          <p className="desktop-session-note">
            Account authorizations for your desktop apps. Workspace availability is verified
            separately when you connect to this computer.
          </p>
        </>
      )}
    </section>
  );
}
