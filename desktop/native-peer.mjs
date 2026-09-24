import { RTCPeerConnection } from 'node-datachannel/polyfill';
import { gather, serveChannel } from '../src/peerTransport.ts';
export async function nativePeerHost({ centralFetch, localRequest, onStatus = () => {} }) {
  let closed = false,
    checking = false,
    host = null;
  const peers = new Map();
  const post = async (path, data) => {
    const r = await centralFetch('/api/desktop-links' + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!r.ok) throw Error('Desktop connection unavailable.');
    return r.json();
  };
  async function accept(id, offer) {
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
      serveChannel(channel, { origin: 'http://127.0.0.1', requestFetch: localRequest });
    };
    try {
      await pc.setRemoteDescription(offer);
      await pc.setLocalDescription(await pc.createAnswer());
      if (!closed)
        await post('/' + host.id + '/answer', { key: host.key, id, answer: await gather(pc) });
    } catch {
      pc.close();
      peers.delete(id);
    }
  }
  async function tick() {
    if (closed || checking) return;
    checking = true;
    try {
      if (!host) host = await post('/register', { name: 'Cavalry Desktop' });
      const data = await post('/' + host.id + '/heartbeat', { key: host.key });
      if (closed) return;
      for (const [id, pc] of peers)
        if (!data.active.includes(id)) {
          pc.close();
          peers.delete(id);
        }
      for (const offer of data.offers) if (!peers.has(offer.id)) void accept(offer.id, offer.offer);
      onStatus(true);
    } catch {
      for (const pc of peers.values()) pc.close();
      peers.clear();
      host = null;
      onStatus(false);
    } finally {
      checking = false;
    }
  }
  const timer = setInterval(() => void tick(), 3000);
  void tick();
  return {
    close() {
      closed = true;
      clearInterval(timer);
      for (const pc of peers.values()) pc.close();
      peers.clear();
    },
  };
}
