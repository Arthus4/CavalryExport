import { randomUUID, randomBytes } from 'node:crypto';
import { body, send, origin, object, id, text, HttpError } from './byoc/http.mjs';
// Ephemeral signaling only. No media, filesystem paths or request payloads.
export function desktopSignaling({
  auth,
  now = Date.now,
  stun = process.env.CAVALRY_STUN_URLS ?? 'stun:stun.cloudflare.com:3478',
}) {
  const devices = new Map(),
    links = new Map();
  const iceServers = stun
    .split(',')
    .map((s) => s.trim())
    .filter((s) => /^stuns?:[a-zA-Z0-9.-]+(?::\d+)?$/.test(s))
    .slice(0, 3)
    .map((urls) => ({ urls }));
  const alive = (d) =>
    d && d.seen > now() - 20000 && auth.user({ headers: { cookie: d.cookie } }) === d.owner;
  const sdp = (v, type) => {
    object(v, ['type', 'sdp']);
    if (
      v.type !== type ||
      typeof v.sdp !== 'string' ||
      v.sdp.length > 64000 ||
      !v.sdp.startsWith('v=0')
    )
      throw new HttpError(400, 'Invalid connection description.');
    return v;
  };
  return async (req, res, path) => {
    if (!path.startsWith('/api/desktop-links')) return false;
    try {
      const owner = auth.user(req);
      if (!owner) throw new HttpError(401, 'Sign in required.');
      if (req.method !== 'GET') origin(req);
      for (const [key, d] of devices) if (!alive(d)) devices.delete(key);
      for (const [key, l] of links)
        if (
          !devices.has(l.device) ||
          l.expires <= now() ||
          auth.user({ headers: { cookie: l.cookie } }) !== l.owner
        )
          links.delete(key);
      if (path === '/api/desktop-links' && req.method === 'GET') {
        send(res, 200, {
          devices: [...devices.values()]
            .filter((d) => d.owner === owner)
            .map(({ id, name }) => ({ id, name })),
          iceServers,
        });
        return true;
      }
      if (path === '/api/desktop-links/register' && req.method === 'POST') {
        const b = await body(req, 1024);
        object(b, ['name', 'previous']);
        if (b.previous) {
          object(b.previous, ['id', 'key']);
          const previous = devices.get(b.previous.id);
          if (previous && previous.owner === owner && previous.key === b.previous.key) {
            previous.seen = now();
            previous.cookie = req.headers.cookie;
            for (const [key, l] of links) if (l.device === previous.id) links.delete(key);
            send(res, 200, { id: previous.id, key: previous.key, iceServers });
            return true;
          }
        }
        if (
          [...devices.values()].filter((d) => d.owner === owner).length >= 10 ||
          devices.size >= 1000
        )
          throw new HttpError(429, 'Too many desktop connections.');
        const d = {
          id: randomUUID(),
          key: randomBytes(32).toString('hex'),
          owner,
          cookie: req.headers.cookie,
          name: text(b.name, 60),
          seen: now(),
        };
        devices.set(d.id, d);
        send(res, 200, { id: d.id, key: d.key, iceServers });
        return true;
      }
      const beat = path.match(/^\/api\/desktop-links\/([a-f0-9-]{36})\/(heartbeat|answer)$/);
      if (beat && req.method === 'POST') {
        const b = await body(req, 66000),
          d = devices.get(beat[1]);
        if (!d || d.owner !== owner || b.key !== d.key)
          throw new HttpError(404, 'Desktop unavailable.');
        d.seen = now();
        if (beat[2] === 'heartbeat') {
          object(b, ['key']);
          send(res, 200, {
            offers: [...links.values()]
              .filter((l) => l.device === d.id && !l.answer)
              .map((l) => ({ id: l.id, offer: l.offer })),
            active: [...links.values()].filter((l) => l.device === d.id).map((l) => l.id),
          });
          return true;
        }
        object(b, ['key', 'id', 'answer']);
        const l = links.get(b.id);
        if (!l || l.device !== d.id || l.owner !== owner)
          throw new HttpError(404, 'Connection expired.');
        if (l.answer) throw new HttpError(409, 'Connection already answered.');
        l.answer = sdp(b.answer, 'answer');
        send(res, 200, { ok: true });
        return true;
      }
      if (path === '/api/desktop-links/connect' && req.method === 'POST') {
        const b = await body(req, 66000);
        object(b, ['device', 'offer']);
        const d = devices.get(b.device);
        if (!d || d.owner !== owner) throw new HttpError(404, 'Desktop is offline.');
        if ([...links.values()].filter((l) => l.device === d.id).length >= 4)
          throw new HttpError(429, 'Four connections are already active.');
        const l = {
          id: randomUUID(),
          device: d.id,
          owner,
          cookie: req.headers.cookie,
          offer: sdp(b.offer, 'offer'),
          expires: now() + 45000,
        };
        links.set(l.id, l);
        send(res, 200, { id: l.id });
        return true;
      }
      const poll = path.match(/^\/api\/desktop-links\/connections\/([a-f0-9-]{36})$/);
      if (poll && id(poll[1])) {
        const l = links.get(poll[1]);
        if (!l || l.owner !== owner || l.cookie !== req.headers.cookie)
          throw new HttpError(404, 'Connection expired.');
        if (req.method === 'GET') {
          l.expires = now() + 45000;
          send(res, 200, { answer: l.answer ?? null });
          return true;
        }
        if (req.method === 'DELETE') {
          links.delete(l.id);
          send(res, 200, { ok: true });
          return true;
        }
      }
      throw new HttpError(404, 'Route not found.');
    } catch (e) {
      send(res, e.status || 400, {
        error: e.status ? e.message : 'Could not connect Desktop.',
      });
      return true;
    }
  };
}
