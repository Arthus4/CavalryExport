import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { centralLogin, nodeLogin } from '../server/central-login.mjs';
import { desktopBrowser } from '../server/desktop-browser.mjs';
import { authorizeCompanion } from '../desktop/bridge.mjs';
const listen = async (handler) => {
  const server = createServer(handler);
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  return { server, url: 'http://127.0.0.1:' + server.address().port };
};
test('browser companion requires configured origin, same account and live central authorizations', async () => {
  let time = Date.now(),
    browserActive = true;
  const centralAuth = {
    user: (req) =>
      req.headers.cookie === 'desktop=yes'
        ? 'client@example.test'
        : req.headers.cookie === 'browser=yes' && browserActive
          ? 'client@example.test'
          : req.headers.cookie === 'other=yes'
            ? 'other@example.test'
            : null,
    accountVersion: () => 'v1',
  };
  const centralHandler = centralLogin({ auth: centralAuth, now: () => time });
  const central = await listen((req, res) =>
    centralHandler(req, res, new URL(req.url, 'http://local').pathname),
  );
  const auth = nodeLogin({
    platform: central.url,
    ownerEmail: 'client@example.test',
    now: () => time,
  });
  let local;
  local = await listen(async (req, res) => {
    if (req.headers.origin && ![central.url, local.url].includes(req.headers.origin)) {
      res.writeHead(403).end();
      return;
    }
    if (
      await desktopBrowser(req, res, {
        platform: central.url,
        url: local.url,
        auth,
      })
    )
      return;
    await auth.refresh();
    if (await auth.handle(req, res, new URL(req.url, local.url).pathname)) return;
    res.writeHead(auth.user(req) ? 200 : 401).end();
  });
  const centralFetch = (url, options = {}) =>
    fetch(url, {
      ...options,
      headers: { ...options.headers, Cookie: 'desktop=yes' },
    });
  const token = async (cookie, origin = central.url) =>
    fetch(central.url + '/api/node-login/browser-token', {
      method: 'POST',
      headers: { Cookie: cookie, Origin: origin },
    });
  const pair = async (cookie) => {
    const grant = await (await token(cookie)).json();
    return fetch(local.url + '/api/desktop/connect', {
      method: 'POST',
      headers: { Origin: central.url, 'Content-Type': 'application/json' },
      body: JSON.stringify(grant),
    });
  };
  try {
    assert.equal((await token('browser=yes', 'https://foreign.test')).status, 403);
    assert.equal((await token('')).status, 401);
    assert.equal((await pair('browser=yes')).status, 401, 'Desktop must be signed in first');
    await authorizeCompanion(local.url, central.url, centralFetch);
    assert.equal((await pair('other=yes')).status, 403);
    const paired = await pair('browser=yes');
    assert.equal(paired.status, 200);
    const capability = (await paired.json()).token;
    const headers = {
      Origin: central.url,
      Authorization: 'Bearer ' + capability,
    };
    assert.equal((await fetch(local.url + '/api/projects', { headers })).status, 200);
    assert.equal(
      (
        await fetch(local.url + '/api/projects', {
          headers: { ...headers, Origin: 'https://foreign.test' },
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await fetch(local.url + '/api/projects', {
          headers: { Origin: central.url },
        })
      ).status,
      401,
    );
    assert.equal((await fetch(local.url + '/api/auth/profile', { headers })).status, 403);
    assert.equal((await fetch(local.url + '/api/desktop/status', { headers })).status, 200);
    browserActive = false;
    time += 16000;
    assert.equal(
      (await fetch(local.url + '/api/projects', { headers })).status,
      401,
      'Browser logout revokes local access',
    );
  } finally {
    for (const item of [local, central]) {
      item.server.closeAllConnections();
      await new Promise((done) => item.server.close(done));
    }
  }
});
