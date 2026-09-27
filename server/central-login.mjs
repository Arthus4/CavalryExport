import { randomBytes } from 'node:crypto';
import { body, send, origin, hash, HttpError } from './http.mjs';
const secret = () => randomBytes(32).toString('hex');
function loopbackReturn(value) {
  const u = new URL(value);
  if (
    u.protocol !== 'http:' ||
    !['127.0.0.1', 'localhost'].includes(u.hostname) ||
    u.username ||
    u.password ||
    u.pathname !== '/' ||
    u.search ||
    u.hash
  )
    throw new HttpError(400, 'A local application callback is required.');
  return u.origin;
}
export function authOrigin(value) {
  const u = new URL(value);
  if (
    u.username ||
    u.password ||
    u.search ||
    u.hash ||
    u.pathname !== '/' ||
    (u.protocol !== 'https:' &&
      !(u.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(u.hostname)))
  )
    throw Error('Use an HTTPS platform origin (HTTP loopback is allowed for development).');
  return u.origin;
}
// First-party device authorization, not a general OAuth provider.
export function centralLogin({ auth, now = Date.now }) {
  const pending = new Map(),
    grants = new Map(),
    rates = new Map();
  const active = (g) =>
    g &&
    g.expires > now() &&
    auth.user({ headers: { cookie: g.cookie } }) === g.email &&
    auth.accountVersion(g.email) === g.version;
  const handler = async (req, res, path) => {
    if (!path.startsWith('/api/node-login/')) return false;
    try {
      for (const [k, v] of pending) if (v.expires <= now()) pending.delete(k);
      for (const [k, v] of grants) if (!active(v)) grants.delete(k);
      for (const [k, v] of rates) if (v.expires <= now()) rates.delete(k);
      if (path === '/api/node-login/me' || path === '/api/node-login/revoke') {
        const token = /^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization || '')?.[1],
          g = token && grants.get(hash(token));
        if (!active(g))
          throw new HttpError(401, 'Authorization expired. Sign in again on the platform.');
        if (path.endsWith('/revoke') && req.method === 'POST') {
          grants.delete(hash(token));
          send(res, 200, { ok: true });
          return true;
        }
        if (path.endsWith('/me') && req.method === 'GET') {
          send(res, 200, {
            email: g.email,
            version: g.version,
            expires: g.expires,
            browser: g.browser === true,
            profile: auth.profile?.(g.email),
          });
          return true;
        }
        throw new HttpError(405, 'Method not allowed.');
      }
      if (req.method !== 'POST') throw new HttpError(405, 'POST required.');
      if (path === '/api/node-login/app-session') {
        const token = /^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization || '')?.[1],
          g = token && grants.get(hash(token));
        if (!active(g) || !g.desktop) throw new HttpError(401, 'Desktop authorization required.');
        if (!auth.createLinkedSession)
          throw new HttpError(503, 'Update the account server to support desktop sign-in.');
        auth.createLinkedSession({ headers: { cookie: g.cookie } }, res);
        grants.delete(hash(token));
        if (g.desktopLogin) g.desktopLogin.connected = true;
        send(res, 200, { ok: true });
        return true;
      }
      if (path === '/api/node-login/status') {
        origin(req);
        const email = auth.user(req);
        if (!email) throw new HttpError(401, 'Sign in first.');
        const b = await body(req, 1024),
          entry = [...pending.values()].find((p) => p.userCode === b.userCode);
        if (!entry?.desktop || entry.email !== email || !active(entry))
          throw new HttpError(400, 'Connection expired. Start a new request in Cavalry.');
        send(res, 200, { connected: entry.connected === true });
        return true;
      }
      const ip = req.socket.remoteAddress;
      if (path.endsWith('/start')) {
        const rate = rates.get(ip) || { count: 0, expires: now() + 900000 };
        if (++rate.count > 30 || rates.size >= 1000 || pending.size >= 1000)
          throw new HttpError(429, 'Too many requests. Try again later.');
        rates.set(ip, rate);
        const b = await body(req, 1024);
        const returnTo = b.returnTo === undefined ? undefined : loopbackReturn(b.returnTo);
        if (
          b.desktop !== true ||
          !returnTo ||
          typeof b.callbackState !== 'string' ||
          !/^[a-f0-9]{64}$/.test(b.callbackState)
        )
          throw new HttpError(400, 'Invalid desktop callback.');
        if (
          b.expectedEmail !== undefined &&
          (typeof b.expectedEmail !== 'string' || b.expectedEmail.length > 254)
        )
          throw new HttpError(400, 'Invalid account.');
        const deviceCode = secret(),
          userCode = randomBytes(6).toString('hex').toUpperCase();
        pending.set(hash(deviceCode), {
          userCode,
          expires: now() + 300000,
          nextPoll: 0,
          returnTo,
          expectedEmail: b.expectedEmail,
          desktop: b.desktop === true,
          callbackState: b.desktop === true ? b.callbackState : undefined,
        });
        send(res, 200, { deviceCode, userCode, expiresIn: 300 });
        return true;
      }
      if (path.endsWith('/approve') || path.endsWith('/deny') || path.endsWith('/complete')) {
        origin(req);
        const email = auth.user(req);
        if (!email) throw new HttpError(401, 'Sign in first.');
        const b = await body(req, 1024),
          entry = [...pending.values()].find((p) => p.userCode === b.userCode);
        if (!entry || entry.cookie || entry.denied)
          throw new HttpError(400, 'Code expired or already used.');
        if (entry.desktop && path.endsWith('/complete'))
          throw new HttpError(403, 'Confirm desktop sign-in on the website.');
        if (path.endsWith('/complete') && !entry.returnTo)
          throw new HttpError(403, 'Explicit device authorization required.');
        if (entry.expectedEmail && email !== entry.expectedEmail)
          throw new HttpError(
            403,
            'Use the Cavalry account assigned to this app: ' + entry.expectedEmail,
          );
        if (path.endsWith('/deny')) entry.denied = true;
        else
          Object.assign(entry, {
            email,
            cookie: req.headers.cookie,
            version: auth.accountVersion(email),
          });
        if (entry.returnTo && !entry.denied) {
          const handoff = secret();
          entry.handoffHash = hash(handoff);
          send(res, 200, {
            ok: true,
            returnTo:
              entry.returnTo +
              '/#node_code=' +
              handoff +
              (entry.callbackState ? '&state=' + entry.callbackState : ''),
          });
          return true;
        }
        send(res, 200, { ok: true });
        return true;
      }
      if (path.endsWith('/token')) {
        const b = await body(req, 1024);
        if (typeof b.deviceCode !== 'string' || !/^[a-f0-9]{64}$/.test(b.deviceCode))
          throw new HttpError(400, 'Invalid authorization.');
        const key = hash(b.deviceCode),
          entry = pending.get(key);
        if (!entry || entry.redeemed)
          throw new HttpError(400, 'Authorization expired or already used.');
        if (entry.nextPoll > now()) throw new HttpError(429, 'Wait before polling again.');
        entry.nextPoll = now() + 3000;
        if (entry.denied) {
          pending.delete(key);
          throw new HttpError(403, 'Authorization denied.');
        }
        if (!entry.cookie) {
          send(res, 202, { pending: true });
          return true;
        }
        // Redirect sessions require BOTH the desktop application's private verifier and the code
        // delivered to the browser's loopback callback. Device polling alone cannot
        // redeem these sessions, even if an attacker started the authorization.
        if (
          entry.returnTo &&
          (typeof b.handoff !== 'string' ||
            !/^[a-f0-9]{64}$/.test(b.handoff) ||
            hash(b.handoff) !== entry.handoffHash)
        )
          throw new HttpError(403, 'Invalid application callback.');
        if (!active(entry)) {
          pending.delete(key);
          throw new HttpError(401, 'Sign in again.');
        }
        if (grants.size >= 10000) throw new HttpError(429, 'Too many sessions.');
        const token = secret(),
          expires = now() + 8 * 3600000;
        grants.set(hash(token), {
          email: entry.email,
          cookie: entry.cookie,
          version: entry.version,
          expires,
          desktop: entry.desktop,
          desktopLogin: entry.desktop ? entry : undefined,
        });
        // Keep desktop completion status until the original five-minute expiry, without allowing token reuse.
        if (entry.desktop) entry.redeemed = true;
        else pending.delete(key);
        send(res, 200, {
          token,
          email: entry.email,
          version: entry.version,
          expires,
          profile: auth.profile?.(entry.email),
        });
        return true;
      }
      throw new HttpError(404, 'Unknown route.');
    } catch (e) {
      send(res, e.status || 400, {
        error: e.status ? e.message : 'Authorization failed.',
      });
      return true;
    }
  };
  return handler;
}
