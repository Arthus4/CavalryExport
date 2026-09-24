import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { migrate } from '../server/byoc/postgres.mjs';
import { createApp } from '../server/index.mjs';

test('cloud media survives interrupted uploads, isolates accounts and verifies content before publication', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cavalry-cloud-test-')),
    db = new PGlite();
  let server, base;
  const auth = {
    handle: async () => false,
    isActive: () => true,
    user: (req) => (['alice', 'bob'].includes(req.headers.cookie) ? req.headers.cookie : null),
  };
  const start = async () => {
    server = await createApp({
      mode: 'cloud',
      dataDir: dir,
      database: db,
      auth,
      ownerEmail: 'alice',
      renderer: { outputDir: join(dir, 'exports') },
    });
    await new Promise((done) => server.listen(0, '127.0.0.1', done));
    base = 'http://127.0.0.1:' + server.address().port;
  };
  const stop = async () => {
    if (!server) return;
    await server.drain();
    server.closeAllConnections();
    await new Promise((done) => server.close(done));
    server = null;
  };
  const request = (path, method = 'GET', value, owner = 'alice', headers = {}) =>
    fetch(base + path, {
      method,
      headers: {
        Cookie: owner,
        Origin: base,
        'Content-Type': Buffer.isBuffer(value) ? 'application/octet-stream' : 'application/json',
        ...headers,
      },
      ...(value === undefined
        ? {}
        : { body: Buffer.isBuffer(value) ? value : JSON.stringify(value) }),
    });
  try {
    await migrate(db);
    await start();
    assert.equal((await (await request('/api/deployment')).json()).cloud, true);
    assert.equal((await request('/api/cloud/manifest', 'GET', undefined, '')).status, 401);
    const project = {
      id: randomUUID(),
      name: 'Offline media',
      updatedAt: 1,
      resolution: 'landscape',
      trackNames: ['Video'],
      motionBlocks: [],
      overlayBlocks: [],
      videoMediaBlocks: [],
      audioBlocks: [],
      sources: [],
      compFields: {},
    };
    assert.equal(
      (await request('/api/projects/' + project.id, 'PUT', { project, revision: null })).status,
      200,
    );
    const bytes = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a2ioAAAAASUVORK5CYII=',
      'base64',
    );
    const info = {
      projectId: project.id,
      name: 'photo.png',
      size: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex'),
    };
    const upload = '/api/cloud/uploads/' + randomUUID();
    assert.equal(
      (await request(upload, 'POST', info, 'alice', { Origin: 'https://foreign.example' })).status,
      403,
    );
    assert.equal((await request(upload, 'POST', info, 'bob')).status, 404);
    assert.equal((await request(upload, 'POST', info)).status, 200);
    assert.equal(
      (await request(upload, 'PATCH', bytes.subarray(0, 16), 'alice', { 'Upload-Offset': '0' }))
        .status,
      200,
    );
    assert.equal((await request(upload, 'PUT', {})).status, 409);
    await stop();
    await start();
    assert.equal((await (await request(upload, 'POST', info)).json()).offset, 16);
    assert.equal(
      (await request(upload, 'PATCH', bytes.subarray(16), 'alice', { 'Upload-Offset': '0' }))
        .status,
      409,
    );
    assert.equal(
      (await request(upload, 'PATCH', bytes.subarray(16), 'alice', { 'Upload-Offset': '16' }))
        .status,
      200,
    );
    assert.equal((await request(upload, 'PUT', {})).status, 200);
    assert.equal((await request(upload, 'PUT', {})).status, 200, 'commit is idempotent');
    const manifest = await (await request('/api/cloud/manifest')).json();
    assert.equal(manifest.files.length, 1);
    assert.ok(
      Number.isFinite(manifest.files[0].createdAt) && manifest.files[0].createdAt > 0,
      'cloud files expose an upload date for recent sorting',
    );
    assert.equal(
      (await (await request('/api/cloud/manifest', 'GET', undefined, 'bob')).json()).files.length,
      0,
    );
    assert.equal((await request(manifest.files[0].url, 'GET', undefined, 'bob')).status, 404);
    const response = await request(manifest.files[0].url, 'GET', undefined, 'alice', {
      Range: 'bytes=16-',
    });
    assert.equal(response.status, 206);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes.subarray(16));
    const saved = await (await request('/api/account/projects/' + project.id)).json();
    assert.equal(saved.sources.length, 1, 'browser and companion share project revisions');
    const bad = '/api/cloud/uploads/' + randomUUID();
    await request(bad, 'POST', { ...info, sha256: '0'.repeat(64) });
    await request(bad, 'PATCH', bytes, 'alice', { 'Upload-Offset': '0' });
    assert.equal((await request(bad, 'PUT', {})).status, 409);
    assert.equal((await (await request('/api/cloud/manifest')).json()).files.length, 1);
    const cloudFile = manifest.files[0],
      trashUrl = '/api/cloud/files/media/' + cloudFile.id;
    assert.equal(
      (await request(trashUrl, 'DELETE', { sha256: cloudFile.sha256 }, 'bob')).status,
      404,
    );
    assert.equal((await request(trashUrl, 'DELETE', { sha256: '0'.repeat(64) })).status, 409);
    assert.equal(
      (
        await request(trashUrl, 'DELETE', { sha256: cloudFile.sha256 }, 'alice', {
          Origin: 'https://foreign.example',
        })
      ).status,
      403,
    );
    assert.equal((await request(trashUrl, 'DELETE', { sha256: cloudFile.sha256 })).status, 200);
    assert.equal((await (await request('/api/cloud/manifest')).json()).files.length, 0);
    assert.ok((await (await request('/api/cloud/files')).json()).files[0].trashedAt);
    assert.equal(
      (await request(cloudFile.url)).status,
      200,
      'existing montages retain their media',
    );
    await stop();
    await start();
    assert.equal(
      (await (await request('/api/cloud/manifest')).json()).files.length,
      0,
      'trash survives restart',
    );
    assert.equal((await request(trashUrl, 'POST', { sha256: cloudFile.sha256 })).status, 200);
    assert.equal((await (await request('/api/cloud/manifest')).json()).files.length, 1);
    assert.ok(
      await readFile(
        join(
          dir,
          'projects',
          createHash('sha256').update('alice').digest('hex'),
          project.id + '.json',
        ),
      ),
    );
  } finally {
    await stop();
    await db.close();
    await rm(dir, { recursive: true, force: true });
  }
});
