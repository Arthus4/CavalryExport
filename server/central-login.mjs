import { randomBytes } from 'node:crypto';
import { body, send, origin, hash, object, HttpError } from './byoc/http.mjs';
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
      if (path === '/api/node-login/telegram') {
        const token = /^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization || '')?.[1],
          g = token && grants.get(hash(token));
        if (!active(g) || g.browser) throw new HttpError(401, 'Companion authorization required.');
        if (!['GET', 'POST'].includes(req.method)) throw new HttpError(405, 'Method not allowed.');
        if (!auth.telegramConfiguration) throw new HttpError(503, 'Account backup unavailable.');
        let configuration;
        if (req.method === 'POST') {
          const data = object(await body(req, 8192), ['configuration']);
          if (!Object.hasOwn(data, 'configuration'))
            throw new HttpError(400, 'Configuration required.');
          configuration = data.configuration;
        }
        const stored = await auth.telegramConfiguration(g.email, configuration);
        send(res, 200, req.method === 'GET' ? { configuration: stored } : { ok: true });
        return true;
      }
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
      if (path === '/api/node-login/browser-token') {
        origin(req);
        const email = auth.user(req);
        if (!email) throw new HttpError(401, 'Sign in first.');
        const key = 'browser:' + req.socket.remoteAddress,
          rate = rates.get(key) || { count: 0, expires: now() + 900000 };
        if (++rate.count > 60 || rates.size >= 1000)
          throw new HttpError(429, 'Too many browser connections. Try again later.');
        rates.set(key, rate);
        if (grants.size >= 10000) throw new HttpError(429, 'Too many sessions.');
        const token = secret(),
          expires = now() + 8 * 3600000;
        grants.set(hash(token), {
          email,
          cookie: req.headers.cookie,
          version: auth.accountVersion(email),
          expires,
          browser: true,
        });
        send(res, 200, { token });
        return true;
      }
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
          b.desktop === true &&
          (!returnTo ||
            typeof b.callbackState !== 'string' ||
            !/^[a-f0-9]{64}$/.test(b.callbackState))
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
        // Redirect sessions require BOTH the Node's private verifier and the code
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
  handler.projectUser = (req) => {
    const token = /^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization || '')?.[1],
      g = token && grants.get(hash(token));
    return active(g) && !g.browser && !g.desktop ? g.email : null;
  };
  return handler;
}

export function nodeLogin({ platform, ownerEmail, secure = false, now = Date.now }) {
  const server = platform ? authOrigin(platform) : null,
    sessions = new Map(),
    pending = new Map();
  let identity = null,
    checking = null,
    checkedAt = 0,
    browserChecking = null;
  const cookieKey = (req) =>
    (req.headers.cookie || '')
      .split(';')
      .map((s) => s.trim())
      .find((s) => s.startsWith('cavalry_node_session='))
      ?.slice(21);
  const session = (req) => {
    const key = cookieKey(req),
      s = key && sessions.get(hash(key));
    return s && s.expires > now() && identity?.email === s.email && identity.expires > now()
      ? s
      : null;
  };
  const request = async (path, options = {}) => {
    if (!server) throw new HttpError(503, 'The platform address has not been configured yet.');
    const response = await fetch(server + '/api/node-login/' + path, {
      ...options,
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    });
    const text = await response.text();
    if (text.length > 16384) throw Error('Invalid platform response.');
    const value = JSON.parse(text);
    if (!response.ok) throw new HttpError(response.status, value.error || 'Platform unavailable.');
    return value;
  };
  const post = (path, value) =>
    request(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(value),
    });
  const setCookie = (res, value, seconds) =>
    res.setHeader(
      'Set-Cookie',
      `cavalry_node_session=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${seconds}${
        secure ? '; Secure' : ''
      }`,
    );
  const result = {
    async telegramBackup(value) {
      await result.refresh();
      if (!result.isActive(ownerEmail))
        throw new HttpError(401, 'Sign in again in Cavalry Export.');
      const saving = value !== undefined;
      return request('telegram', {
        method: saving ? 'POST' : 'GET',
        headers: {
          Authorization: 'Bearer ' + identity.token,
          ...(saving ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(saving ? { body: JSON.stringify({ configuration: value }) } : {}),
      });
    },
    projectRequest: {
      owner: ownerEmail,
      async call(path, method = 'GET', body) {
        await result.refresh();
        if (!result.isActive(ownerEmail))
          throw new HttpError(401, 'Sign in again in Cavalry Desktop.');
        const response = await fetch(server + '/api/account/projects' + path, {
          method,
          headers: {
            Authorization: 'Bearer ' + identity.token,
            ...(body ? { 'Content-Type': 'application/json' } : {}),
          },
          ...(body ? { body: JSON.stringify(body) } : {}),
          redirect: 'error',
          signal: AbortSignal.timeout(15000),
        });
        const value = await response.json();
        if (!response.ok)
          throw new HttpError(
            response.status,
            value.error || 'Account project storage unavailable.',
          );
        return value;
      },
    },
    async authorizeBrowser(token) {
      if (!result.isActive(ownerEmail))
        throw new HttpError(401, 'Sign in again in the desktop app.');
      if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token))
        throw new HttpError(401, 'Invalid browser authorization.');
      const data = await request('me', {
        headers: { Authorization: 'Bearer ' + token },
      });
      if (!data.browser || data.email !== ownerEmail)
        throw new HttpError(403, 'Use the same account in the browser and desktop app.');
      const browserSessions = [...sessions.entries()].filter(([, s]) => s.browserGrant);
      if (browserSessions.length >= 20) sessions.delete(browserSessions[0][0]);
      const local = secret(),
        expires = Math.min(data.expires, identity.expires);
      sessions.set(hash(local), {
        email: ownerEmail,
        expires,
        browserGrant: token,
        checkedAt: now(),
      });
      return { token: local, expires };
    },
    isActive: (email) =>
      identity?.email === email && identity.expires > now() && now() - checkedAt < 30000,
    accountVersion: (email) => (result.isActive(email) ? identity.version : null),
    user: (req) => (result.isActive(ownerEmail) ? (session(req)?.email ?? null) : null),
    async refresh() {
      for (const [k, v] of sessions) if (v.expires <= now()) sessions.delete(k);
      for (const [k, v] of pending) if (v.expires <= now()) pending.delete(k);
      if (!browserChecking)
        browserChecking = (async () => {
          for (const [key, s] of sessions) {
            if (!s.browserGrant || now() - s.checkedAt < 15000) continue;
            try {
              const data = await request('me', {
                headers: { Authorization: 'Bearer ' + s.browserGrant },
              });
              if (!data.browser || data.email !== ownerEmail) throw Error();
              s.checkedAt = now();
            } catch {
              sessions.delete(key);
            }
          }
        })().finally(() => {
          browserChecking = null;
        });
      await browserChecking;
      if (!identity || now() - checkedAt < 15000) return;
      if (!checking)
        checking = (async () => {
          try {
            const data = await request('me', {
              headers: { Authorization: 'Bearer ' + identity.token },
            });
            if (data.email !== ownerEmail) throw Error();
            identity = { ...identity, ...data };
            checkedAt = now();
          } catch {
            identity = null;
            sessions.clear();
          } finally {
            checking = null;
          }
        })();
      await checking;
    },
    async handle(req, res, path) {
      if (!path.startsWith('/api/auth/')) return false;
      try {
        if (req.method === 'GET' && path === '/api/auth/session') {
          send(res, 200, {
            email: result.user(req),
            owner: !!result.user(req),
            configured: !!server,
            central: true,
            platform: server,
          });
          return true;
        }
        if (req.method === 'GET' && path === '/api/auth/profile') {
          if (!result.user(req)) throw new HttpError(401, 'Sign in required.');
          send(res, 200, {
            name: '',
            company: '',
            provider: 'nous',
            model: '',
            ...identity?.profile,
            email: ownerEmail,
            central: true,
            platform: server,
          });
          return true;
        }
        if (req.method !== 'POST')
          throw new HttpError(405, 'Manage your account on the central platform.');
        origin(req);
        if (path === '/api/auth/central/start') {
          if (pending.size >= 10)
            throw new HttpError(429, 'Too many pending connections. Wait five minutes.');
          const options = req.headers['content-type'] ? await body(req, 1024) : {};
          let returnTo;
          if (options.redirect === true) {
            try {
              returnTo = loopbackReturn(req.headers.origin);
            } catch {}
          }
          const data = await post('start', {
            returnTo,
            expectedEmail: ownerEmail,
          });
          if (!/^[A-F0-9]{12}$/.test(data.userCode) || !/^[a-f0-9]{64}$/.test(data.deviceCode))
            throw Error('Invalid authorization response.');
          const key = secret();
          pending.set(hash(key), {
            deviceCode: data.deviceCode,
            expires: now() + 300000,
          });
          setCookie(res, key, 300);
          send(res, 200, {
            userCode: data.userCode,
            redirect: !!returnTo,
            url: server + '/?node_login=' + data.userCode + (returnTo ? '&node_flow=redirect' : ''),
          });
          return true;
        }
        if (path === '/api/auth/central/poll') {
          const key = cookieKey(req),
            entry = key && pending.get(hash(key));
          if (!entry) throw new HttpError(400, 'Start a new connection.');
          const b = req.headers['content-type'] ? await body(req, 1024) : {};
          const data = await post('token', {
            deviceCode: entry.deviceCode,
            handoff: b.handoff,
          });
          if (data.pending) {
            send(res, 202, { pending: true });
            return true;
          }
          pending.delete(hash(key));
          if (
            data.email !== ownerEmail ||
            !/^[a-f0-9]{64}$/.test(data.token) ||
            typeof data.version !== 'string' ||
            !Number.isFinite(data.expires) ||
            data.expires <= now()
          )
            throw new HttpError(403, 'Sign in with the platform email assigned to this workspace.');
          identity = data;
          checkedAt = now();
          const local = secret();
          sessions.set(hash(local), {
            email: data.email,
            expires: Math.min(data.expires, now() + 8 * 3600000),
          });
          setCookie(res, local, 8 * 3600);
          send(res, 200, { email: data.email, owner: true });
          return true;
        }
        if (path === '/api/auth/logout') {
          const key = cookieKey(req);
          if (key) {
            sessions.delete(hash(key));
            pending.delete(hash(key));
          }
          if (identity) {
            try {
              await request('revoke', {
                method: 'POST',
                headers: { Authorization: 'Bearer ' + identity.token },
              });
            } catch {}
            identity = null;
            sessions.clear();
          }
          setCookie(res, '', 0);
          send(res, 200, { ok: true });
          return true;
        }
        throw new HttpError(
          403,
          'Manage your profile, password and account on the central platform.',
        );
      } catch (e) {
        send(res, e.status || 503, {
          error: e.status ? e.message : 'The central platform is unavailable. Try again later.',
        });
        return true;
      }
    },
  };
  return result;
}
