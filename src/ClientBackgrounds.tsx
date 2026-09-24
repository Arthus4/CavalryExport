import Toast from './Toast';
import { useEffect, useState } from 'react';
import { api } from './templates/Catalog';
type Background = { id: string; name: string; size: number; createdAt: number };
export default function ClientBackgrounds({ clientEmail }: { clientEmail?: string }) {
  const [clients, setClients] = useState<string[]>([]),
    [client, setClient] = useState(clientEmail ?? ''),
    [files, setFiles] = useState<Background[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  useEffect(() => {
    if (clientEmail) return;
    void api<{ accounts: { email: string; status: string }[] }>('/api/auth/accounts')
      .then((r) => setClients(r.accounts.filter((a) => a.status === 'active').map((a) => a.email)))
      .catch((e) => setError(e.message));
  }, []);
  useEffect(() => {
    setFiles([]);
    if (!client) return;
    const controller = new AbortController();
    void api<{ backgrounds: Background[] }>(
      '/api/admin/backgrounds?client=' + encodeURIComponent(client),
      { signal: controller.signal },
    )
      .then((r) => setFiles(r.backgrounds))
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [client]);
  async function upload(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget,
      file = new FormData(form).get('file');
    if (!(file instanceof File) || !file.size || !client) return;
    setError('');
    if (file.size > 100_000_000) {
      setError('Maximum 100 MB per background.');
      return;
    }
    setBusy(true);
    try {
      const item = await api<Background>(
        '/api/admin/backgrounds?client=' +
          encodeURIComponent(client) +
          '&name=' +
          encodeURIComponent(file.name),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/octet-stream' },
          body: file,
        },
      );
      setFiles((v) => [...v.filter((f) => f.name !== item.name), item]);
      form.reset();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload failed.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="bots-panel">
      <h3>Internal backgrounds</h3>
      <p>
        Production videos stored per client. Only administrators can list or download these files;
        they never appear in the client’s media library.
      </p>
      {!clientEmail && (
        <label>
          Client
          <select
            value={client}
            disabled={busy}
            onChange={(e) => {
              setClient(e.target.value);
              setError('');
            }}
          >
            <option value="">Choose a client</option>
            {clients.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
      )}
      <form className="admin-invite" onSubmit={upload}>
        <label>
          Background video
          <input
            name="file"
            type="file"
            accept=".mp4,.mov,.webm"
            required
            disabled={busy || !client}
          />
        </label>
        <button disabled={busy || !client}>{busy ? 'Uploading…' : 'Store background'}</button>
      </form>
      {error && <Toast message={error} />}
      <div className="admin-table">
        <table>
          <thead>
            <tr>
              <th>File</th>
              <th>Size</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {files.map((f) => (
              <tr key={f.id}>
                <td>{f.name}</td>
                <td>{(f.size / 1_000_000).toFixed(1)} MB</td>
                <td>
                  <a
                    href={
                      '/api/admin/backgrounds?client=' + encodeURIComponent(client) + '&id=' + f.id
                    }
                  >
                    Download
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {client && !files.length && <p>No stored backgrounds.</p>}
      </div>
      <p className="admin-note">
        These videos sync to the client’s Template folder. Keep the filename used by the .cv scene.
        Uploading the same name replaces that resource on the next sync.
      </p>
    </section>
  );
}
