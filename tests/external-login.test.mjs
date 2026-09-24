import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { totpAuth, totp } from '../server/totp-auth.mjs';
import { centralLogin } from '../server/central-login.mjs';
import { externalLogin } from '../desktop/external-login.mjs';

for (const transport of ['http', 'protocol'])
  test('desktop exchange, callback isolation and revocation via ' + transport, async () => {
    const dir = await mkdtemp(join(tmpdir(), 'cavalry-external-'));
    const auth = await totpAuth({
      dir,
      ownerEmail: 'admin@example.test',
      secure: false,
    });
    // Advance the clock between calls: a callback must retain its real expiry,
    // not acquire a synthetic one-millisecond validity window.
    let clock = Date.now();
    const handler = centralLogin({ auth, now: () => (clock += 2) });
    const server = createServer(async (req, res) => {
      const path = new URL(req.url, 'http://local').pathname;
      if (!(await handler(req, res, path)) && !(await auth.handle(req, res, path)))
        res.writeHead(404).end();
    });
    await new Promise((done) => server.listen(0, '127.0.0.1', done));
    const url = 'http://127.0.0.1:' + server.address().port;
    const post = (path, data = {}, cookie = '') =>
      fetch(url + path, {
        method: 'POST',
        headers: {
          Origin: url,
          'Content-Type': 'application/json',
          Cookie: cookie,
        },
        body: JSON.stringify(data),
      });
    let attempt;
    try {
      const token = await auth.invite('client@example.test');
      const setup = await (await post('/api/auth/setup', { token })).json();
      let bits = '';
      for (const c of setup.secret)
        bits += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0');
      const secret = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
      const activated = await post('/api/auth/activate', {
        token,
        password: 'Cavalry fixture password 2026',
        code: totp(secret, Math.floor(Date.now() / 30000)),
      });
      assert.equal(activated.status, 200);
      const cookie = activated.headers.get('set-cookie').split(';')[0];
      attempt = await externalLogin(url, { openApp: true });
      const code = new URL(attempt.url).searchParams.get('node_login');
      assert.equal(
        (await post('/api/node-login/complete', { userCode: code }, cookie)).status,
        403,
      );
      const approval = await post('/api/node-login/approve', { userCode: code }, cookie);
      const callback = new URL((await approval.json()).returnTo),
        params = new URLSearchParams(callback.hash.slice(1));
      assert.equal(callback.search, '');
      const landing = await fetch(callback.origin);
      assert.equal(landing.status, 200);
      const html = await landing.text();
      assert.ok(html.includes('href="cavalry-desktop://open" hidden'));
      assert.ok(html.includes('link.hidden=false'));
      assert.ok(!html.includes(params.get('node_code')));
      assert.ok(!html.includes(params.get('state')));
      const complete = (state, origin = callback.origin) =>
        fetch(callback.origin + '/callback', {
          method: 'POST',
          headers: { Origin: origin, 'Content-Type': 'application/json' },
          body: JSON.stringify({ state, handoff: params.get('node_code') }),
        });
      assert.equal((await complete('wrong')).status, 403);
      assert.equal((await complete(params.get('state'), 'https://foreign.example')).status, 403);
      if (transport === 'http') assert.equal((await complete(params.get('state'))).status, 200);
      else {
        await assert.rejects(
          attempt.complete({
            state: 'wrong',
            handoff: params.get('node_code'),
          }),
        );
        await attempt.complete({
          state: params.get('state'),
          handoff: params.get('node_code'),
        });
        await assert.rejects(
          attempt.complete({
            state: params.get('state'),
            handoff: params.get('node_code'),
          }),
        );
      }
      const session = await attempt.result,
        appCookie = 'cavalry_session=' + session.value;
      assert.notEqual(appCookie, cookie);
      assert.equal(auth.user({ headers: { cookie: appCookie } }), 'client@example.test');
      const list = (c) => fetch(url + '/api/auth/desktop-sessions', { headers: { Cookie: c } });
      assert.equal((await list('')).status, 401);
      const sessions = (await (await list(cookie)).json()).sessions;
      assert.equal(sessions.length, 1);
      assert.equal(sessions[0].current, false);
      assert.deepEqual(Object.keys(sessions[0]).sort(), [
        'createdAt',
        'current',
        'expiresAt',
        'id',
        'lastSeen',
      ]);
      assert.equal((await (await list(appCookie)).json()).sessions[0].current, true);
      const adminToken = await auth.invite('admin@example.test');
      const adminSetup = await (await post('/api/auth/setup', { token: adminToken })).json();
      let adminBits = '';
      for (const c of adminSetup.secret)
        adminBits += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0');
      const adminSecret = Buffer.from(adminBits.match(/.{8}/g).map((b) => parseInt(b, 2)));
      const admin = await post('/api/auth/activate', {
        token: adminToken,
        password: 'Another fixture password 2026',
        code: totp(adminSecret, Math.floor(Date.now() / 30000)),
      });
      assert.equal(admin.status, 200);
      assert.deepEqual(
        (await (await list(admin.headers.get('set-cookie').split(';')[0])).json()).sessions,
        [],
      );
      assert.equal(
        (await post('/api/auth/profile', { name: 'Desktop client' }, appCookie)).status,
        200,
      );
      assert.equal((await post('/api/node-login/approve', { userCode: code }, cookie)).status, 400);
      const ordinary = await (await post('/api/node-login/start')).json();
      await post('/api/node-login/approve', { userCode: ordinary.userCode }, cookie);
      const grant = await (
        await post('/api/node-login/token', {
          deviceCode: ordinary.deviceCode,
        })
      ).json();
      assert.equal(
        (
          await fetch(url + '/api/node-login/app-session', {
            method: 'POST',
            headers: { Authorization: 'Bearer ' + grant.token },
          })
        ).status,
        401,
      );
      await post('/api/auth/logout', {}, cookie);
      assert.equal(auth.user({ headers: { cookie: appCookie } }), null);
      assert.equal((await list(appCookie)).status, 401);
    } finally {
      attempt?.cancel();
      server.closeAllConnections();
      await new Promise((done) => server.close(done));
      await rm(dir, { recursive: true, force: true });
    }
  });
