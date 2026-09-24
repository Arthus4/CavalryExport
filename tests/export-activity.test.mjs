import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { migrate } from '../server/byoc/postgres.mjs';
import { createApp } from '../server/index.mjs';
import { exportActivity, exportFile } from '../server/export-activity.mjs';

test('export activity and file reveal isolate accounts and retain interrupted renders after restart', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cavalry-activity-')),
    db = new PGlite();
  let server;
  try {
    await migrate(db);
    const alice = randomUUID(),
      bob = randomUUID(),
      interrupted = randomUUID();
    for (const [owner, id, status] of [
      ['alice', alice, 'complete'],
      ['bob', bob, 'complete'],
      ['alice', interrupted, 'rendering'],
    ]) {
      await db.query(
        'INSERT INTO cavalry_jobs(owner,id,project_id,revision,request_key,format,status) VALUES($1,$2,$3,$4,$5,$6,$7)',
        [owner, id, randomUUID(), randomUUID(), id, 'landscape', status],
      );
    }
    await db.query('UPDATE cavalry_jobs SET project_name=$1 WHERE id=$2', [
      'Summer project',
      alice,
    ]);
    server = await createApp({
      dataDir: dir,
      database: db,
      mode: 'node',
      renderer: { outputDir: join(dir, 'exports') },
      ownerEmail: 'alice',
      auth: {
        handle: async () => false,
        user: (req) => (['alice', 'bob'].includes(req.headers.cookie) ? req.headers.cookie : null),
        isActive: () => true,
      },
    });
    await new Promise((done) => server.listen(0, '127.0.0.1', done));
    const url = 'http://127.0.0.1:' + server.address().port;
    assert.equal((await fetch(url + '/api/exports')).status, 401);
    assert.equal(
      (
        await fetch(url + '/api/exports', {
          headers: { Cookie: 'alice', Origin: 'https://foreign.example' },
        })
      ).status,
      403,
    );
    const response = await fetch(url + '/api/exports', {
      headers: { Cookie: 'alice' },
    });
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const activity = await response.json();
    assert.equal(activity.jobs.length, 2);
    assert.equal(
      activity.jobs.some((job) => job.id === bob),
      false,
    );
    const complete = activity.jobs.find((job) => job.id === alice),
      failed = activity.jobs.find((job) => job.id === interrupted);
    assert.equal(complete.progress, 100);
    assert.equal(complete.name, 'Summer project');
    assert.equal(complete.kind, 'export');
    assert.equal(complete.file, join(dir, 'exports', alice + '.mp4'));
    assert.ok(complete.receivedAt);
    assert.equal(failed.status, 'failed');
    assert.equal(failed.file, null);
    assert.match(failed.error, /restarted/);
    assert.equal(server.exportFile('alice', bob), null);
    assert.equal(server.exportFile('alice', '../../secret'), null);
    assert.equal(server.exportFile('alice', interrupted), null);
    assert.equal(server.exportFile('alice', alice), complete.file);
    assert.deepEqual(
      (await (await fetch(url + '/api/exports', { headers: { Cookie: 'bob' } })).json()).jobs.map(
        (job) => job.id,
      ),
      [bob],
    );
    const assetId = randomUUID(),
      projectId = randomUUID();
    await db.query(
      'INSERT INTO cavalry_assets(owner,project_id,id,name,media_type,size,sha256,project_name) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
      ['alice', projectId, assetId, 'photo.png', 'image', 5, 'fixture', 'Summer project'],
    );
    const imports = (
      await (await fetch(url + '/api/exports', { headers: { Cookie: 'alice' } })).json()
    ).jobs;
    const imported = imports.find((job) => job.id === assetId);
    assert.equal(imported.kind, 'import');
    assert.equal(imported.name, 'Summer project');
    assert.equal(imported.fileName, 'photo.png');
    assert.equal(await server.activityFile('alice', assetId), imported.file);
    assert.equal(await server.activityFile('bob', assetId), null);
    assert.equal(await server.activityFile('alice', '../../secret'), null);
  } finally {
    if (server) {
      server.closeAllConnections();
      await new Promise((done) => server.close(done));
    }
    await db.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test('activity is bounded, newest first and omits internal render payloads', () => {
  const jobs = new Map(
    Array.from({ length: 40 }, (_, i) => [
      String(i),
      {
        id: String(i),
        owner: 'alice',
        status: 'rendering',
        progress: 200,
        created_at: new Date(1000 * i).toISOString(),
        requestKey: 'private',
        file: 'unfinished.mp4',
      },
    ]),
  );
  const activity = exportActivity(jobs, 'alice');
  assert.equal(activity.length, 30);
  assert.equal(activity[0].id, '39');
  assert.equal(activity[29].id, '10');
  assert.equal(activity[0].file, null);
  assert.equal(activity[0].progress, 100);
  assert.ok(!JSON.stringify(activity).includes('private'));
});

test('activity expires after 48 hours without deleting files or active renders', () => {
  const now = Date.now();
  const jobs = new Map([
    [
      'old',
      {
        id: 'old',
        owner: 'alice',
        status: 'complete',
        file: 'kept.mp4',
        created_at: new Date(now - 49 * 3600000).toISOString(),
      },
    ],
    [
      'recent',
      {
        id: 'recent',
        owner: 'alice',
        status: 'complete',
        created_at: new Date(now - 47 * 3600000).toISOString(),
      },
    ],
    [
      'active',
      {
        id: 'active',
        owner: 'alice',
        status: 'rendering',
        created_at: new Date(now - 49 * 3600000).toISOString(),
      },
    ],
  ]);
  assert.deepEqual(
    exportActivity(jobs, 'alice').map((job) => job.id),
    ['recent', 'active'],
  );
  assert.equal(exportFile(jobs, 'alice', 'old'), 'kept.mp4');
  assert.equal(jobs.size, 3);
});
