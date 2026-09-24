import Toast from './Toast';
import Brand from './Brand';
import { useEffect, useRef, useState } from 'react';
import { api } from './templates/Catalog';
import I from './editor/Icons';
export function CentralSignIn({ platform }: { platform: string | null }) {
  const [request, setRequest] = useState<{
      userCode: string;
      url: string;
    } | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const started = useRef(false);
  const callback = useRef(new URLSearchParams(location.hash.slice(1)).get('node_code'));
  useEffect(() => {
    if (!platform || started.current) return;
    started.current = true;
    if (callback.current) {
      history.replaceState(null, '', location.pathname + location.search);
      setBusy(true);
      void api<{ pending?: boolean }>('/api/auth/central/poll', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ handoff: callback.current }),
      })
        .then((data) => {
          if (data.pending) throw Error('Connection expired. Please try again.');
          location.replace('/');
        })
        .catch((e) => {
          setError(e.message);
          setBusy(false);
        });
    } else void connect();
  }, [platform]);
  useEffect(() => {
    if (!request) return;
    let running = false,
      cancelled = false;
    const timer = setInterval(async () => {
      if (running) return;
      running = true;
      try {
        const data = await api<{ pending?: boolean }>('/api/auth/central/poll', { method: 'POST' });
        if (!cancelled && !data.pending) location.reload();
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : 'Connection failed.');
          setRequest(null);
        }
      } finally {
        running = false;
      }
    }, 4000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [request]);
  async function connect() {
    setBusy(true);
    setError('');
    try {
      const data = await api<{
        userCode: string;
        url: string;
        redirect?: boolean;
      }>('/api/auth/central/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ redirect: true }),
      });
      if (new URL(data.url).origin !== platform) throw Error('Unexpected sign-in server.');
      if (data.redirect) {
        location.replace(data.url);
        return;
      }
      setRequest(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Connection failed.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="login-page">
      <header className="login-wordmark">
        <Brand />
      </header>
      <section className="login-card" aria-label="Platform sign in">
        <div className="login-heading">
          <h1>{platform ? 'Connecting to Cavalry…' : 'Waiting for your platform'}</h1>
          <p>
            {platform
              ? 'Opening the secure sign-in page. Your files stay on this computer.'
              : 'Your platform is not online or configured yet. Its address can be added when it is ready. No local account is needed.'}
          </p>
        </div>
        {platform && <p>{platform}</p>}
        {error && <Toast message={error} onDismiss={() => setError('')} />}
        {request ? (
          <div className="login-state">
            <p>Check that this code matches the code shown on the platform:</p>
            <strong>{request.userCode}</strong>
            <p>
              <a href={request.url} target="_blank" rel="noreferrer">
                Open the platform and sign in
              </a>
            </p>
            <p role="status">Waiting for authorization… This code expires in five minutes.</p>
          </div>
        ) : (
          platform && (
            <div className="login-actions">
              <button className="primary" disabled={busy} onClick={() => void connect()}>
                {busy ? 'Connecting…' : 'Try connecting again'}
              </button>
            </div>
          )
        )}
      </section>
    </main>
  );
}
export function NodeApproval({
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
  const desktop = new URLSearchParams(location.search).get('node_flow') === 'desktop';
  const automatic = new URLSearchParams(location.search).get('node_flow') === 'redirect',
    started = useRef(false);
  useEffect(() => {
    if (automatic && !started.current) {
      started.current = true;
      void decide(true);
    }
  }, [automatic]);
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
        '/api/node-login/' + (allow ? (automatic ? 'complete' : 'approve') : 'deny'),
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
        if (desktop && new URLSearchParams(location.search).get('node_protocol') === '1') {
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
              'Your account is authorized. Use Open Cavalry below to return to the companion.',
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
  if (automatic)
    return (
      <main className="login-page">
        <header className="login-wordmark">
          <Brand />
        </header>
        <section className="login-card">
          <div className="login-heading">
            <h1>{error ? 'Could not open the app' : 'Opening Cavalry…'}</h1>
            <p>
              {error
                ? 'Check your account and try again.'
                : 'You are signed in. Returning to your Studio.'}
            </p>
          </div>
          {error && (
            <>
              <Toast message={error} onDismiss={() => setError('')} />
              <div className="login-actions">
                <button disabled={busy} onClick={() => void decide(true)}>
                  Try again
                </button>
                <button disabled={busy} onClick={onLogout}>
                  Use another account
                </button>
              </div>
            </>
          )}
        </section>
      </main>
    );
  return (
    <main className="login-page node-approval-page">
      <header className="login-wordmark">
        <Brand />
      </header>
      <section className="login-card node-approval-card" aria-labelledby="approval-title">
        <div className="approval-app">
          <span className="approval-app-icon">
            <I.Monitor />
          </span>
          <span>{desktop ? 'Cavalry Export' : 'Cavalry Node'}</span>
        </div>
        <div className="login-heading">
          <h1 id="approval-title">
            {appLink
              ? 'Return to your companion'
              : done === 'denied'
                ? 'Connection declined'
                : done
                  ? 'Authorization sent'
                  : desktop
                    ? 'Connect your companion'
                    : 'Connect your workspace'}
          </h1>
          <p>
            {appLink
              ? 'Your account is authorized. Confirm the browser prompt to open Cavalry Export.'
              : done === 'denied'
                ? 'This request was declined. You can close this tab or start a new request in Cavalry.'
                : done
                  ? 'Return to your Cavalry window to finish connecting.'
                  : desktop
                    ? 'Use your Cavalry account in the desktop companion.'
                    : 'Authorize this workspace with your Cavalry account.'}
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
                    {desktop ? 'Connect Cavalry Export' : 'Authorize this Node'}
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
              Once the companion is connected, this tab will return to Studio. If Cavalry did not
              open, use the button above.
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
