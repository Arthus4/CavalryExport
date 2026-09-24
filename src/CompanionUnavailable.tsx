import React from 'react';
import Toast from './Toast';
import Brand from './Brand';
import { disconnectLocalCompanion } from './localCompanion';
import { api } from './templates/Catalog';
import './auth.css';
export default function CompanionUnavailable({ message }: { message: string }) {
  const [busy, setBusy] = React.useState(false),
    [error, setError] = React.useState('');
  async function returnToLogin() {
    setBusy(true);
    setError('');
    try {
      await disconnectLocalCompanion();
      await api('/api/auth/logout', { method: 'POST' });
      location.assign('/');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not return to login. Try again.');
      setBusy(false);
    }
  }
  return (
    <main className="login-page">
      <header className="login-wordmark">
        <Brand />
      </header>
      <section className="login-card login-step" aria-labelledby="companion-unavailable-title">
        <div className="login-heading">
          <h1 id="companion-unavailable-title">Companion unavailable</h1>
          <p role="alert">{message}</p>
        </div>
        {error && <Toast message={error} onDismiss={() => setError('')} />}
        <div className="login-actions">
          <button className="primary" disabled={busy} onClick={() => location.reload()}>
            Reconnect
          </button>
          <button disabled={busy} onClick={() => void returnToLogin()}>
            {busy ? 'Returning…' : 'Return to login'}
          </button>
        </div>
      </section>
    </main>
  );
}
