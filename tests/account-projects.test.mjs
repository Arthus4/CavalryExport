import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { accountProjects, accountProjectRepository } from '../server/account-projects.mjs';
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
