import { WorkspaceBack, PageHeading } from './UI';
import { WorkspaceTopbar } from './editor/ProjectBar';
import { lazy, Suspense, useEffect, useState } from 'react';
import { api } from './templates/Catalog';
import AssistantConnections from './AssistantConnections';
import SettingsNavigation from './SettingsNavigation';
import './admin.css';
const DesktopDownload = lazy(() => import('./DesktopDownload'));

type Profile = {
  central?: boolean;
  platform?: string;
  email: string;
  name: string;
  company: string;
  provider: string;
  model: string;
};
type Section = 'profile' | 'security' | 'assistant' | 'self-hosted';
type Feedback = { error?: string; message?: string };
const sections = [
  { id: 'profile', label: 'Profile' },
  { id: 'security', label: 'Security' },
  { id: 'assistant', label: 'Assistants' },
  { id: 'self-hosted', label: 'Desktop app' },
] as const;

export default function AccountSettings({
  onClose,
  initialSection,
}: {
  onClose: () => void;
  initialSection?: Section;
}) {
  const [section, setSection] = useState<Section>(
      initialSection ??
        (new URLSearchParams(location.search).get('account') === 'assistant'
          ? 'assistant'
          : 'profile'),
    ),
    [assistantVisited, setAssistantVisited] = useState(
      initialSection === 'assistant' ||
        new URLSearchParams(location.search).get('account') === 'assistant',
    ),
    [hostingVisited, setHostingVisited] = useState(initialSection === 'self-hosted');
  const [profile, setProfile] = useState<Profile | null>(null),
    [draft, setDraft] = useState({
      name: '',
      company: '',
      provider: '',
      model: '',
    });
  const [editing, setEditing] = useState<'name' | 'company' | null>(null);
  const [loading, setLoading] = useState(true),
    [loadError, setLoadError] = useState(''),
    [busy, setBusy] = useState(false),
    [passwordOpen, setPasswordOpen] = useState(false);
  const [feedback, setFeedback] = useState<Record<'profile' | 'model' | 'security', Feedback>>({
    profile: {},
    model: {},
    security: {},
  });
  const report = (key: keyof typeof feedback, value: Feedback) =>
    setFeedback((previous) => ({ ...previous, [key]: value }));
  async function load() {
    setLoading(true);
    setLoadError('');
    try {
      const data = await api<Profile>('/api/auth/profile');
      setProfile(data);
      setDraft(data);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'Could not load your account.');
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  function navigate(next: Section) {
    setSection(next);
    if (next === 'assistant') setAssistantVisited(true);
    if (next === 'self-hosted') setHostingVisited(true);
  }
  async function save(e: React.FormEvent, key: 'profile' | 'model') {
    e.preventDefault();
    if (!profile || busy) return;
    setBusy(true);
    report(key, {});
    const body =
      key === 'profile'
        ? { name: draft.name, company: draft.company }
        : { provider: draft.provider, model: draft.model };
    const next = { ...profile, ...body };
    try {
      await api('/api/auth/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      setProfile(next);
      if (key === 'profile') setEditing(null);
      report(key, {
        message:
          key === 'profile'
            ? 'Profile saved.'
            : 'Preference saved. Apply the configuration in your Hermes instance.',
      });
    } catch (e) {
      report(key, { error: e instanceof Error ? e.message : 'Could not save.' });
    } finally {
      setBusy(false);
    }
  }
  async function password(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget,
      data = new FormData(form);
    report('security', {});
    if (data.get('password') !== data.get('confirmation')) {
      report('security', { error: 'Passwords do not match.' });
      return;
    }
    setBusy(true);
    try {
      await api('/api/auth/password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentPassword: data.get('currentPassword'),
          password: data.get('password'),
          code: data.get('code'),
        }),
      });
      form.reset();
      setPasswordOpen(false);
      report('security', {
        message:
          'Password updated. Other browser sessions have been signed out. Your Hermes keys are unchanged.',
      });
    } catch (e) {
      report('security', {
        error: e instanceof Error ? e.message : 'Could not change password.',
      });
    } finally {
      setBusy(false);
    }
  }
  const notice = (key: keyof typeof feedback) => (
    <>
      {feedback[key].error && (
        <p className="admin-error" role="alert">
          {feedback[key].error}
        </p>
      )}
      {feedback[key].message && (
        <p className="settings-success" role="status">
          {feedback[key].message}
        </p>
      )}
    </>
  );
  return (
    <div className="admin-shell account-shell">
      <WorkspaceTopbar onHome={onClose} />
      <main className="ui-page admin-page account-page">
        <aside className="account-sidebar">
          <div className="account-sidebar-intro">
            <strong>Account settings</strong>
          </div>

          <SettingsNavigation
            items={sections}
            value={section}
            onChange={navigate}
            label="Account sections"
            vertical
            disabled={busy}
          />
          <WorkspaceBack onClick={onClose} disabled={busy} />
        </aside>
        <div className="account-main">
          <PageHeading
            title={
              section === 'profile'
                ? 'Your profile'
                : sections.find((item) => item.id === section)?.label
            }
            description={
              section === 'profile'
                ? 'Manage and update your account information across Cavalry.'
                : section === 'assistant'
                  ? 'Connect Hermes to your workspace.'
                  : undefined
            }
          />
          <div className="admin-dashboard">
            {loading ? (
              <p role="status">Loading account…</p>
            ) : loadError ? (
              <div>
                <p className="admin-error" role="alert">
                  {loadError}
                </p>
                <button onClick={() => void load()}>Try again</button>
              </div>
            ) : (
              profile && (
                <div className="account-layout">
                  <div className="settings-content">
                    {profile.central && (
                      <p className="admin-note">
                        Your account is managed centrally.{' '}
                        <a href={profile.platform + '/?account=1'} target="_blank" rel="noreferrer">
                          Open my platform account
                        </a>
                      </p>
                    )}
                    <section hidden={section !== 'self-hosted'} aria-label="Desktop app">
                      <div className="settings-section-heading">
                        <h2>Download Cavalry</h2>
                        <p>Install the desktop app and sign in with your Cavalry account.</p>
                      </div>
                      {hostingVisited && (
                        <Suspense fallback={<p role="status">Loading download…</p>}>
                          <DesktopDownload />
                        </Suspense>
                      )}
                    </section>
                    <section hidden={section !== 'profile'} aria-label="Profile">
                      <form
                        className="account-profile-panel"
                        onSubmit={(e) => void save(e, 'profile')}
                      >
                        <div className="account-profile-identity">
                          <span className="account-profile-avatar" aria-hidden="true">
                            {(profile.name || profile.email).slice(0, 1).toUpperCase()}
                          </span>
                          <div>
                            <strong>{profile.name || 'Your account'}</strong>
                            <p>{profile.email}</p>
                          </div>
                        </div>
                        {(['name', 'company'] as const).map((field) => (
                          <div className="account-profile-row" key={field}>
                            <div>
                              <label htmlFor={'profile-' + field}>
                                {field === 'name' ? 'Name' : 'Company'}
                              </label>
                              {editing === field ? (
                                <input
                                  id={'profile-' + field}
                                  autoComplete={field === 'name' ? 'name' : 'organization'}
                                  maxLength={field === 'name' ? 100 : 160}
                                  disabled={busy || profile.central}
                                  value={draft[field]}
                                  onChange={(e) => setDraft({ ...draft, [field]: e.target.value })}
                                />
                              ) : (
                                <p>{profile[field] || 'Not set'}</p>
                              )}
                            </div>
                            <button
                              type="button"
                              disabled={busy || profile.central || editing === field}
                              onClick={() => setEditing(field)}
                            >
                              Edit
                            </button>
                          </div>
                        ))}
                        <div className="account-profile-row">
                          <div>
                            <strong>Sign-in email</strong>
                            <p>{profile.email}</p>
                          </div>
                        </div>
                        <p className="admin-note" id="account-email-note">
                          Contact the studio owner to change your sign-in email.
                        </p>
                        {notice('profile')}
                        {editing && (
                          <div className="settings-actions">
                            <button className="primary" disabled={busy || profile.central}>
                              Save profile
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => {
                                setDraft(profile);
                                setEditing(null);
                              }}
                            >
                              Cancel
                            </button>
                          </div>
                        )}
                      </form>
                    </section>
                    <section hidden={section !== 'security'} aria-label="Security">
                      <div className="settings-section-heading">
                        <h2>Security</h2>
                        <p>Your password and authenticator protect access to the studio.</p>
                      </div>
                      <div className="settings-security-row">
                        <div>
                          <h3>Password</h3>
                          <p>Use at least 12 characters and a password unique to this account.</p>
                        </div>
                        {!profile.central && !passwordOpen && (
                          <button
                            onClick={() => {
                              report('security', {});
                              setPasswordOpen(true);
                            }}
                          >
                            Change password
                          </button>
                        )}
                      </div>
                      {passwordOpen && (
                        <form className="settings-form" onSubmit={password}>
                          <label>
                            Current password
                            <input
                              name="currentPassword"
                              type="password"
                              autoComplete="current-password"
                              maxLength={128}
                              required
                              disabled={busy}
                            />
                          </label>
                          <label>
                            New password
                            <input
                              name="password"
                              type="password"
                              autoComplete="new-password"
                              minLength={12}
                              maxLength={128}
                              required
                              disabled={busy}
                            />
                          </label>
                          <label>
                            Confirm new password
                            <input
                              name="confirmation"
                              type="password"
                              autoComplete="new-password"
                              minLength={12}
                              maxLength={128}
                              required
                              disabled={busy}
                            />
                          </label>
                          <label>
                            Authenticator code
                            <input
                              name="code"
                              inputMode="numeric"
                              autoComplete="one-time-code"
                              pattern="[0-9]{6}"
                              maxLength={6}
                              required
                              disabled={busy}
                            />
                          </label>
                          <p className="admin-note">
                            Other browser sessions will be signed out. Your assistant connections
                            remain valid.
                          </p>
                          <div className="settings-actions">
                            <button className="primary" disabled={busy}>
                              Update password
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => {
                                setPasswordOpen(false);
                                report('security', {});
                              }}
                            >
                              Cancel
                            </button>
                          </div>
                        </form>
                      )}
                      {notice('security')}
                      <div className="settings-security-row">
                        <div>
                          <h3>Authenticator</h3>
                          <p>
                            A six-digit code is required at sign-in. Contact the studio owner if you
                            need to replace your authenticator.
                          </p>
                        </div>
                      </div>
                    </section>
                    <section hidden={section !== 'assistant'} aria-label="Assistant">
                      {assistantVisited && <AssistantConnections />}
                    </section>
                  </div>
                </div>
              )
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
