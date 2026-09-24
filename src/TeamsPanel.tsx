import Toast from './Toast';
import { useEffect, useState } from 'react';
import { api } from './templates/Catalog';
type Bot = { id: string; name: string; owner: string; revoked: boolean };
type Team = {
  id: string;
  name: string;
  owner: string;
  manager: string;
  members: string[];
  instructions: string;
};
type Request = {
  id: string;
  owner: string;
  title: string;
  brief: string;
  status: string;
  createdAt: number;
};
type Message = {
  id: string;
  teamId: string;
  name: string;
  text: string;
  createdAt: number;
};
export default function TeamsPanel({ clientEmail }: { clientEmail?: string }) {
  const [bots, setBots] = useState<Bot[]>([]),
    [teams, setTeams] = useState<Team[]>([]),
    [requests, setRequests] = useState<Request[]>([]),
    [messages, setMessages] = useState<Message[]>([]),
    [owner, setOwner] = useState(clientEmail ?? ''),
    [name, setName] = useState(''),
    [manager, setManager] = useState(''),
    [members, setMembers] = useState<string[]>([]),
    [instructions, setInstructions] = useState(
      'Receive client briefs from Slack. The manager assigns tasks, agents report progress, and the manager reviews the result before marking it done.',
    ),
    [editId, setEditId] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  async function load() {
    try {
      const [b, t] = await Promise.all([
        api<{ bots: Bot[] }>('/api/admin/bots'),
        api<{ teams: Team[]; requests: Request[]; messages: Message[] }>('/api/admin/teams'),
      ]);
      setBots(b.bots.filter((b) => !b.revoked && (!clientEmail || b.owner === clientEmail)));
      const visibleTeams = t.teams.filter((team) => !clientEmail || team.owner === clientEmail);
      setTeams(visibleTeams);
      setRequests(t.requests.filter((r) => !clientEmail || r.owner === clientEmail));
      setMessages(t.messages.filter((m) => visibleTeams.some((team) => team.id === m.teamId)));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load teams.');
    }
  }
  useEffect(() => {
    void load();
  }, []);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('/api/admin/teams', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editId || undefined,
          name,
          owner: clientEmail ?? owner,
          manager,
          members,
          instructions,
        }),
      });
      setEditId('');
      setName('');
      setManager('');
      setMembers([]);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save team.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="bots-panel">
      <h3>Agent teams</h3>
      <p>
        Assign a manager and specialist agents to each client. Their conversations and Slack
        requests remain isolated by client.
      </p>
      <form className="team-form" onSubmit={save}>
        <label>
          Team name
          <input required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        {!clientEmail && (
          <label>
            Client
            <select
              required
              value={owner}
              onChange={(e) => {
                setOwner(e.target.value);
                setMembers([]);
                setManager('');
              }}
            >
              <option value="">Choose a client</option>
              {[...new Set(bots.map((b) => b.owner))].map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
          </label>
        )}
        <fieldset>
          <legend>Members</legend>
          {bots
            .filter((b) => b.owner === owner)
            .map((b) => (
              <label key={b.id}>
                <input
                  type="checkbox"
                  checked={members.includes(b.id)}
                  onChange={(e) => {
                    setMembers((ids) =>
                      e.target.checked ? [...ids, b.id] : ids.filter((id) => id !== b.id),
                    );
                    if (manager === b.id) setManager('');
                  }}
                />
                {b.name}
              </label>
            ))}
        </fieldset>
        <label>
          Manager
          <select required value={manager} onChange={(e) => setManager(e.target.value)}>
            <option value="">Choose a manager</option>
            {bots
              .filter((b) => members.includes(b.id))
              .map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
          </select>
        </label>
        <label className="team-instructions">
          Team instructions
          <textarea
            required
            maxLength={4000}
            rows={4}
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
          />
        </label>
        <button disabled={busy}>{editId ? 'Save team' : 'Create team'}</button>
      </form>
      {error && <Toast message={error} />}
      <div className="team-grid">
        {teams.map((t) => (
          <article key={t.id}>
            <h4>{t.name}</h4>
            <p>{t.owner}</p>
            <p>Manager: {bots.find((b) => b.id === t.manager)?.name || 'Unavailable'}</p>
            <small>{t.members.length} agents</small>
            <button
              onClick={() => {
                setEditId(t.id);
                setName(t.name);
                setOwner(t.owner);
                setManager(t.manager);
                setMembers(t.members);
                setInstructions(t.instructions);
              }}
            >
              Edit
            </button>
            <details>
              <summary>Conversation</summary>
              {messages
                .filter((m) => m.teamId === t.id)
                .slice(-20)
                .map((m) => (
                  <p key={m.id}>
                    <strong>{m.name}</strong> · {new Date(m.createdAt).toLocaleString('en-GB')}
                    <br />
                    {m.text}
                  </p>
                ))}
            </details>
          </article>
        ))}
      </div>
      <h3>Client requests · Slack / Hermes</h3>
      <p>
        Requests can arrive while the studio is closed. Editing still requires an open studio with
        Hermes enabled.
      </p>
      <div className="admin-table">
        <table>
          <thead>
            <tr>
              <th>Request</th>
              <th>Client</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {requests.map((r) => (
              <tr key={r.id}>
                <td>
                  <strong>{r.title}</strong>
                  <details>
                    <summary>Brief</summary>
                    {r.brief}
                  </details>
                </td>
                <td>{r.owner}</td>
                <td>{r.status.split('_').join(' ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!requests.length && <p>No requests received yet.</p>}
      </div>
      <button onClick={() => void load()}>Refresh teams and requests</button>
      <p className="admin-note">
        This configures the studio side. Start your Hermes instances and connect their Slack
        gateways separately. The app does not launch agents or send Slack messages on its own.
      </p>
    </section>
  );
}
