import { useEffect, useState } from 'react';
import { api } from './api';
import I from './editor/Icons';
import './desktop-download.css';

type Package = {
  platform: string;
  url: string;
  version: string;
  signed: boolean;
};

export default function DesktopDownload() {
  const [packages, setPackages] = useState<Package[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    void api<{ packages: Package[] }>('/api/distributions', { signal: controller.signal })
      .then((data) => setPackages(data.packages))
      .catch((e) => {
        if (!controller.signal.aborted)
          setError(e instanceof Error ? e.message : 'Could not load downloads.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [attempt]);
  const windows = packages.find((item) => item.platform === 'windows-app');
  return (
    <article className="desktop-download">
      <div className="desktop-download-heading">
        <span className="desktop-download-icon" aria-hidden="true">
          <I.Monitor />
        </span>
        <div>
          <h3>CavalryExport Desktop</h3>
          <p>
            Sync your cloud files with a local folder. Video exports are rendered on your server.
          </p>
        </div>
      </div>
      <div className="desktop-download-action">
        {loading ? (
          <p role="status">Loading download…</p>
        ) : error ? (
          <>
            <p role="alert">{error}</p>
            <button onClick={() => setAttempt((value) => value + 1)}>Try again</button>
          </>
        ) : windows ? (
          <>
            <a className="ui-button primary" href={windows.url} download>
              <I.Download />
              Download for Windows
            </a>
            <small>
              v{windows.version}
              {!windows.signed && ' · Unsigned beta'}
            </small>
          </>
        ) : (
          <p role="status">The Windows download is not available yet.</p>
        )}
      </div>
    </article>
  );
}
