import { api } from './templates/Catalog';
import { gather, serveChannel, peerFetch } from './peerTransport';
export type RemoteDevice = { id: string; name: string };
type Registry = { devices: RemoteDevice[]; iceServers: RTCIceServer[] };
const selectedKey = 'cavalry-remote-desktop';
const linkKey = 'cavalry-remote-link';
let activeLink: string | undefined;
function releaseLink() {
  const link = activeLink || sessionStorage.getItem(linkKey);
  activeLink = undefined;
  sessionStorage.removeItem(linkKey);
  if (link)
    void api('/api/desktop-links/connections/' + link, {
      method: 'DELETE',
      keepalive: true,
      signal: AbortSignal.timeout(5000),
    }).catch(() => {});
}
let peer: RTCPeerConnection | null = null,
  heartbeat: ReturnType<typeof setInterval> | undefined,
  hostStarting = false;
export const remoteSelected = () => sessionStorage.getItem(selectedKey);
export const remoteOnline = () => peer?.connectionState === 'connected';
export const listRemoteDesktops = (signal?: AbortSignal) =>
  api<Registry>('/api/desktop-links', {
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(10000)])
      : AbortSignal.timeout(10000),
    cache: 'no-store',
  });
const post = <T>(path: string, data: unknown) =>
  api<T>('/api/desktop-links' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
export async function startDesktopHost() {
  if (hostStarting) return;
  hostStarting = true;
  const peers = new Map<string, RTCPeerConnection>();
  let checking = false;
  try {
    let previous;
    try {
      previous = JSON.parse(sessionStorage.getItem('cavalry-host-registration') || 'null');
    } catch {}
    const host = await post<{
      id: string;
      key: string;
      iceServers: RTCIceServer[];
    }>('/register', {
      name: 'Cavalry Export',
      ...(previous ? { previous } : {}),
    });
    sessionStorage.setItem(
      'cavalry-host-registration',
      JSON.stringify({ id: host.id, key: host.key }),
    );
    const accept = async (id: string, offer: RTCSessionDescriptionInit) => {
      const pc = new RTCPeerConnection({ iceServers: host.iceServers });
      peers.set(id, pc);
      let count = 0;
      pc.ondatachannel = ({ channel }) => {
        if (channel.label === 'control') return;
        if (++count > 12) {
          channel.close();
          return;
        }
        channel.addEventListener('close', () => count--);
        serveChannel(channel);
      };
      try {
        await pc.setRemoteDescription(offer);
        await pc.setLocalDescription(await pc.createAnswer());
        await post('/' + host.id + '/answer', {
          key: host.key,
          id,
          answer: await gather(pc),
        });
      } catch {
        pc.close();
        peers.delete(id);
      }
    };
    const tick = async () => {
      if (checking) return;
      checking = true;
      try {
        const data = await post<{
          offers: { id: string; offer: RTCSessionDescriptionInit }[];
          active: string[];
        }>('/' + host.id + '/heartbeat', { key: host.key });
        for (const [id, pc] of peers)
          if (!data.active.includes(id)) {
            pc.close();
            peers.delete(id);
          }
        for (const offer of data.offers)
          if (!peers.has(offer.id)) void accept(offer.id, offer.offer);
      } catch {
        clearInterval(timer);
        for (const pc of peers.values()) pc.close();
        hostStarting = false;
        setTimeout(() => void startDesktopHost(), 10000);
      } finally {
        checking = false;
      }
    };
    const timer = setInterval(() => void tick(), 3000);
    void tick();
  } catch {
    hostStarting = false;
    setTimeout(() => void startDesktopHost(), 10000);
  }
}
export async function connectRemoteDesktop(device: string) {
  clearInterval(heartbeat);
  peer?.close();
  releaseLink();
  const registry = await listRemoteDesktops();
  if (!registry.devices.some((d) => d.id === device))
    throw Error('This computer is offline. Leave Cavalry Export open and signed in.');
  const pc = new RTCPeerConnection({ iceServers: registry.iceServers });
  peer = pc;
  pc.createDataChannel('control');
  let link: string | undefined;
  try {
    await pc.setLocalDescription(await pc.createOffer());
    const offer = await gather(pc);
    link = (await post<{ id: string }>('/connect', { device, offer })).id;
    const deadline = Date.now() + 30000;
    let answered = false;
    while (Date.now() < deadline) {
      const data = await api<{ answer: RTCSessionDescriptionInit | null }>(
        '/api/desktop-links/connections/' + link,
      );
      if (data.answer && !answered) {
        await pc.setRemoteDescription(data.answer);
        answered = true;
      }
      if (pc.connectionState === 'connected') break;
      if (pc.connectionState === 'failed')
        throw Error('Direct connection blocked by this network. No media relay is enabled.');
      await new Promise((done) => setTimeout(done, 500));
    }
    if (pc.connectionState !== 'connected')
      throw Error(
        'Could not establish a direct connection. Check both networks and keep the home PC awake.',
      );
    activeLink = link;
    sessionStorage.setItem(linkKey, link);
    heartbeat = setInterval(
      () =>
        void api('/api/desktop-links/connections/' + link).catch(() => {
          clearInterval(heartbeat);
          pc.close();
        }),
      10000,
    );
    sessionStorage.setItem(selectedKey, device);
  } catch (e) {
    pc.close();
    if (link)
      void api('/api/desktop-links/connections/' + link, {
        method: 'DELETE',
      }).catch(() => {});
    throw e;
  }
}
export async function disconnectRemoteDesktop() {
  sessionStorage.removeItem(selectedKey);
  clearInterval(heartbeat);
  peer?.close();
  peer = null;
  releaseLink();
}
navigator.serviceWorker?.addEventListener('message', (event) => {
  if (event.data?.type !== 'cavalry-peer-fetch' || !event.ports[0]) return;
  const port = event.ports[0],
    data = event.data;
  void (async () => {
    if (!peer) throw Error('Reconnect your home computer.');
    if (data.path === '/api/deployment') {
      port.postMessage({
        status: 200,
        headers: { 'Content-Type': 'application/json' },
        text: JSON.stringify({
          mode: 'node',
          desktop: true,
          companion: true,
          remoteCompanion: true,
          projectStorage: 'central',
        }),
      });
      return;
    }
    const response = await peerFetch(peer, data.path, data.method, data.headers, data.body);
    const body = response.body;
    port.postMessage(
      {
        status: response.status,
        headers: Object.fromEntries(response.headers),
        body,
      },
      body ? [body] : [],
    );
  })().catch((e) => port.postMessage({ error: e.message || 'Desktop disconnected.' }));
});
