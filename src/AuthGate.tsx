import SignInFields from './SignInFields';
import Toast from './Toast';
import Brand from './Brand';
import SecurityCode from './SecurityCode';
import DesktopLoading from './DesktopLoading';
import { AccountContext } from './AccountContext';
import './auth.css';
import { useEffect, useRef, useState, lazy, Suspense, type ReactNode } from 'react';
import { api } from './templates/Catalog';
import { setProjectScope } from './editor/projectStore';
import I from './editor/Icons';
import { CentralSignIn, NodeApproval } from './CentralSignIn';
import {
  usingLocalCompanion,
  connectLocalCompanion,
  disconnectLocalCompanion,
} from './localCompanion';
const AccountSettings = lazy(() => import('./AccountSettings'));
const AdminDashboard = lazy(() => import('./AdminDashboard'));
export default function AuthGate({ children }: { children: ReactNode }) {
  const submitting = useRef(false);
  const [central, setCentral] = useState<{ platform: string | null } | null>(null);
  const nodeCode = new URLSearchParams(location.search).get('node_login');
  const [user, setUser] = useState<string | null>(null),
    [owner, setOwner] = useState(false),
    [loading, setLoading] = useState(true),
    [configured, setConfigured] = useState(true),
    [email, setEmail] = useState(''),
    [password, setPassword] = useState(''),
    [confirmation, setConfirmation] = useState(''),
    [code, setCode] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [step, setStep] = useState(0);
  const [login, setLogin] = useState(false),
    [settings, setSettings] = useState(() => new URLSearchParams(location.search).has('account')),
    [showPassword, setShowPassword] = useState(false);
  const [token, setToken] = useState(
    () => new URLSearchParams(location.hash.slice(1)).get('activate') || '',
  );
  const [setup, setSetup] = useState<{
      email: string;
      secret: string;
      qr: string;
    } | null>(null),
    [manage, setManage] = useState(false);
  const accept = (data: { email: string | null; owner?: boolean }) => {
    setProjectScope(data.email ? (data.owner ? 'legacy' : data.email) : 'locked');
    setUser(data.email);
    setOwner(!!data.email && !!data.owner);
    if (data.email) setLogin(false);
  };
  useEffect(() => {
    if (token) {
      history.replaceState(null, '', location.pathname + location.search);
      void api<{ email: string; secret: string; qr: string }>('/api/auth/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      })
        .then((data) => {
          setSetup(data);
          setEmail(data.email);
        })
        .catch((e) => setError(e.message))
        .finally(() => setLoading(false));
    } else
      void api<{
        email: string | null;
        owner: boolean;
        configured: boolean;
        central?: boolean;
        platform?: string | null;
      }>('/api/auth/session')
        .then((data) => {
          setCentral(data.central ? { platform: data.platform ?? null } : null);
          accept(data);
          setConfigured(data.configured);
        })
        .catch(() => {
          setProjectScope('locked');
          setUser(null);
          setOwner(false);
          setError('The server is unavailable. Please try signing in again.');
        })
        .finally(() => setLoading(false));
  }, [token]);
  useEffect(() => {
    const expired = () => {
      setProjectScope('locked');
      setOwner(false);
      setLogin(true);
      setUser(null);
      setPassword('');
      setConfirmation('');
      setCode('');
      setStep(0);
      setManage(false);
      setSettings(false);
      setError('Your session expired. Please sign in again.');
    };
    window.addEventListener('auth-expired', expired);
    return () => window.removeEventListener('auth-expired', expired);
  }, []);
  useEffect(() => {
    if (!user) return;
    let cancelled = false,
      running = false;
    const check = async () => {
      if (running) return;
      running = true;
      try {
        const current = await api<{ email: string | null }>('/api/auth/session');
        if (!cancelled && current.email !== user) window.dispatchEvent(new Event('auth-expired'));
      } catch {
        /* A temporary network failure is not proof that the session was revoked. */
      } finally {
        running = false;
      }
    };
    const focus = () => void check(),
      visible = () => {
        if (!document.hidden) void check();
      };
    const timer = setInterval(() => void check(), 30000);
    window.addEventListener('focus', focus);
    document.addEventListener('visibilitychange', visible);
    return () => {
      cancelled = true;
      clearInterval(timer);
      window.removeEventListener('focus', focus);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [user]);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError('');
    setShowPassword(false);
    if (step === 0) {
      if (token && password !== confirmation) {
        setError('Passwords do not match.');
        return;
      }
      setStep(1);
      return;
    }
    await verify(code);
  }
  async function verify(value: string) {
    if (submitting.current || !/^[0-9]{6}$/.test(value)) return;
    submitting.current = true;
    setBusy(true);
    setError('');
    try {
      const account = await api<{ email: string | null; owner?: boolean }>(
        '/api/auth/' + (token ? 'activate' : 'verify'),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password, code: value, token }),
        },
      );
      if (usingLocalCompanion()) await connectLocalCompanion();
      accept(account);
      setCode('');
      setPassword('');
      setConfirmation('');
      setSetup(null);
      setToken('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not sign in.');
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  function changeCode(value: string) {
    const next = value.replace(/\D/g, '').slice(0, 6);
    setCode(next);
    if (next.length === 6 && next !== code) void verify(next);
  }
  async function logout() {
    try {
      await api('/api/auth/logout', { method: 'POST' });
      setProjectScope('locked');
      setLogin(true);
      setUser(null);
      setOwner(false);
      setPassword('');
      setConfirmation('');
      setCode('');
      setStep(0);
      setManage(false);
      setSettings(false);
      setError('');
      if (usingLocalCompanion()) {
        await disconnectLocalCompanion(false);
        location.assign('/');
      }
    } catch {
      setError('Could not sign out. Try again.');
    }
  }

  if (loading && /\bElectron\//.test(navigator.userAgent)) return <DesktopLoading />;
  if (!loading && central && (!user || login)) return <CentralSignIn platform={central.platform} />;
  if (!loading && !central && user && nodeCode && /^[A-F0-9]{12}$/.test(nodeCode))
    return <NodeApproval code={nodeCode} email={user} onLogout={() => void logout()} />;
  if (!loading && !token && user && !login)
    return (
      <AccountContext.Provider
        value={{
          owner,
          email: user,
          settings: () => {
            setSettings(true);
            setManage(false);
          },
          admin: () => {
            setSettings(false);
            setManage(true);
            setError('');
          },
          login: () => setLogin(true),
          logout: () => void logout(),
        }}
      >
        {settings ? (
          <Suspense fallback={<div className="workspace-loading">Opening account…</div>}>
            <AccountSettings onClose={() => setSettings(false)} />
          </Suspense>
        ) : owner && manage ? (
          <Suspense fallback={<div className="workspace-loading">Opening administration…</div>}>
            <AdminDashboard onClose={() => setManage(false)} />
          </Suspense>
        ) : (
          <div key={user} className="authenticated-app">
            {children}
          </div>
        )}
        {error && <Toast message={error} onDismiss={() => setError('')} />}
      </AccountContext.Provider>
    );
  const title = step === 0 ? (token ? 'Create your account' : 'Sign in') : 'Security check';
  const changeEmail = () => {
    setStep(0);
    setCode('');
    setShowPassword(false);
    setError('');
  };
  return (
    <main className="login-page">
      <header className="login-wordmark">
        <Brand />
      </header>
      <section className="login-card" aria-label={token ? 'Activate your account' : 'Sign in'}>
        {loading ? (
          <div className="login-state" role="status">
            <span className="login-spinner" aria-hidden="true" />
            <p>Checking your access…</p>
          </div>
        ) : !configured ? (
          <div className="login-state">
            <h1>Almost ready</h1>
            <p>Ask the studio owner to complete account setup.</p>
          </div>
        ) : token && !setup ? (
          <div className="login-state">
            <h1>Link unavailable</h1>
            <p>Ask your studio owner for a new activation link.</p>
            <button
              type="button"
              onClick={() => {
                setToken('');
                setSetup(null);
                changeEmail();
              }}
            >
              Back to sign in
            </button>
          </div>
        ) : (
          <form key={step} className="login-step" onSubmit={submit} aria-busy={busy}>
            <header className="login-heading">
              <h1>{title}</h1>
              {step === 1 && <p>Enter the 6-digit code from your authenticator.</p>}
            </header>
            {step > 0 && (
              <div className="login-identity">
                <span title={email}>{email}</span>
                <button type="button" disabled={busy} onClick={changeEmail}>
                  Edit
                </button>
              </div>
            )}
            <fieldset disabled={busy} className="login-fields">
              {step === 0 ? (
                <>
                  <SignInFields
                    email={email}
                    password={password}
                    showPassword={showPassword}
                    activation={!!token}
                    onEmail={setEmail}
                    onPassword={setPassword}
                    onTogglePassword={() => setShowPassword((value) => !value)}
                  />
                  {token && (
                    <label>
                      <span className="sr-only">Confirm password</span>
                      <input
                        name="confirmation"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        maxLength={128}
                        placeholder="Enter it again"
                        required
                        value={confirmation}
                        onChange={(e) => setConfirmation(e.target.value)}
                      />
                    </label>
                  )}
                </>
              ) : (
                <>
                  {setup && (
                    <div className="login-enrollment">
                      <img
                        className="auth-qr"
                        src={setup.qr}
                        alt="Scan with your authenticator app"
                      />
                      <details>
                        <summary>Can’t scan the code?</summary>
                        <p>Enter this key in your authenticator.</p>
                        <code>{setup.secret}</code>
                      </details>
                    </div>
                  )}
                  <SecurityCode value={code} onChange={changeCode} />
                </>
              )}
            </fieldset>
            {error && <Toast message={error} onDismiss={() => setError('')} />}
            <div className="login-actions">
              <button className="primary" disabled={busy} type="submit">
                {busy ? (
                  <>
                    <span className="login-spinner" aria-hidden="true" />
                    Signing you in…
                  </>
                ) : (
                  <>
                    <span>{step === 0 ? 'Continue' : token ? 'Activate account' : 'Sign in'}</span>
                    <I.LogIn />
                  </>
                )}
              </button>
            </div>
          </form>
        )}
        {(loading || !configured || (token && !setup)) && error && (
          <Toast message={error} onDismiss={() => setError('')} />
        )}
        <footer className="login-help">
          <details>
            <summary>Need help signing in?</summary>
            <p>First visit or lost access? Ask your studio owner for an activation link.</p>
          </details>
        </footer>
      </section>
    </main>
  );
}
