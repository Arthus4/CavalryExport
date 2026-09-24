import Toast from './Toast';
import { PageHeading, EmptyState } from './UI';
import { WorkspaceTopbar } from './editor/ProjectBar';
import { useEffect, useRef, useState } from 'react';
import { api } from './templates/Catalog';
import ClientTemplates from './ClientTemplates';
import ClientBackgrounds from './ClientBackgrounds';
import BotsPanel from './BotsPanel';
import TeamsPanel from './TeamsPanel';
import SettingsNavigation from './SettingsNavigation';
import I from './editor/Icons';
import './admin.css';

type Account = {
  email: string;
  owner: boolean;
  status: 'active' | 'pending' | 'expired' | 'revoked';
  sessions: number;
  expires?: number;
};
type ClientSection = 'templates' | 'assets' | 'assistants' | 'access' | 'teams';
const labels = {
  active: 'Active',
  pending: 'Invitation pending',
  expired: 'Invitation expired',
  revoked: 'Access revoked',
};
const sections = [
  { id: 'templates', label: 'Templates' },
  { id: 'assets', label: 'Assets' },
  { id: 'assistants', label: 'Assistants' },
  { id: 'access', label: 'Access' },
] as const;
const teamSection = { id: 'teams', label: 'Teams & requests' } as const;

export default function AdminDashboard({
  onClose,
  initialClient,
  initialSection = 'templates',
  initialInviteOpen = false,
}: {
  onClose: () => void;
  initialClient?: string;
  initialSection?: ClientSection;
  initialInviteOpen?: boolean;
}) {
  const [accounts, setAccounts] = useState<Account[]>([]),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const [search, setSearch] = useState(''),
    [filter, setFilter] = useState('all'),
    [selectedEmail, setSelectedEmail] = useState<string | null>(initialClient ?? null);
  const [section, setSection] = useState<ClientSection>(initialSection),
    [visited, setVisited] = useState<ClientSection[]>(initialClient ? [initialSection] : []),
    [showTeams, setShowTeams] = useState(initialSection === 'teams');
  const [inviteOpen, setInviteOpen] = useState(initialInviteOpen),
    [email, setEmail] = useState(''),
    [link, setLink] = useState(''),
    [recipient, setRecipient] = useState(''),
    [copied, setCopied] = useState(false);
  const [confirm, setConfirm] = useState<'reset' | 'revoke' | null>(null);
  const shell = useRef<HTMLDivElement>(null),
    heading = useRef<HTMLHeadingElement>(null),
    inviteInput = useRef<HTMLInputElement>(null);
  const selected = accounts.find((a) => a.email === selectedEmail),
    owner = accounts.find((a) => a.owner);
  const clients = accounts.filter((a) => !a.owner);
  const visible = clients.filter(
    (a) =>
      a.email.includes(search.trim().toLowerCase()) && (filter === 'all' || a.status === filter),
  );
  const active = clients.filter((a) => a.status === 'active').length,
    pending = clients.filter((a) => a.status === 'pending').length;
  async function refresh() {
    setLoading(true);
    setError('');
    try {
      setAccounts((await api<{ accounts: Account[] }>('/api/auth/accounts')).accounts);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load accounts.');
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void refresh();
  }, []);
  useEffect(() => {
    shell.current?.scrollTo({ top: 0 });
    heading.current?.focus();
  }, [selectedEmail]);
  useEffect(() => {
    if (inviteOpen) inviteInput.current?.focus();
  }, [inviteOpen]);
  function openClient(account: Account) {
    const first = account.status === 'active' ? 'templates' : 'access';
    setSelectedEmail(account.email);
    setSection(first);
    setVisited([first]);
    setShowTeams(false);
    setConfirm(null);
    setLink('');
    setInviteOpen(false);
  }
  function directory() {
    setSelectedEmail(null);
    setConfirm(null);
    setLink('');
  }
  function navigate(next: ClientSection) {
    setSection(next);
    setVisited((previous) => (previous.includes(next) ? previous : [...previous, next]));
    setConfirm(null);
  }
  async function change(target: string, action: 'invite' | 'reset' | 'revoke') {
    if (busy) return;
    setBusy(true);
    setError('');
    setLink('');
    setCopied(false);
    try {
      if (action === 'revoke')
        await api('/api/auth/revoke', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: target }),
        });
      else {
        const result = await api<{ token: string }>('/api/auth/invite', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: target, reset: action === 'reset' }),
        });
        setLink(location.origin + '/#activate=' + result.token);
        setRecipient(target);
        setEmail('');
        setInviteOpen(false);
      }
      setConfirm(null);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Action failed.');
    } finally {
      setBusy(false);
    }
  }
  const badge = (account: Account) => (
    <span className={'admin-badge ' + account.status}>{labels[account.status]}</span>
  );
  return (
    <div className="admin-shell" ref={shell}>
      <WorkspaceTopbar onHome={onClose} title="Administration">
        <nav aria-label="Administration navigation">
          <span>Administration</span>
          <span aria-hidden="true">/</span>
          <button disabled={busy} onClick={directory} aria-current={!selected ? 'page' : undefined}>
            Clients
          </button>
          {selected && (
            <>
              <span aria-hidden="true">/</span>
              <span aria-current="page">{selected.email}</span>
            </>
          )}
        </nav>
      </WorkspaceTopbar>
      <main className="ui-page admin-page">
        <PageHeading
          title={selected ? selected.email : 'Clients'}
          headingProps={{ ref: heading, tabIndex: -1 }}
          description={
            selected
              ? selected.owner
                ? 'Your studio workspace and protected owner account.'
                : 'Templates, resources, assistants and access for this client.'
              : 'Manage client workspaces and invitations.'
          }
        >
          <div className="admin-header-actions">
            <button
              onClick={() => void refresh()}
              disabled={loading || busy}
              aria-label="Refresh accounts"
            >
              {loading ? 'Refreshing…' : 'Refresh'}
            </button>
            {!selected && (
              <button
                className="primary"
                disabled={busy || loading}
                onClick={() => {
                  setInviteOpen(true);
                  inviteInput.current?.focus();
                }}
              >
                <I.Plus /> Invite client
              </button>
            )}
          </div>
        </PageHeading>
        <div className="admin-dashboard">
          {error && <Toast message={error} />}
          {link && (
            <div className="admin-link" role="status">
              <strong>Invitation ready for {recipient}</strong>
              <p>
                Share this private link yourself. It expires after 24 hours and can be used once.
              </p>
              <div>
                <input aria-label="Private activation link" readOnly value={link} />
                <button
                  onClick={() =>
                    void navigator.clipboard
                      .writeText(link)
                      .then(() => setCopied(true))
                      .catch(() => setError('Copy the link manually from the field.'))
                  }
                >
                  {copied ? 'Copied' : 'Copy link'}
                </button>
                <button onClick={() => setLink('')}>Hide</button>
              </div>
            </div>
          )}
          {!selected ? (
            <>
              <div className="client-counts" aria-label="Client summary">
                <span>
                  <strong>{loading ? '—' : clients.length}</strong> clients
                </span>
                <span>
                  <strong>{loading ? '—' : active}</strong> active
                </span>
                <span>
                  <strong>{loading ? '—' : pending}</strong> invitations pending
                </span>
              </div>
              {inviteOpen && (
                <form
                  className="settings-form client-invite-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void change(email.trim().toLowerCase(), 'invite');
                  }}
                >
                  <label>
                    Client email
                    <input
                      ref={inviteInput}
                      type="email"
                      required
                      maxLength={254}
                      autoComplete="email"
                      placeholder="client@company.com"
                      value={email}
                      disabled={busy}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </label>
                  <p className="admin-note">
                    Create a private activation link to share with your client.
                  </p>
                  <div className="settings-actions">
                    <button className="primary" disabled={busy}>
                      Create invitation
                    </button>
                    <button type="button" disabled={busy} onClick={() => setInviteOpen(false)}>
                      Cancel
                    </button>
                  </div>
                </form>
              )}
              <div className="admin-filters">
                <input
                  type="search"
                  aria-label="Search clients"
                  placeholder="Search clients by email…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                <select
                  aria-label="Filter clients"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                >
                  <option value="all">All statuses</option>
                  {Object.entries(labels).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="admin-table">
                <table>
                  <thead>
                    <tr>
                      <th>Client</th>
                      <th>Status</th>
                      <th>Valid sessions</th>
                      <th>
                        <span className="sr-only">Open workspace</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((account) => (
                      <tr
                        key={account.email}
                        className="admin-clickable-row"
                        aria-disabled={busy || undefined}
                        onClick={(e) => {
                          if (!busy && !(e.target as HTMLElement).closest('button,a'))
                            openClient(account);
                        }}
                      >
                        <td>
                          <div className="account-identity">
                            <span className="account-avatar" aria-hidden="true">
                              {account.email.slice(0, 2).toUpperCase()}
                            </span>
                            <button
                              className="admin-client-link"
                              disabled={busy}
                              onClick={() => openClient(account)}
                            >
                              {account.email}
                            </button>
                          </div>
                        </td>
                        <td>
                          {badge(account)}
                          {account.status === 'pending' && account.expires && (
                            <small>
                              Expires {new Date(account.expires).toLocaleString('en-GB')}
                            </small>
                          )}
                        </td>
                        <td>{account.sessions}</td>
                        <td>
                          <button
                            disabled={busy}
                            aria-label={'Manage ' + account.email}
                            onClick={() => openClient(account)}
                          >
                            Manage →
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {loading ? (
                  <p role="status">Loading clients…</p>
                ) : (
                  !error &&
                  !visible.length && (
                    <EmptyState
                      className="admin-empty"
                      title={clients.length ? 'No matching clients' : 'Invite your first client'}
                      description={
                        clients.length
                          ? 'Try another search or change the status filter.'
                          : 'Give a client access to their own templates and assistant connections.'
                      }
                    >
                      {!clients.length && (
                        <button className="primary" onClick={() => setInviteOpen(true)}>
                          Invite client
                        </button>
                      )}
                    </EmptyState>
                  )
                )}
              </div>
              <p className="admin-note">
                Valid sessions indicate signed-in sessions, not whether clients are currently
                online.
              </p>
              {owner && (
                <section className="settings-owner">
                  <div>
                    <h2>Studio owner</h2>
                    <p>{owner.email}</p>
                  </div>
                  <span>Protected account</span>
                  <button disabled={busy} onClick={() => openClient(owner)}>
                    Manage workspace
                  </button>
                </section>
              )}
            </>
          ) : (
            <>
              <div className="client-identity-status">
                {badge(selected)}
                {selected.owner && <span>Studio owner</span>}
              </div>
              <SettingsNavigation
                items={showTeams ? [...sections, teamSection] : sections}
                value={section}
                onChange={navigate}
                label="Client sections"
                disabled={busy}
              />
              <div className="settings-content" key={selected.email}>
                {selected.status === 'active' ? (
                  <>
                    <section hidden={section !== 'templates'} aria-label="Templates">
                      {visited.includes('templates') && (
                        <ClientTemplates clientEmail={selected.email} />
                      )}
                    </section>
                    <section hidden={section !== 'assets'} aria-label="Assets">
                      {visited.includes('assets') && (
                        <ClientBackgrounds clientEmail={selected.email} />
                      )}
                    </section>
                    <section hidden={section !== 'assistants'} aria-label="Assistants">
                      {visited.includes('assistants') && <BotsPanel clientEmail={selected.email} />}
                      <div className="settings-team-link">
                        <div>
                          <h3>Working with several assistants?</h3>
                          <p>Organize teams and follow their client requests.</p>
                        </div>
                        <button
                          onClick={() => {
                            setShowTeams(true);
                            navigate('teams');
                          }}
                        >
                          Teams & requests →
                        </button>
                      </div>
                    </section>
                    <section hidden={section !== 'teams'} aria-label="Teams and requests">
                      {visited.includes('teams') && <TeamsPanel clientEmail={selected.email} />}
                    </section>
                  </>
                ) : (
                  section !== 'access' && (
                    <EmptyState
                      className="admin-empty"
                      title="Workspace access is inactive"
                      description="Activate this account before configuring its templates, resources or assistants."
                    >
                      <button onClick={() => navigate('access')}>Manage access</button>
                    </EmptyState>
                  )
                )}
                <section hidden={section !== 'access'} aria-label="Access">
                  <div className="settings-section-heading">
                    <h2>Account access</h2>
                    <p>Manage invitations and sign-in access for {selected.email}.</p>
                  </div>
                  <dl className="settings-access-details">
                    <div>
                      <dt>Status</dt>
                      <dd>{labels[selected.status]}</dd>
                    </div>
                    <div>
                      <dt>Valid sessions</dt>
                      <dd>{selected.sessions}</dd>
                    </div>
                    {selected.status === 'pending' && selected.expires && (
                      <div>
                        <dt>Invitation expires</dt>
                        <dd>{new Date(selected.expires).toLocaleString('en-GB')}</dd>
                      </div>
                    )}
                  </dl>
                  {selected.owner ? (
                    <p className="admin-note">
                      The studio owner account is protected. Manage your profile and password in My
                      account.
                    </p>
                  ) : (
                    <>
                      <div className="settings-security-row">
                        <div>
                          <h3>
                            {selected.status === 'active' ? 'Reset sign-in access' : 'Invitation'}
                          </h3>
                          <p>
                            {selected.status === 'active'
                              ? 'Replace the password and authenticator through a new activation link. Existing sessions and assistant keys will be invalidated.'
                              : 'Generate a new private link for this client to activate their account.'}
                          </p>
                        </div>
                        <button
                          disabled={busy}
                          onClick={() =>
                            selected.status === 'active'
                              ? setConfirm('reset')
                              : void change(selected.email, 'invite')
                          }
                        >
                          {selected.status === 'active' ? 'Reset access' : 'Create invitation'}
                        </button>
                      </div>
                      {selected.status !== 'revoked' && (
                        <div className="settings-security-row">
                          <div>
                            <h3>Revoke access</h3>
                            <p>
                              Sign this client out and disable their access, including assistant
                              connections.
                            </p>
                          </div>
                          <button
                            className="danger"
                            disabled={busy}
                            onClick={() => setConfirm('revoke')}
                          >
                            Revoke access
                          </button>
                        </div>
                      )}
                      {confirm && (
                        <div
                          className="admin-confirm"
                          role="group"
                          aria-label="Confirm access change"
                        >
                          <strong>
                            {confirm === 'revoke' ? 'Revoke' : 'Reset'} access for {selected.email}?
                          </strong>
                          <p>
                            {confirm === 'revoke'
                              ? 'The client will lose access and their assistant connections will stop working.'
                              : 'The password, authenticator, sessions and existing assistant keys will be invalidated. Share the new activation link privately.'}
                          </p>
                          <div className="settings-actions">
                            <button
                              className="danger"
                              disabled={busy}
                              onClick={() => void change(selected.email, confirm)}
                            >
                              Confirm {confirm}
                            </button>
                            <button disabled={busy} onClick={() => setConfirm(null)}>
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </section>
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
