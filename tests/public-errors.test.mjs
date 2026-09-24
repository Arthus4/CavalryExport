import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server/index.mjs';

test('HTTP rendering errors keep internal paths private and responses prevent framing', async () => {
  const dataDir = await mkdtemp(join(tmpdir(), 'cavalry-public-errors-'));
  const owner = 'fixture@example.test',
    detail = 'C:\\private\\secret-account\\encoder.exe token=TEST-ONLY';
  let failInspection = false,
    server;
  const renderer = {
    outputDir: join(dataDir, 'exports'),
    inspect: async () => {
      if (failInspection) throw Error(detail);
      return { duration: 1, fps: 25, start: 0, end: 24, width: 64, height: 64 };
    },
    export: async () => {
      throw Error(detail);
    },
  };
  const auth = {
    handle: async () => false,
    user: (req) => (req.headers.cookie === owner ? owner : null),
    isActive: (email) => email === owner,
    accountVersion: () => 'fixture',
  };
  try {
    server = await createApp({ dataDir, auth, ownerEmail: owner, renderer });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const url = 'http://127.0.0.1:' + server.address().port;
    const request = (path, body) =>
      fetch(url + path, {
        method: body ? 'POST' : 'GET',
        headers: {
          Cookie: owner,
          Origin: url,
          'Content-Type': 'application/json',
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
    const health = await request('/api/health');
    assert.equal(health.headers.get('x-frame-options'), 'DENY');
    assert.equal(health.headers.get('content-security-policy'), "frame-ancestors 'none'");
    assert.equal(health.headers.get('referrer-policy'), 'no-referrer');
    const template = {
      name: 'Fixture',
      filename: 'fixture.cv',
      source: (await readFile(new URL('./fixtures/text-animation.cv', import.meta.url))).toString(
        'base64',
      ),
      duration: 1,
      inputs: [],
    };
    const imported = await request('/api/templates', template);
    assert.equal(imported.status, 201);
    const t = await imported.json();
    const started = await request('/api/exports', {
      blocks: [{ templateId: t.id, values: {} }],
    });
    assert.equal(started.status, 202);
    const { id } = await started.json(),
      status = await (await request('/api/exports/' + id)).json();
    assert.equal(status.status, 'failed');
    assert.match(status.error, /Rendering failed/);
    assert.ok(!JSON.stringify(status).includes('private'));
    assert.ok(!JSON.stringify(status).includes('TEST-ONLY'));
    failInspection = true;
    const rejected = await request('/api/templates', template);
    assert.equal(rejected.status, 400);
    const error = await rejected.json();
    assert.match(error.error, /could not read/);
    assert.ok(!JSON.stringify(error).includes('private'));
    assert.ok(!JSON.stringify(error).includes('TEST-ONLY'));
  } finally {
    if (server?.listening) await new Promise((resolve) => server.close(resolve));
    await rm(dataDir, { recursive: true, force: true });
  }
});
