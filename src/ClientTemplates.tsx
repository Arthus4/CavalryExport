import Toast from './Toast';
import { useEffect, useState } from 'react';
import { api } from './api';
import ImportDialog from './templates/ImportDialog';
type Client = { email: string; status: string };
type Version = {
  account: string;
  name: string;
  versionDate: number | null;
  count: number;
};
export default function ClientTemplates({ clientEmail }: { clientEmail?: string }) {
  const [clients, setClients] = useState<Client[]>([]),
    [versions, setVersions] = useState<Version[]>([]),
    [target, setTarget] = useState(''),
    [error, setError] = useState('');
  async function load() {
    try {
      const [a, b] = await Promise.all([
        api<{ accounts: Client[] }>('/api/auth/accounts'),
        api<{ templates: Version[] }>('/api/admin/templates'),
      ]);
      setClients(
        a.accounts.filter(
          (c) => c.status === 'active' && (!clientEmail || c.email === clientEmail),
        ),
      );
      setVersions(b.templates);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load template versions.');
    }
  }
  useEffect(() => {
    void load();
  }, []);
  return (
    <section className="admin-panel">
      <h3>Templates</h3>
      <p>
        Upload a Cavalry file and its assets to replace this client’s library. Other clients keep
        their current templates. CavalryExport Desktop synchronizes this library to its Template
        folder.
      </p>
      {error && <Toast message={error} />}
      <div className="admin-table">
        <table>
          <thead>
            <tr>
              <th>Client</th>
              <th>Template</th>
              <th>Version</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {clients.map((c) => {
              const version = versions.find((v) => v.account === c.email);
              return (
                <tr key={c.email}>
                  <td>{c.email}</td>
                  <td>
                    {version?.name || 'No template'}
                    <small>{version?.count ?? 0} compositions</small>
                  </td>
                  <td>
                    {version?.versionDate
                      ? new Date(version.versionDate).toLocaleString('en-GB')
                      : '—'}
                  </td>
                  <td>
                    <button onClick={() => setTarget(c.email)}>
                      {version ? 'Replace library' : 'Upload library'}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {target && (
        <ImportDialog
          clientEmail={target}
          onClose={() => setTarget('')}
          onImported={() => void load()}
        />
      )}
    </section>
  );
}
