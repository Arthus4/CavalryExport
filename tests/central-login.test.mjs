import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { centralLogin } from '../server/central-login.mjs';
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
