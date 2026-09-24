import { EmptyState } from './UI';
import Toast from './Toast';
import { useEffect, useState } from 'react';
import { api } from './templates/Catalog';

type Bot = {
  id: string;
  name: string;
  owner: string;
  permission: 'read' | 'edit';
  revoked: boolean;
  connected: boolean;
  lastSeen: number | null;
};
export default function BotsPanel({
  selfService = false,
  clientEmail,
  hermes = false,
}: {
  selfService?: boolean;
  clientEmail?: string;
  hermes?: boolean;
}) {
  const endpoint = selfService ? '/api/account/bots' : '/api/admin/bots';
  const [bots, setBots] = useState<Bot[]>([]),
    [users, setUsers] = useState<string[]>([]),
    [name, setName] = useState(hermes ? 'My Hermes' : ''),
    [owner, setOwner] = useState(clientEmail ?? '');
  const [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(''),
    [config, setConfig] = useState(''),
    [copied, setCopied] = useState(false),
    [creating, setCreating] = useState(false),
    [revoking, setRevoking] = useState<Bot | null>(null);
  async function load() {
    setLoading(true);
    setError('');
    try {
      const [a, b] = await Promise.all([
        selfService || clientEmail
          ? Promise.resolve({ accounts: [] })
          : api<{ accounts: { email: string; status: string }[] }>('/api/auth/accounts'),
        api<{ bots: Bot[] }>(endpoint),
      ]);
      setUsers(a.accounts.filter((u) => u.status === 'active').map((u) => u.email));
      setBots(b.bots.filter((bot) => !clientEmail || bot.owner === clientEmail));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load connections.');
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    setCopied(false);
    try {
      const { token } = await api<{ token: string }>(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create',
          name,
          owner: clientEmail ?? owner,
          permission: 'edit',
        }),
      });
      const deployment = await api<{
        cloud?: boolean;
        companion?: boolean;
        localOrigin?: string;
      }>('/api/deployment');
      const mcpOrigin =
        deployment.companion && !deployment.cloud
          ? deployment.localOrigin || 'http://127.0.0.1:47831'
          : location.origin;
      setConfig(
        'mcp_servers:\n  cavalry:\n    url: ' +
          mcpOrigin +
          '/api/hermes/mcp\n    headers:\n      Authorization: Bearer ' +
          token +
          '\n    timeout: 20\n',
      );
      setName('');
      setCreating(false);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create connection.');
    } finally {
      setBusy(false);
    }
  }
  async function revoke(id: string) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await api(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'revoke', id }),
      });
      setRevoking(null);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not revoke connection.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="bots-panel">
      <div className="settings-section-heading settings-heading-actions">
        <div>
          <h3>{hermes ? 'Hermes' : 'Assistant connections'}</h3>
        </div>
        <button
          className="primary"
          disabled={busy || loading || !!config || creating}
          onClick={() => setCreating(true)}
        >
          {hermes ? 'Connect Hermes' : 'Connect an assistant'}
        </button>
      </div>
      {error && <Toast message={error} />}
      {creating && (
        <form className="settings-form" onSubmit={create}>
          <label>
            Connection name
            <input
              required
              maxLength={60}
              disabled={busy}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Studio assistant"
            />
          </label>
          {!selfService && !clientEmail && (
            <label>
              Account
              <select
                required
                disabled={busy}
                value={owner}
                onChange={(e) => setOwner(e.target.value)}
              >
                <option value="">Choose an account</option>
                {users.map((u) => (
                  <option key={u}>{u}</option>
                ))}
              </select>
            </label>
          )}
          <p className="admin-note">
            A private configuration will be shown once. Keep it in your assistant configuration.
          </p>
          <div className="settings-actions">
            <button className="primary" disabled={busy}>
              {busy ? 'Creating…' : 'Create connection'}
            </button>
            <button type="button" disabled={busy} onClick={() => setCreating(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}
      {config && (
        <div className="admin-link">
          <strong>Connection created · save this private configuration</strong>
          <p>
            This key is shown only once. Copy it before leaving this page; never include it in a
            message or a URL.
          </p>
          <textarea aria-label="Private MCP configuration" readOnly rows={8} value={config} />
          <div className="settings-actions">
            <button
              onClick={() =>
                void navigator.clipboard
                  .writeText(config)
                  .then(() => setCopied(true))
                  .catch(() => setError('Copy the configuration manually from the field.'))
              }
            >
              {copied ? 'Copied' : 'Copy configuration'}
            </button>
            <button onClick={() => setConfig('')}>Hide configuration</button>
          </div>
        </div>
      )}
      <div className="assistant-list">
        {bots.map((bot) => (
          <div className="assistant-row" key={bot.id}>
            <div className="assistant-identity">
              <strong>{bot.name}</strong>
              {!selfService && !clientEmail && <small>{bot.owner}</small>}
              <small>{bot.permission === 'edit' ? 'Read, edit & export' : 'Read only'}</small>
            </div>
            <span
              className="assistant-status"
              title={
                bot.lastSeen
                  ? 'Last call: ' + new Date(bot.lastSeen).toLocaleString('en-GB')
                  : 'No calls since startup'
              }
            >
              {bot.revoked ? 'Revoked' : bot.connected ? 'Studio available' : 'Studio closed'}
            </span>
            {!bot.revoked && (
              <button className="danger" disabled={busy} onClick={() => setRevoking(bot)}>
                Revoke
              </button>
            )}
          </div>
        ))}
        {loading ? (
          <p role="status">Loading connections…</p>
        ) : (
          !error &&
          !bots.length && (
            <EmptyState
              className="admin-empty"
              title="No assistants connected"
              description="Connect Hermes to get started."
            />
          )
        )}
      </div>
      {revoking && (
        <div className="admin-confirm" role="group" aria-label="Confirm connection revocation">
          <strong>Revoke {revoking.name}?</strong>
          <p>This assistant will lose access. A new connection is required to reconnect it.</p>
          <div className="settings-actions">
            <button className="danger" disabled={busy} onClick={() => void revoke(revoking.id)}>
              Revoke connection
            </button>
            <button disabled={busy} onClick={() => setRevoking(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      <div className="settings-actions">
        <button disabled={busy || loading} onClick={() => void load()}>
          Refresh
        </button>
      </div>
      <details className="settings-disclosure">
        <summary>Setup instructions</summary>
        <div className="settings-help">
          <p>
            Run Hermes separately and add the private configuration to its MCP settings. Configure
            your provider and model in Hermes.
          </p>
          <p>
            To edit a montage, open the client project and enable Hermes in the studio. “Studio
            available” refers to the editor, not proof that an assistant process is running.
          </p>
          <p>
            For exports with the studio closed, synchronize the sequence from Export video first.
            Hermes can then use list_sequences, export_sequence and export_status. Download the
            protected MP4 using the bot’s authorization header.
          </p>
          <p>
            For teams, start with team_status. A Slack brief can be saved with submit_request and a
            stable Slack message ID as requestKey. Configure the messaging gateway in Hermes; this
            application does not send Slack messages.
          </p>
        </div>
      </details>
    </section>
  );
}
