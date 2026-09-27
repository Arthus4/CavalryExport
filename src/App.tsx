import DesktopLoading from './DesktopLoading';
import CloudDesktopHome from './CloudDesktopHome';
import { Suspense, useEffect, useState } from 'react';
import { api } from './api';
import { CatalogProvider } from './templates/Catalog';
import Montages from './editor/Montages';
import { DeploymentContext, type Deployment } from './DeploymentContext';
import Editor from './studio/Editor';
export default function App() {
  const [deployment, setDeployment] = useState<Deployment | null>(null),
    [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    const refresh = () => {
      void api<Deployment>('/api/deployment')
        .then((d) => {
          if (!active) return;
          setDeployment(d);
          setError('');
        })
        .catch(() => {
          if (active) setError('Could not check the storage mode. Reload to retry.');
        });
    };
    refresh();
    window.addEventListener('focus', refresh);
    window.addEventListener('cavalry-connection-changed', refresh);
    return () => {
      active = false;
      window.removeEventListener('focus', refresh);
      window.removeEventListener('cavalry-connection-changed', refresh);
    };
  }, []);
  if (!deployment && /\bElectron\//.test(navigator.userAgent))
    return <DesktopLoading message={error || 'Connecting to Cavalry…'} error={!!error} />;
  if (!deployment)
    return (
      <div className="workspace-loading" role={error ? 'alert' : 'status'}>
        {error || 'Opening workspace…'}
      </div>
    );
  return (
    <DeploymentContext.Provider value={deployment}>
      <Suspense fallback={<div className="workspace-loading">Opening workspace…</div>}>
        {deployment.companion && deployment.cloud ? (
          <CloudDesktopHome />
        ) : (
          <CatalogProvider>
            <Montages>
              {(initial, onProjectChange, workspaceBar, active, batch) => (
                <Editor
                  key={initial.id + ':' + (initial.remoteRevision ?? '')}
                  batch={batch}
                  initial={initial}
                  active={active}
                  onProjectChange={onProjectChange}
                  workspaceBar={workspaceBar}
                />
              )}
            </Montages>
          </CatalogProvider>
        )}
      </Suspense>
    </DeploymentContext.Provider>
  );
}
