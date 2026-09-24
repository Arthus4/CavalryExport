import test from 'node:test';
import { request as httpRequest } from 'node:http';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer, loadConfigFromFile } from 'vite';
import { createApp } from '../server/index.mjs';

test('development proxy preserves same-origin requests and rejects external origins', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'cavalry-proxy-'));
  const owner = 'owner@example.com';
  const auth = {
    handle: async () => false,
    user: (req) => (req.headers.cookie === owner ? owner : null),
    isActive: (email) => email === owner,
    accountVersion: () => 'v1',
  };
  const backend = await createApp({ dataDir, auth, ownerEmail: owner });
  let proxy;
  try {
    await new Promise((r) => backend.listen(0, '127.0.0.1', r));
    const target = `http://127.0.0.1:${backend.address().port}`;
    assert.equal(
      (await fetch(target + '/api/health')).status,
      200,
      'Docker healthcheck must not require a session',
    );
    const { config } = await loadConfigFromFile({
      command: 'serve',
      mode: 'development',
    });
    const configured = config.server.proxy['/api'];
    proxy = await createServer({
      ...config,
      configFile: false,
      server: {
        ...config.server,
        port: 0,
        proxy: {
          '/api': typeof configured === 'string' ? target : { ...configured, target },
        },
      },
    });
    await proxy.listen();
    const port = proxy.httpServer.address().port;
    for (const host of ['127.0.0.1', 'localhost']) {
      const request = (origin) =>
        new Promise((resolve, reject) => {
          const req = httpRequest(
            `http://127.0.0.1:${port}/api/templates`,
            {
              method: 'POST',
              headers: {
                Host: `${host}:${port}`,
                Origin: origin,
                Cookie: owner,
                'Content-Type': 'application/json',
              },
            },
            (res) => {
              res.resume();
              resolve({ status: res.statusCode });
            },
          );
          req.on('error', reject);
          req.end('{}');
        });
      assert.equal(
        (await request(`http://${host}:${port}`)).status,
        400,
        'Request must reach input validation, not origin rejection',
      );
      assert.equal((await request('http://evil.example')).status, 403);
    }
  } finally {
    await proxy?.close();
    backend.closeAllConnections();
    await new Promise((r) => backend.close(r));
    await rm(dataDir, { recursive: true, force: true });
  }
});
