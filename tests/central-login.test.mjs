import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { centralLogin, nodeLogin, authOrigin } from '../server/central-login.mjs';
const listen = async (handler) => {
  const server = createServer(handler);
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  return { server, url: 'http://127.0.0.1:' + server.address().port };
};
const close = (server) =>
  new Promise((done) => {
    server.closeAllConnections();
    server.close(done);
  });
const post = (url, path, data = {}, cookie = '', source = url) =>
  fetch(url + path, {
    method: 'POST',
    headers: {
      Origin: source,
      Cookie: cookie,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(data),
  });
const cookie = (response) => response.headers.get('set-cookie')?.split(';')[0];
test('central account authorizes a local session without local credentials; revocation blocks Studio and bots', async () => {
  let time = Date.now(),
    active = true,
    email = 'client@example.test';
  const backups = new Map();
  const centralAuth = {
    user: (req) => (active && req.headers.cookie === 'central=yes' ? email : null),
    accountVersion: () => 'version-1',
    telegramConfiguration: async (owner, value) => {
      if (value !== undefined) backups.set(owner, value);
      return backups.get(owner) ?? null;
    },
  };
  const handle = centralLogin({ auth: centralAuth, now: () => time });
  const central = await listen(async (req, res) => {
    if (!(await handle(req, res, new URL(req.url, 'http://local').pathname)))
      res.writeHead(404).end();
  });
  const localAuth = nodeLogin({
    platform: central.url,
    ownerEmail: email,
    now: () => time,
  });
  const local = await listen(async (req, res) => {
    await localAuth.refresh();
    if (!(await localAuth.handle(req, res, new URL(req.url, 'http://local').pathname))) {
      res.writeHead(localAuth.user(req) ? 200 : 401).end();
    }
  });
  try {
    assert.equal(authOrigin('https://studio.example.test'), 'https://studio.example.test');
    assert.throws(() => authOrigin('http://public.example.test'));
    assert.throws(() => authOrigin('https://user:pass@studio.example.test'));
    const start = await post(local.url, '/api/auth/central/start'),
      pendingCookie = cookie(start),
      request = await start.json();
    assert.equal(request.deviceCode, undefined);
    assert.equal(request.token, undefined);
    assert.equal(new URL(request.url).origin, central.url);
    assert.equal(
      (
        await post(
          central.url,
          '/api/node-login/approve',
          { userCode: request.userCode },
          'central=yes',
          'https://attacker.test',
        )
      ).status,
      403,
    );
    assert.equal(
      (
        await post(central.url, '/api/node-login/approve', {
          userCode: request.userCode,
        })
      ).status,
      401,
    );
    assert.equal((await post(local.url, '/api/auth/central/poll', {}, pendingCookie)).status, 202);
    assert.equal(
      (
        await post(
          central.url,
          '/api/node-login/approve',
          { userCode: request.userCode },
          'central=yes',
        )
      ).status,
      200,
    );
    time += 3001;
    const accepted = await post(local.url, '/api/auth/central/poll', {}, pendingCookie),
      sessionCookie = cookie(accepted);
    assert.equal(accepted.status, 200);
    assert.equal((await accepted.json()).email, email);
    assert.equal(
      (
        await fetch(local.url + '/private', {
          headers: { Cookie: sessionCookie },
        })
      ).status,
      200,
    );
    assert.equal(localAuth.isActive(email), true);
    assert.equal(localAuth.accountVersion(email), 'version-1');
    assert.equal((await fetch(central.url + '/api/node-login/telegram')).status, 401);
    const browserGrant = await (
      await post(central.url, '/api/node-login/browser-token', {}, 'central=yes')
    ).json();
    assert.equal(
      (
        await fetch(central.url + '/api/node-login/telegram', {
          headers: { Authorization: 'Bearer ' + browserGrant.token },
        })
      ).status,
      401,
    );
    assert.deepEqual(await localAuth.telegramBackup(), { configuration: null });
    const telegram = { allowedUsers: '12345', token: 'fixture-secret' };
    await localAuth.telegramBackup(telegram);
    assert.deepEqual(backups.get(email), telegram);
    assert.equal(backups.has('other@example.test'), false);
    assert.deepEqual(await localAuth.telegramBackup(), {
      configuration: telegram,
    });
    assert.equal((await post(local.url, '/api/auth/central/poll', {}, pendingCookie)).status, 400);
    active = false;
    time += 16000;
    assert.equal(
      (
        await fetch(local.url + '/private', {
          headers: { Cookie: sessionCookie },
        })
      ).status,
      401,
    );
    assert.equal(localAuth.isActive(email), false);
    await assert.rejects(localAuth.telegramBackup(), /Sign in/);
    active = true;
    email = 'other@example.test';
    const second = await post(local.url, '/api/auth/central/start'),
      secondCode = (await second.json()).userCode;
    assert.equal(
      (await post(central.url, '/api/node-login/approve', { userCode: secondCode }, 'central=yes'))
        .status,
      403,
    );
    const raw = await (await post(central.url, '/api/node-login/start')).json();
    await post(central.url, '/api/node-login/approve', { userCode: raw.userCode }, 'central=yes');
    assert.equal(
      (
        await post(central.url, '/api/node-login/token', {
          deviceCode: raw.deviceCode,
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await post(central.url, '/api/node-login/token', {
          deviceCode: raw.deviceCode,
        })
      ).status,
      400,
    );
  } finally {
    await close(local.server);
    await close(central.server);
  }
});
test('automatic app return requires the browser handoff and the private Node verifier', async () => {
  let time = Date.now();
  const handle = centralLogin({
    auth: {
      user: (req) => (req.headers.cookie === 'central=yes' ? 'client@example.test' : null),
      accountVersion: () => 'v1',
    },
    now: () => time,
  });
  const central = await listen((req, res) =>
    handle(req, res, new URL(req.url, 'http://local').pathname),
  );
  const auth = nodeLogin({
    platform: central.url,
    ownerEmail: 'client@example.test',
    now: () => time,
  });
  const local = await listen((req, res) =>
    auth.handle(req, res, new URL(req.url, 'http://local').pathname),
  );
  try {
    assert.equal(
      (
        await post(central.url, '/api/node-login/start', {
          returnTo: 'https://attacker.example',
        })
      ).status,
      400,
    );
    const start = await post(local.url, '/api/auth/central/start', {
        redirect: true,
      }),
      pending = cookie(start),
      data = await start.json();
    assert.equal(data.redirect, true);
    assert.match(data.url, /node_flow=redirect/);
    assert.equal(
      (
        await post(central.url, '/api/node-login/complete', {
          userCode: data.userCode,
        })
      ).status,
      401,
    );
    const completed = await (
      await post(
        central.url,
        '/api/node-login/complete',
        { userCode: data.userCode },
        'central=yes',
      )
    ).json();
    const callback = new URL(completed.returnTo);
    assert.equal(callback.origin, local.url);
    assert.equal(callback.search, '');
    const handoff = new URLSearchParams(callback.hash.slice(1)).get('node_code');
    assert.match(handoff, /^[a-f0-9]{64}$/);
    assert.equal((await post(local.url, '/api/auth/central/poll', { handoff })).status, 400);
    assert.equal((await post(local.url, '/api/auth/central/poll', {}, pending)).status, 403);
    time += 3001;
    const response = await post(local.url, '/api/auth/central/poll', { handoff }, pending);
    assert.equal(response.status, 200);
    assert.equal((await response.json()).email, 'client@example.test');
    assert.equal(
      (await post(local.url, '/api/auth/central/poll', { handoff }, pending)).status,
      400,
    );
    // A malicious device knows its verifier, but cannot redeem without receiving
    // the browser's callback code at the victim's loopback origin.
    const attacker = await (
      await post(central.url, '/api/node-login/start', { returnTo: local.url })
    ).json();
    await post(
      central.url,
      '/api/node-login/complete',
      { userCode: attacker.userCode },
      'central=yes',
    );
    assert.equal(
      (
        await post(central.url, '/api/node-login/token', {
          deviceCode: attacker.deviceCode,
        })
      ).status,
      403,
    );
  } finally {
    await close(local.server);
    await close(central.server);
  }
});
test('desktop status confirms session creation only to the approving account and expires without allowing replay', async () => {
  let time = Date.now(),
    failSession = true;
  const auth = {
    user: (req) =>
      req.headers.cookie === 'central=yes'
        ? 'client@example.test'
        : req.headers.cookie === 'central=other'
          ? 'other@example.test'
          : null,
    accountVersion: () => 'v1',
    createLinkedSession: () => {
      if (failSession) throw Error('Unavailable');
    },
  };
  const handle = centralLogin({ auth, now: () => time });
  const central = await listen((req, res) =>
    handle(req, res, new URL(req.url, 'http://local').pathname),
  );
  try {
    const start = await (
      await post(central.url, '/api/node-login/start', {
        returnTo: 'http://127.0.0.1:12345',
        desktop: true,
        callbackState: 'a'.repeat(64),
      })
    ).json();
    const status = (cookie = 'central=yes', source = central.url) =>
      post(central.url, '/api/node-login/status', { userCode: start.userCode }, cookie, source);
    assert.equal((await status()).status, 400);
    const approved = await (
      await post(
        central.url,
        '/api/node-login/approve',
        { userCode: start.userCode },
        'central=yes',
      )
    ).json();
    assert.deepEqual(await (await status()).json(), { connected: false });
    assert.equal((await status('')).status, 401);
    assert.equal((await status('central=other')).status, 400);
    assert.equal((await status('central=yes', 'https://attacker.test')).status, 403);
    const handoff = new URLSearchParams(new URL(approved.returnTo).hash.slice(1)).get('node_code');
    const grant = await (
      await post(central.url, '/api/node-login/token', {
        deviceCode: start.deviceCode,
        handoff,
      })
    ).json();
    assert.deepEqual(await (await status()).json(), { connected: false });
    assert.equal(
      (
        await post(central.url, '/api/node-login/token', {
          deviceCode: start.deviceCode,
          handoff,
        })
      ).status,
      400,
    );
    const connect = () =>
      fetch(central.url + '/api/node-login/app-session', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + grant.token },
      });
    assert.equal((await connect()).status, 400);
    assert.deepEqual(await (await status()).json(), { connected: false });
    failSession = false;
    assert.equal((await connect()).status, 200);
    assert.deepEqual(await (await status()).json(), { connected: true });
    assert.equal((await connect()).status, 401);
    time += 300001;
    assert.equal((await status()).status, 400);
  } finally {
    await close(central.server);
  }
});

test('an unconfigured Node never falls back to password authentication', async () => {
  const auth = nodeLogin({ ownerEmail: 'client@example.test' });
  const local = await listen(async (req, res) => {
    await auth.handle(req, res, new URL(req.url, 'http://local').pathname);
  });
  try {
    const state = await (await fetch(local.url + '/api/auth/session')).json();
    assert.deepEqual(state, {
      email: null,
      owner: false,
      configured: false,
      central: true,
      platform: null,
    });
    assert.equal(
      (
        await post(local.url, '/api/auth/verify', {
          email: 'client@example.test',
          password: 'anything',
          code: '123456',
        })
      ).status,
      403,
    );
    assert.equal((await post(local.url, '/api/auth/central/start')).status, 503);
  } finally {
    await close(local.server);
  }
});
