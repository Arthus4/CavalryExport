import Toast from './Toast';
import Brand from './Brand';
import { useEffect, useState } from 'react';
import { api } from './api';
import I from './editor/Icons';
export function DesktopApproval({
  code,
  email,
  onLogout,
}: {
  code: string;
  email: string;
  onLogout: () => void;
}) {
  const [done, setDone] = useState<'approved' | 'denied' | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [appLink, setAppLink] = useState('');
  useEffect(() => {
    if (!appLink) return;
    let cancelled = false,
      running = false;
    const expires = Date.now() + 300000;
    const timer = setInterval(async () => {
      if (cancelled || running) return;
      if (Date.now() >= expires) {
        clearInterval(timer);
        setError('Connection expired. Start a new request in Cavalry.');
        return;
      }
      running = true;
      try {
        const data = await api<{ connected: boolean }>('/api/node-login/status', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userCode: code }),
          signal: AbortSignal.timeout(5000),
        });
        if (!cancelled && data.connected) location.replace('/');
      } catch {
        /* Keep the launch button available during a temporary connection failure. */
      } finally {
        running = false;
      }
    }, 1500);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [appLink, code]);
  async function decide(allow: boolean) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const data = await api<{ returnTo?: string }>(
        '/api/node-login/' + (allow ? 'approve' : 'deny'),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userCode: code }),
        },
      );
      if (data.returnTo) {
        const u = new URL(data.returnTo);
        if (
          u.protocol !== 'http:' ||
          !['127.0.0.1', 'localhost'].includes(u.hostname) ||
          u.pathname !== '/' ||
          u.username ||
          u.password
        )
          throw Error('Invalid app return address.');
        if (new URLSearchParams(location.search).get('node_protocol') === '1') {
          const params = new URLSearchParams(u.hash.slice(1)),
            handoff = params.get('node_code'),
            state = params.get('state');
          if (
            !handoff ||
            !state ||
            !/^[a-f0-9]{64}$/.test(handoff) ||
            !/^[a-f0-9]{64}$/.test(state)
          )
            throw Error('Invalid application callback.');
          const link = 'cavalry-desktop://connect?' + new URLSearchParams({ code: handoff, state });
          setAppLink(link);
          try {
            location.assign(link);
          } catch {
            setError(
              'Your account is authorized. Use Open Cavalry below to return to CavalryExport Desktop.',
            );
          }
          return;
        }
        location.replace(data.returnTo);
        return;
      }
      setDone(allow ? 'approved' : 'denied');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Authorization failed.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="login-page desktop-approval-page">
      <header className="login-wordmark">
        <Brand />
      </header>
      <section className="login-card desktop-approval-card" aria-labelledby="approval-title">
        <div className="approval-app">
          <span className="approval-app-icon">
            <I.Monitor />
          </span>
          <span>CavalryExport Desktop</span>
        </div>
        <div className="login-heading">
          <h1 id="approval-title">
            {appLink
              ? 'Return to CavalryExport Desktop'
              : done === 'denied'
                ? 'Connection declined'
                : done
                  ? 'Authorization sent'
                  : 'Connect CavalryExport Desktop'}
          </h1>
          <p>
            {appLink
              ? 'Your account is authorized. Confirm the browser prompt to open CavalryExport Desktop.'
              : done === 'denied'
                ? 'This request was declined. You can close this tab or start a new request in Cavalry.'
                : done
                  ? 'Return to your Cavalry window to finish connecting.'
                  : 'Sign in to synchronize cloud files. Video rendering stays on the server.'}
          </p>
        </div>
        {!done && !appLink && (
          <>
            <div className="approval-account">
              <span className="approval-avatar" aria-hidden="true">
                {email.slice(0, 2).toUpperCase()}
              </span>
              <div>
                <span>Signed in as</span>
                <strong>{email}</strong>
              </div>
              <button disabled={busy} onClick={onLogout}>
                Change
              </button>
            </div>
            <div className="approval-code">
              <span>Verification code</span>
              <strong aria-label={'Verification code: ' + code}>
                {code.match(/.{1,4}/g)?.join(' ') || code}
              </strong>
              <p>
                Only continue if you started this request and this code matches the one in Cavalry.
              </p>
            </div>
            <div className="login-actions">
              <button className="primary" disabled={busy} onClick={() => void decide(true)}>
                {busy ? (
                  <>
                    <span className="login-spinner" aria-hidden="true" />
                    Please wait…
                  </>
                ) : (
                  <>
                    Connect CavalryExport Desktop
                    <I.LogIn />
                  </>
                )}
              </button>
              <button disabled={busy} onClick={() => void decide(false)}>
                Deny request
              </button>
            </div>
          </>
        )}
        {appLink && (
          <div className="login-actions">
            <a className="primary" href={appLink}>
              <I.Monitor />
              Open Cavalry
            </a>
            <p className="approval-return-hint" role="status">
              Once CavalryExport Desktop is connected, this tab will return to Studio. If Cavalry
              did not open, use the button above.
            </p>
          </div>
        )}
        {error && <Toast message={error} onDismiss={() => setError('')} />}
        <div className="approval-privacy">
          <I.Shield />
          <p>This only authorizes sign-in. Your projects and media are not uploaded.</p>
        </div>
      </section>
    </main>
  );
}
