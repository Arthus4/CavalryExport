import { hashPassword, checkPassword } from './passwords.mjs';
import {
  randomBytes,
  createHash,
  createHmac,
  createCipheriv,
  createDecipheriv,
  timingSafeEqual,
} from 'node:crypto';
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { join } from 'node:path';
import QRCode from 'qrcode';
import { telegramSettings } from './telegram-settings.mjs';
const hash = (s) => createHash('sha256').update(s).digest('hex');
const emailOf = (s) => (typeof s === 'string' ? s.trim().toLowerCase() : '');
const validEmail = (s) => s.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
export function totp(secret, step, digits = 6) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const h = createHmac('sha1', secret).update(counter).digest(),
    offset = h[19] & 15;
  return String((h.readUInt32BE(offset) & 0x7fffffff) % 10 ** digits).padStart(digits, '0');
}
function base32(bytes) {
  let bits = 0,
    value = 0,
    out = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'[(value >>> (bits -= 5)) & 31];
    }
  }
  if (bits) out += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'[(value << (5 - bits)) & 31];
  return out;
}
export async function totpAuth({ dir, ownerEmail, secure = true, now = Date.now }) {
  await mkdir(dir, { recursive: true });
  const keyPath = join(dir, 'key'),
    dbPath = join(dir, 'accounts.enc');
  let key;
  try {
    key = await readFile(keyPath);
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
    key = randomBytes(32);
    await writeFile(keyPath, key, { flag: 'wx', mode: 0o600 });
  }
  let accounts = {};
  try {
    const data = await readFile(dbPath),
      dec = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12));
    dec.setAuthTag(data.subarray(12, 28));
    accounts = JSON.parse(Buffer.concat([dec.update(data.subarray(28)), dec.final()]));
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
  let queue = Promise.resolve();
  const transaction = (fn) => {
    const task = queue.then(async () => {
      const draft = structuredClone(accounts),
        result = await fn(draft),
        iv = randomBytes(12),
        enc = createCipheriv('aes-256-gcm', key, iv),
        data = Buffer.concat([enc.update(JSON.stringify(draft)), enc.final()]);
      await writeFile(dbPath + '.pending', Buffer.concat([iv, enc.getAuthTag(), data]), {
        mode: 0o600,
      });
      await rename(dbPath + '.pending', dbPath);
      accounts = draft;
      return result;
    });
    queue = task.catch(() => {});
    return task;
  };
  const sessions = new Map(),
    rates = new Map();
  const limit = (id, max) => {
    for (const [k, v] of rates) if (v.end <= now()) rates.delete(k);
    if (!rates.has(id) && rates.size >= 10000) return false;
    const r = rates.get(id) ?? { count: 0, end: now() + 15 * 60 * 1000 };
    rates.set(id, r);
    return ++r.count <= max;
  };
  const sessionKey = (req) =>
    (req.headers.cookie || '')
      .split(';')
      .map((s) => s.trim())
      .find((s) => s.startsWith('cavalry_session='))
      ?.slice(16);
  const session = (req) => {
    for (const [k, v] of sessions) if (v.expires <= now()) sessions.delete(k);
    const raw = sessionKey(req),
      s = raw ? sessions.get(hash(raw)) : null;
    return s && accounts[s.email]?.active && (!s.parent || sessions.has(s.parent)) ? s : null;
  };
  const setCookie = (res, value, seconds) =>
    res.setHeader(
      'Set-Cookie',
      `cavalry_session=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${seconds}${
        secure ? '; Secure' : ''
      }`,
    );
  function createLinkedSession(req, res) {
    const source = session(req);
    if (!source || sessions.size >= 10000) throw Error('Sign in again.');
    const token = randomBytes(32).toString('hex');
    sessions.set(hash(token), {
      email: source.email,
      expires: source.expires,
      parent: source.parent || hash(sessionKey(req)),
      desktopId: randomBytes(16).toString('hex'),
      createdAt: now(),
      lastSeen: now(),
    });
    setCookie(res, token, Math.max(1, Math.floor((source.expires - now()) / 1000)));
  }
  async function invite(email, reset = false) {
    email = emailOf(email);
    if (!validEmail(email)) throw Error('Invalid email address.');
    const token = randomBytes(32).toString('hex');
    await transaction((db) => {
      if (db[email]?.active && !reset)
        throw Error('Account already activated. Reset it to change the authenticator.');
      db[email] = {
        active: false,
        secret: randomBytes(20).toString('hex'),
        invite: hash(token),
        expires: now() + 86400000,
        lastStep: -1,
      };
    });
    for (const [id, s] of sessions) if (s.email === email) sessions.delete(id);
    return token;
  }
  return {
    invite,
    createLinkedSession,
    async telegramConfiguration(email, value) {
      if (!accounts[email]?.active) throw Error('Account unavailable.');
      if (value !== undefined) {
        const configuration = telegramSettings(value);
        await transaction((db) => {
          if (!db[email]?.active) throw Error('Account unavailable.');
          db[email].telegram = configuration;
        });
      }
      return structuredClone(accounts[email].telegram ?? null);
    },
    profile: (email) =>
      accounts[email]?.active
        ? {
            email,
            name: accounts[email].name || '',
            company: accounts[email].company || '',
            provider: accounts[email].provider || 'nous',
            model: accounts[email].model || '',
          }
        : null,
    accountVersion: (email) => (accounts[email]?.active ? hash(accounts[email].secret) : null),
    isActive: (email) => typeof email === 'string' && accounts[email]?.active === true,
    user: (req) => session(req)?.email ?? null,
    async handle(req, res, path) {
      if (!path.startsWith('/api/auth/')) return false;
      const send = (status, body) => {
        res.writeHead(status, {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store',
          'Referrer-Policy': 'no-referrer',
        });
        res.end(JSON.stringify(body));
      };
      const cookie = (value, seconds) => setCookie(res, value, seconds);
      const current = session(req);
      if (current?.desktopId) current.lastSeen = now();
      if (path === '/api/auth/desktop-sessions' && req.method === 'GET') {
        if (!current) {
          send(401, { error: 'Sign in required.' });
          return true;
        }
        const desktops = [...sessions.values()].filter(
          (s) =>
            s.desktopId && s.email === current.email && s.expires > now() && sessions.has(s.parent),
        );
        send(200, {
          sessions: desktops
            .map((s) => ({
              id: s.desktopId,
              current: s === current,
              createdAt: s.createdAt,
              lastSeen: s.lastSeen,
              expiresAt: s.expires,
            }))
            .sort((a, b) => b.lastSeen - a.lastSeen),
        });
        return true;
      }
      if (path === '/api/auth/session' && req.method === 'GET') {
        const email = session(req)?.email ?? null;
        send(200, {
          email,
          owner: email === ownerEmail,
          configured: validEmail(ownerEmail),
        });
        return true;
      }
      if (path === '/api/auth/profile' && req.method === 'GET') {
        const email = session(req)?.email;
        if (!email) {
          send(401, { error: 'Sign in required.' });
          return true;
        }
        send(200, {
          email,
          name: accounts[email].name || '',
          company: accounts[email].company || '',
          provider: accounts[email].provider || 'nous',
          model: accounts[email].model || '',
        });
        return true;
      }
      if (path === '/api/auth/accounts' && req.method === 'GET') {
        if (!validEmail(ownerEmail) || session(req)?.email !== ownerEmail) {
          send(403, { error: 'Administrator access required.' });
          return true;
        }
        send(200, {
          accounts: Object.entries(accounts)
            .map(([email, a]) => ({
              email,
              owner: email === ownerEmail,
              status: a.revoked
                ? 'revoked'
                : a.active
                  ? 'active'
                  : a.expires > now()
                    ? 'pending'
                    : 'expired',
              expires: a.expires,
              sessions: [...sessions.values()].filter(
                (s) => s.email === email && s.expires > now() && a.active,
              ).length,
            }))
            .sort((a, b) => Number(b.owner) - Number(a.owner) || a.email.localeCompare(b.email)),
        });
        return true;
      }
      let sameOrigin = false;
      try {
        const origin = new URL(req.headers.origin);
        sameOrigin =
          ['http:', 'https:'].includes(origin.protocol) && origin.host === req.headers.host;
      } catch {}
      if (req.method !== 'POST' || !sameOrigin) {
        send(403, { error: 'Request not allowed.' });
        return true;
      }
      if (path === '/api/auth/logout') {
        for (const [k, v] of sessions) if (v === session(req)) sessions.delete(k);
        cookie('', 0);
        send(200, { ok: true });
        return true;
      }
      if (!(req.headers['content-type'] || '').startsWith('application/json')) {
        send(415, { error: 'JSON required.' });
        return true;
      }
      let body;
      try {
        const chunks = [];
        let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > 4096) throw Error();
          chunks.push(chunk);
        }
        body = JSON.parse(Buffer.concat(chunks));
        if (!body || typeof body !== 'object') throw Error();
      } catch {
        send(400, { error: 'Invalid request.' });
        return true;
      }
      if (!limit('ip:' + req.socket.remoteAddress, 40)) {
        send(429, { error: 'Too many requests. Try again in 15 minutes.' });
        return true;
      }
      try {
        if (path === '/api/auth/profile' || path === '/api/auth/password') {
          const current = session(req),
            email = current?.email;
          if (!email) {
            send(401, { error: 'Sign in required.' });
            return true;
          }
          if (path.endsWith('/profile')) {
            const limits = { name: 100, company: 160, provider: 60, model: 160 };
            const fields = Object.keys(body);
            // Control characters are intentionally rejected at this input boundary.
            if (
              Array.isArray(body) ||
              !fields.length ||
              fields.some(
                (k) =>
                  !Object.hasOwn(limits, k) ||
                  typeof body[k] !== 'string' ||
                  body[k].length > limits[k] ||
                  [...body[k]].some(
                    (character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127,
                  ),
              )
            )
              throw Error('Invalid profile.');
            if (
              (Object.hasOwn(body, 'provider') || Object.hasOwn(body, 'model')) &&
              (!Object.hasOwn(body, 'provider') ||
                !Object.hasOwn(body, 'model') ||
                !/^[a-z][a-z0-9_-]*$/.test(body.provider) ||
                !body.model.trim())
            )
              throw Error('Choose a provider and model.');
            await transaction((db) => {
              if (!db[email]?.active) throw Error('Account unavailable.');
              for (const k of fields) db[email][k] = body[k].trim();
            });
          } else {
            if (!limit('password:' + email, 5))
              throw Error('Too many attempts. Try again in 15 minutes.');
            await transaction(async (db) => {
              const a = db[email];
              if (
                !a?.active ||
                !(await checkPassword(body.currentPassword, a.password)) ||
                typeof body.code !== 'string' ||
                !/^\d{6}$/.test(body.code)
              )
                throw Error('Invalid password or authenticator code.');
              const step = Math.floor(now() / 30000),
                matched = [step, step - 1, step + 1].find(
                  (n) =>
                    n >= 0 &&
                    n > a.lastStep &&
                    timingSafeEqual(
                      Buffer.from(totp(Buffer.from(a.secret, 'hex'), n)),
                      Buffer.from(body.code),
                    ),
                );
              if (matched === undefined)
                throw Error('Invalid or reused code. Wait for the next code.');
              a.password = await hashPassword(body.password);
              a.lastStep = matched;
            });
            for (const [id, s] of sessions) if (s.email === email) sessions.delete(id);
            const token = randomBytes(32).toString('hex');
            sessions.set(hash(token), { email, expires: now() + 8 * 3600000 });
            cookie(token, 8 * 3600);
          }
          send(200, { ok: true });
          return true;
        }
        if (path === '/api/auth/revoke') {
          if (!validEmail(ownerEmail) || session(req)?.email !== ownerEmail) {
            send(403, { error: 'Administrator access required.' });
            return true;
          }
          const email = emailOf(body.email);
          if (email === ownerEmail) throw Error('The owner account is protected.');
          await transaction((db) => {
            if (!db[email]) throw Error('Account not found.');
            db[email] = { active: false, revoked: true };
          });
          for (const [id, s] of sessions) if (s.email === email) sessions.delete(id);
          send(200, { ok: true });
          return true;
        }
        if (path === '/api/auth/invite') {
          if (session(req)?.email !== ownerEmail || !validEmail(ownerEmail)) {
            send(403, { error: 'Administrator access required.' });
            return true;
          }
          if (emailOf(body.email) === ownerEmail)
            throw Error('Use the local setup procedure to reset the owner.');
          const token = await invite(body.email, body.reset === true);
          send(200, { token });
          return true;
        }
        const email = emailOf(body.email);
        const invited = () =>
          Object.entries(accounts).find(
            ([, a]) =>
              !a.active &&
              a.expires > now() &&
              typeof body.token === 'string' &&
              body.token.length === 64 &&
              a.invite === hash(body.token),
          );
        if (path === '/api/auth/setup') {
          const entry = invited();
          if (!entry) throw Error('Invalid or expired link. Ask for a new invitation.');
          const [email, a] = entry,
            secret = base32(Buffer.from(a.secret, 'hex'));
          const uri =
            'otpauth://totp/' +
            encodeURIComponent('Cavalry:' + email) +
            '?secret=' +
            secret +
            '&issuer=Cavalry&algorithm=SHA1&digits=6&period=30';
          send(200, {
            email,
            secret,
            qr: await QRCode.toDataURL(uri, { width: 280, margin: 4 }),
          });
          return true;
        }
        if (path === '/api/auth/verify' || path === '/api/auth/activate') {
          const entry = path.endsWith('/activate') ? invited() : null,
            target = entry?.[0] ?? email;
          if (!validEmail(target) || !limit('email:' + target, 5)) {
            send(429, {
              error: 'Too many attempts or invalid credentials. Try again in 15 minutes.',
            });
            return true;
          }
          if (path.endsWith('/activate') && !entry) throw Error('Invalid or expired link.');
          await transaction(async (db) => {
            const a = db[target];
            if (
              !a ||
              (path.endsWith('/verify') && !a.active) ||
              typeof body.code !== 'string' ||
              !/^\d{6}$/.test(body.code)
            )
              throw Error('Invalid email or code.');
            if (!entry && !(await checkPassword(body.password, a.password)))
              throw Error(
                'Invalid email, password or code. Older accounts may need a new activation link.',
              );
            const password = entry ? await hashPassword(body.password) : a.password;
            if (entry && (a.active || a.expires <= now() || a.invite !== hash(body.token)))
              throw Error('Link already used or expired.');
            const step = Math.floor(now() / 30000),
              matched = [step, step - 1, step + 1].find(
                (n) =>
                  n >= 0 &&
                  n > a.lastStep &&
                  timingSafeEqual(
                    Buffer.from(totp(Buffer.from(a.secret, 'hex'), n)),
                    Buffer.from(body.code),
                  ),
              );
            if (matched === undefined)
              throw Error('Invalid or reused code. Wait for the next code.');
            a.password = password;
            a.lastStep = matched;
            a.active = true;
            delete a.invite;
            delete a.expires;
          });
          rates.delete('email:' + target);
          if (sessions.size >= 10000) throw Error('Sign-in temporarily unavailable.');
          const token = randomBytes(32).toString('hex');
          sessions.set(hash(token), {
            email: target,
            expires: now() + 8 * 3600000,
          });
          cookie(token, 8 * 3600);
          send(200, { email: target, owner: target === ownerEmail });
          return true;
        }
        send(404, { error: 'Unknown route.' });
        return true;
      } catch (e) {
        send(400, {
          error: e.code ? 'Storage unavailable. Try again.' : e.message,
        });
        return true;
      }
    },
  };
}
