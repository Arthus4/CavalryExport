import {
  remoteSelected,
  connectRemoteDesktop,
  disconnectRemoteDesktop,
  remoteOnline,
} from './remoteCompanion';
const key = 'cavalry-local-workspace';
const local = 'http://127.0.0.1:47831';
let connection: { url: string; token: string } | null = null;
let discovering: Promise<boolean> | null = null;
// Workers can be stopped while idle; restore routing from this tab's memory.
navigator.serviceWorker?.addEventListener('message', (event) => {
  if (event.data?.type === 'cavalry-restore')
    void configure(remoteSelected() ? 'remote' : usingLocalCompanion() ? 'local' : 'hosted').catch(
      () => {},
    );
});
export const usingLocalCompanion = () => sessionStorage.getItem(key) === 'true';
const localFetch = (url: string, options: RequestInit = {}) =>
  fetch(url, {
    ...options,
    credentials: 'omit',
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(10000),
  });
async function configure(mode: 'hosted' | 'local' | 'remote') {
  const worker = navigator.serviceWorker.controller;
  if (!worker) throw Error('Reload the page to connect to the desktop app.');
  await new Promise<void>((resolve, reject) => {
    const channel = new MessageChannel(),
      timer = setTimeout(() => {
        channel.port1.close();
        reject(Error('Could not connect the local workspace.'));
      }, 10000);
    channel.port1.onmessage = () => {
      clearTimeout(timer);
      channel.port1.close();
      resolve();
    };
    worker.postMessage({ type: 'cavalry-connection', mode, ...connection }, [channel.port2]);
  });
}
export async function probeLocalCompanion() {
  let response: Response;
  try {
    response = await localFetch(local + '/api/desktop/presence');
  } catch {
    throw Error(
      'Cannot reach Cavalry Export. Open the latest version and allow local network access in your browser.',
    );
  }
  if (!response.ok || (await response.json()).protocol !== 1)
    throw Error('Open the latest Cavalry Export, sign in, then try again.');
}
export async function connectLocalCompanion() {
  await disconnectRemoteDesktop();
  await probeLocalCompanion();
  const grant = await fetch('/api/node-login/browser-token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  });
  if (!grant.ok) throw Error('Sign in again on the website.');
  const { token } = await grant.json();
  const response = await localFetch(local + '/api/desktop/connect', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  });
  const data = await response.json();
  if (!response.ok) throw Error(data.error || 'Could not connect to the desktop app.');
  connection = { url: local, token: data.token };
  if (!('serviceWorker' in navigator))
    throw Error('This browser does not support local workspaces. Use the desktop app.');
  await navigator.serviceWorker.register('/local-companion-sw.js');
  await navigator.serviceWorker.ready;
  if (!navigator.serviceWorker.controller)
    await new Promise<void>((resolve, reject) => {
      const changed = () => {
        clearTimeout(timer);
        navigator.serviceWorker.removeEventListener('controllerchange', changed);
        resolve();
      };
      const timer = setTimeout(() => {
        navigator.serviceWorker.removeEventListener('controllerchange', changed);
        reject(Error('Reload to finish connecting.'));
      }, 10000);
      navigator.serviceWorker.addEventListener('controllerchange', changed);
    });
  await configure('local');
  sessionStorage.setItem(key, 'true');
}
export async function initializeLocalCompanion() {
  // This unproxied endpoint lets an upgraded site retire legacy per-tab local routing.
  try {
    const response = await fetch('/api/platform', {
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
    if (response.ok && (await response.json()).cloud) {
      await disconnectRemoteDesktop();
      sessionStorage.removeItem(key);
      connection = null;
      if (navigator.serviceWorker?.controller) await configure('hosted');
      return;
    }
  } catch {
    /* Legacy platforms continue using their existing connection. */
  }
  if (remoteSelected()) {
    await connectRemoteDesktop(remoteSelected()!);
    await configure('remote');
  } else if (usingLocalCompanion()) await connectLocalCompanion();
  else if (navigator.serviceWorker?.controller) await configure('hosted');
}
export function connectAvailableLocalCompanion() {
  if (remoteSelected() || sessionStorage.getItem(key) === 'false') return Promise.resolve(false);
  // Share discovery across mounted panels and React's development effect replay.
  if (!discovering)
    discovering = connectLocalCompanion()
      .then(() => {
        window.dispatchEvent(new Event('cavalry-connection-changed'));
        return true;
      })
      .catch(() => false)
      .finally(() => {
        discovering = null;
      });
  return discovering;
}
export async function localCompanionStatus() {
  if (remoteSelected()) {
    await configure('remote');
    return remoteOnline();
  }
  if (!connection) return false;
  const response = await localFetch(connection.url + '/api/desktop/status', {
    headers: { Authorization: 'Bearer ' + connection.token },
  });
  if (!response.ok) return false;
  // Restore the per-tab route if the browser restarted its idle service worker.
  await configure('local');
  return true;
}
export async function disconnectLocalCompanion(manual = true) {
  await disconnectRemoteDesktop();
  if (manual) sessionStorage.setItem(key, 'false');
  else sessionStorage.removeItem(key);
  connection = null;
  if (navigator.serviceWorker?.controller) await configure('hosted');
}
export async function downloadLocal(event: React.MouseEvent<HTMLAnchorElement>) {
  if (!usingLocalCompanion() && !remoteSelected()) return;
  event.preventDefault();
  const target = event.currentTarget;
  try {
    const response = await fetch(target.href);
    if (!response.ok)
      throw Error('The local download is unavailable. Check that Cavalry Export is connected.');
    const url = URL.createObjectURL(await response.blob()),
      link = document.createElement('a');
    link.href = url;
    link.download = target.download || 'Cavalry-export';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (e) {
    window.alert(e instanceof Error ? e.message : 'Download unavailable.');
  }
}

export async function useRemoteDesktop(id: string) {
  await connectRemoteDesktop(id);
  await navigator.serviceWorker.register('/local-companion-sw.js');
  await navigator.serviceWorker.ready;
  if (!navigator.serviceWorker.controller)
    await new Promise<void>((resolve, reject) => {
      const listener = () => {
        clearTimeout(timer);
        navigator.serviceWorker.removeEventListener('controllerchange', listener);
        resolve();
      };
      const timer = setTimeout(() => {
        navigator.serviceWorker.removeEventListener('controllerchange', listener);
        reject(Error('Reload to activate the desktop connection.'));
      }, 10000);
      navigator.serviceWorker.addEventListener('controllerchange', listener);
    });
  await configure('remote');
  sessionStorage.removeItem(key);
}
