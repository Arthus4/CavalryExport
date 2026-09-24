import DesktopLoading from './DesktopLoading';
import DesktopHome from './DesktopHome';
import CloudDesktopHome from './CloudDesktopHome';
import { startDesktopHost } from './remoteCompanion';
import { lazy, Suspense, useEffect, useState } from 'react';
import { CatalogProvider, api } from './templates/Catalog';
import Montages from './editor/Montages';
import { setProjectStorage } from './editor/projectStore';
import { DeploymentContext, type Deployment } from './DeploymentContext';
const Editor = lazy(() => import('./studio/Editor'));
const SelfHosted = lazy(() => import('./SelfHosted'));
export default function App() {
  const [deployment, setDeployment] = useState<Deployment | null>(null),
    [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    const refresh = () => {
      void api<Deployment>('/api/deployment')
        .then((d) => {
          if (!active) return;
          setProjectStorage(
            d.mode === 'node' || d.cloud
              ? 'node'
              : d.projectStorage === 'central'
                ? 'central'
                : 'local',
          );
          setDeployment(d);
          setError('');
          if (
            d.companion &&
            !d.cloud &&
            !d.browserCompanion &&
            !d.remoteCompanion &&
            d.projectStorage === 'central'
          )
            void startDesktopHost();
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
        {deployment.companion && !deployment.browserCompanion && !deployment.remoteCompanion ? (
          deployment.cloud ? (
            <CloudDesktopHome />
          ) : (
            <DesktopHome />
          )
        ) : deployment.mode === 'control-plane' ? (
          <SelfHosted />
        ) : (
          <CatalogProvider>
            <Montages>
              {(initial, onProjectChange, workspaceBar) => (
                <Suspense fallback={<div className="workspace-loading">Opening studio…</div>}>
                  <Editor
                    key={
                      initial.id +
                      ':' +
                      (initial.activeCompositionId || initial.id) +
                      ':' +
                      (initial.remoteRevision ?? '')
                    }
                    initial={initial}
                    onProjectChange={onProjectChange}
                    workspaceBar={workspaceBar}
                  />
                </Suspense>
              )}
            </Montages>
          </CatalogProvider>
        )}
      </Suspense>
    </DeploymentContext.Provider>
  );
}
