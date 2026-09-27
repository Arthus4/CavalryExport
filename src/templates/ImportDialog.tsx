import Toast from '../Toast';
import { useState, useRef, useEffect } from 'react';
import type { Composition } from '../editor/types';
import { api } from '../api';
import { composition, useCatalog, type PublicTemplate } from './Catalog';
import Dialog from './Dialog';
async function base64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1]);
    r.onerror = () => reject(new Error('Could not read the file.'));
    r.readAsDataURL(file);
  });
}
export default function ImportDialog({
  onClose,
  onImported,
  clientEmail,
  initialFile,
}: {
  initialFile?: File;
  clientEmail?: string;
  onClose: () => void;
  onImported: (c: Composition) => void;
}) {
  const { add } = useCatalog();
  const [file, setFile] = useState<File | null>(null),
    [assets, setAssets] = useState<File[]>([]),
    [name, setName] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const submitted = useRef(false);
  async function select(file: File | null) {
    setFile(file);
    setError('');
    if (!file) return;
    setName(file.name.replace(/\.[^.]+$/, ''));
    try {
      if (file.size > 20_000_000) throw new Error('Maximum 20 MB per scene.');
      const scene = JSON.parse(await file.text());
      if (scene.resourceType !== 'cavalry.scenefile' || !Array.isArray(scene.nodes))
        throw new Error('Invalid Cavalry .cv scene.');
    } catch (e) {
      setFile(null);
      setError(e instanceof Error ? e.message : 'Could not read the file.');
    }
  }
  useEffect(() => {
    if (initialFile) void select(initialFile);
  }, [initialFile]);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!file || submitted.current) return;
    submitted.current = true;
    setBusy(true);
    setError('');
    try {
      if (assets.reduce((sum, a) => sum + a.size, file.size) > 50_000_000)
        throw new Error('Maximum 50 MB including assets.');
      const body = {
        name,
        filename: file.name,
        source: await base64(file),
        duration: 1,
        inputs: [],
        assets: await Promise.all(
          assets.map(async (a) => ({
            filename: a.name,
            source: await base64(a),
          })),
        ),
      };
      const t = await api<PublicTemplate>(
        '/api/templates' + (clientEmail ? '?client=' + encodeURIComponent(clientEmail) : ''),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        },
      );
      onImported(clientEmail ? composition(t) : add(t));
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not import.');
    } finally {
      setBusy(false);
      submitted.current = false;
    }
  }
  return (
    <Dialog title="Import template" onClose={onClose} busy={busy}>
      <div className="import-layout">
        <div className="dialog-lead">
          <span>Motion library</span>
          <p>Replace the current template while keeping existing montage timelines intact.</p>
        </div>
        <form onSubmit={submit} className="template-form import-form">
          <section className="dialog-section" aria-labelledby="import-source-title">
            <div className="dialog-section-heading">
              <div>
                <h3 id="import-source-title">Template source</h3>
                <p>Choose the Cavalry scene and the name shown in Studio.</p>
              </div>
              <span>Required</span>
            </div>
            <label>
              Cavalry file (.cv)
              <input
                required={!file}
                type="file"
                accept=".cv,.cav"
                onChange={(e) => void select(e.target.files?.[0] || null)}
              />
            </label>
            {file && <p className="import-file-summary">{file.name}</p>}
            <label>
              Template name
              <input
                required
                value={name}
                maxLength={200}
                placeholder="Template name"
                onChange={(e) => setName(e.target.value)}
              />
            </label>
          </section>
          <section className="dialog-section" aria-labelledby="import-assets-title">
            <div className="dialog-section-heading">
              <div>
                <h3 id="import-assets-title">Assets</h3>
                <p>Add the images, fonts or data files used by the scene.</p>
              </div>
              <span>Optional</span>
            </div>
            <label>
              Supporting files
              <input
                type="file"
                multiple
                accept=".png,.jpg,.jpeg,.webp,.svg,.csv,.ttf,.otf,.woff,.woff2"
                onChange={(e) => setAssets(Array.from(e.target.files || []))}
              />
            </label>
            {assets.length > 0 && (
              <p className="import-file-summary">
                {assets.length} asset{assets.length > 1 ? 's' : ''} selected
              </p>
            )}
          </section>
          <div className="dialog-summary">
            <p>Folders and compositions are imported automatically.</p>
            <p>Exposed text remains editable in Properties.</p>
          </div>
          {error && <Toast message={error} />}
          <footer className="dialog-actions">
            <button type="button" disabled={busy} onClick={onClose}>
              Cancel
            </button>
            <button className="primary" disabled={busy || !file} type="submit">
              {busy ? 'Importing…' : 'Import template'}
            </button>
          </footer>
        </form>
      </div>
    </Dialog>
  );
}
