import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { accountProjects, accountProjectRepository } from '../server/account-projects.mjs';
import { desktopSignaling } from '../server/desktop-signaling.mjs';
const blank = () => ({
  id: randomUUID(),
  name: 'Private montage',
  updatedAt: 1,
  resolution: 'landscape',
  trackNames: ['Video', 'Audio'],
  motionBlocks: [],
  overlayBlocks: [],
  videoMediaBlocks: [],
  audioBlocks: [],
  sources: [],
  compFields: {},
});

test('central montage documents persist per account; media bytes, forged owners and stale revisions are rejected', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cavalry-central-doc-'));
  let server;
  try {
    const handler = accountProjects({
      dir,
      auth: { user: (req) => ({ a: 'alice', b: 'bob' })[req.headers.cookie] },
      templatesFor: () => new Map(),
    });
    server = createServer(
      (req, res) => void handler(req, res, new URL(req.url, 'http://localhost').pathname),
    );
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const base = 'http://127.0.0.1:' + server.address().port;
    const request = (path, method = 'GET', value, cookie = 'a', sameOrigin = true) =>
      fetch(base + '/api/account/projects' + path, {
        method,
        headers: {
          Cookie: cookie,
          'Content-Type': 'application/json',
          ...(sameOrigin ? { Origin: base } : {}),
        },
        ...(value ? { body: JSON.stringify(value) } : {}),
      });
    const project = blank();
    const created = await request('/' + project.id, 'PUT', {
      project,
      revision: null,
    });
    assert.equal(created.status, 200);
    let saved = await created.json();
    assert.equal((await request('/' + project.id, 'GET', undefined, 'b')).status, 404);
    assert.equal(
      (await request('/' + project.id, 'PUT', { project, revision: saved.revision }, 'a', false))
        .status,
      403,
    );
    assert.equal(
      (
        await request('/' + project.id, 'PUT', {
          project: { ...project, client_id: 'bob' },
          revision: saved.revision,
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await request('/' + project.id, 'PUT', {
          project,
          revision: randomUUID(),
        })
      ).status,
      409,
    );
    const media = {
      id: randomUUID(),
      assetId: randomUUID(),
      name: 'local.png',
      type: 'image',
    };
    assert.equal(
      (
        await request('/' + project.id, 'PUT', {
          project: {
            ...project,
            sources: [{ ...media, url: 'file:///C:/secret' }],
          },
          revision: saved.revision,
        })
      ).status,
      400,
    );
    const updated = await request('/' + project.id, 'PUT', {
      project: { ...project, sources: [media] },
      revision: saved.revision,
    });
    assert.equal(updated.status, 200);
    saved = await updated.json();
    const reopened = accountProjectRepository(dir);
    assert.deepEqual((await reopened.get('alice', project.id)).sources, [
      { ...media, hasAudio: false },
    ]);
    assert.deepEqual(await reopened.list('bob'), []);
    assert.equal(
      (await request('/' + project.id, 'DELETE', { revision: saved.revision })).status,
      200,
    );
    assert.deepEqual(
      await reopened.import('alice', project),
      { deleted: true },
      'legacy import cannot resurrect a deleted montage',
    );
    const files = await readdir(dir, { recursive: true });
    assert.equal(
      files.some((f) => f.includes('media')),
      false,
    );
  } finally {
    await new Promise((r) => server?.close(r) ?? r());
    await rm(dir, { recursive: true, force: true });
  }
});

test('remote signaling is account isolated, expires offline desktops, and revokes existing connections', async () => {
  let time = 100000,
    enabled = true;
  const auth = {
    user: (req) =>
      req.headers.cookie === 'a' && enabled ? 'alice' : req.headers.cookie === 'b' ? 'bob' : null,
  };
  const handler = desktopSignaling({ auth, now: () => time, stun: '' });
  const server = createServer(
    (req, res) => void handler(req, res, new URL(req.url, 'http://localhost').pathname),
  );
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const request = (path, method = 'GET', value, cookie = 'a') =>
    fetch(base + '/api/desktop-links' + path, {
      method,
      headers: {
        Cookie: cookie,
        Origin: base,
        'Content-Type': 'application/json',
      },
      ...(value ? { body: JSON.stringify(value) } : {}),
    });
  try {
    const device = await (await request('/register', 'POST', { name: 'Home PC' })).json();
    assert.equal((await (await request('')).json()).devices.length, 1);
    assert.deepEqual((await (await request('', 'GET', undefined, 'b')).json()).devices, []);
    assert.equal(
      (
        await request(
          '/connect',
          'POST',
          { device: device.id, offer: { type: 'offer', sdp: 'v=0\r\n' } },
          'b',
        )
      ).status,
      404,
    );
    const link = await (
      await request('/connect', 'POST', {
        device: device.id,
        offer: { type: 'offer', sdp: 'v=0\r\n' },
      })
    ).json();
    assert.equal(
      (await request('/' + device.id + '/heartbeat', 'POST', { key: 'forged' })).status,
      404,
    );
    assert.equal((await request('/connections/' + link.id, 'GET', undefined, 'b')).status, 404);
    const beat = await (
      await request('/' + device.id + '/heartbeat', 'POST', { key: device.key })
    ).json();
    assert.equal(beat.offers[0].id, link.id);
    assert.equal(
      (
        await request('/' + device.id + '/answer', 'POST', {
          key: device.key,
          id: link.id,
          answer: { type: 'answer', sdp: 'v=0\r\n' },
        })
      ).status,
      200,
    );
    assert.equal((await (await request('/connections/' + link.id)).json()).answer.type, 'answer');
    time += 21000;
    assert.deepEqual((await (await request('')).json()).devices, []);
    assert.equal((await request('/connections/' + link.id)).status, 404);
    enabled = false;
    assert.equal((await request('')).status, 401);
  } finally {
    await new Promise((r) => server.close(r));
  }
});

test('legacy desktop migration retains media and never overwrites or resurrects central documents', async () => {
  const { PGlite } = await import('@electric-sql/pglite');
  const { migrate, projectRepository } = await import('../server/byoc/postgres.mjs');
  const { centralProjectRepository } =
    await import('../server/byoc/central-project-repository.mjs');
  const dir = await mkdtemp(join(tmpdir(), 'cavalry-migration-')),
    db = new PGlite();
  try {
    await db.waitReady;
    await migrate(db);
    const local = projectRepository(db),
      central = accountProjectRepository(dir),
      project = blank(),
      owner = 'alice';
    await local.save(owner, project, null);
    const media = {
      id: randomUUID(),
      name: 'local.png',
      type: 'image',
      size: 32,
      sha256: 'a'.repeat(64),
    };
    await local.addAsset(owner, project.id, media);
    const request = {
      owner,
      call: async (path, method, b) => {
        if (path.endsWith('/import')) return central.import(owner, b.project);
        if (!path) return { projects: await central.list(owner) };
        if (method === 'DELETE') return central.remove(owner, path.slice(1), b.revision);
        return central.get(owner, path.slice(1));
      },
    };
    const repo = centralProjectRepository({ local, db, request });
    const list = await repo.list(owner);
    assert.equal(list[0].name, project.name);
    assert.equal((await repo.asset(owner, project.id, media.id)).name, media.name);
    assert.equal(
      (await local.list(owner)).length,
      1,
      'original document retained for migration safety',
    );
    await assert.rejects(repo.list('bob'), /Account mismatch/);
    await central.remove(owner, project.id, list[0].revision);
    const restarted = centralProjectRepository({ local, db, request });
    assert.deepEqual(await restarted.list(owner), []);
    assert.equal(
      (await repo.asset(owner, project.id, media.id)).name,
      media.name,
      'central deletion does not reach local media',
    );
  } finally {
    await db.close();
    await rm(dir, { recursive: true, force: true });
  }
});
