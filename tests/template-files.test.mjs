import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm, access } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID, createHash } from 'node:crypto';
import { createApp } from '../server/index.mjs';
import { syncTemplateFiles } from '../server/template-files.mjs';
import { templateResources } from '../desktop/bridge.mjs';

test('admin resource replacements sync only to the assigned client Template folder', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cavalry-template-sync-'));
  let server;
  try {
    server = await createApp({
      dataDir: dir,
      ownerEmail: 'admin',
      auth: {
        handle: async () => false,
        user: (req) =>
          ['admin', 'alice', 'bob'].includes(req.headers.cookie) ? req.headers.cookie : null,
        isActive: (user) => ['admin', 'alice', 'bob'].includes(user),
      },
    });
    await new Promise((done) => server.listen(0, '127.0.0.1', done));
    const url = 'http://127.0.0.1:' + server.address().port;
    const footage = Buffer.from('00000018667479706d7034320000000069736f6d6d703432', 'hex');
    const upload = async (data) => {
      const response = await fetch(url + '/api/admin/backgrounds?client=alice&name=movie.mp4', {
        method: 'POST',
        headers: { Cookie: 'admin', Origin: url, 'Content-Type': 'application/octet-stream' },
        body: data,
      });
      assert.equal(response.status, 201);
      return response.json();
    };
    const first = await upload(footage);
    assert.equal((await fetch(url + '/api/account/template-assets')).status, 403);
    const bob = await (
      await fetch(url + '/api/account/template-assets?client=alice', { headers: { Cookie: 'bob' } })
    ).json();
    assert.deepEqual(bob.assets, []);
    assert.equal(
      (
        await fetch(url + '/api/account/template-assets?id=' + first.id, {
          headers: { Cookie: 'bob' },
        })
      ).status,
      404,
    );
    const root = join(dir, 'Template');
    await mkdir(root);
    await writeFile(join(root, 'manual.png'), 'keep');
    const template = {
      id: randomUUID(),
      source: Buffer.from('test cv').toString('base64'),
      assets: [],
    };
    const resources = () =>
      templateResources((path) => fetch(url + path, { headers: { Cookie: 'alice' } }), 'alice');
    await syncTemplateFiles(root, [template], resources);
    assert.deepEqual(await readFile(join(root, 'movie.mp4')), footage);
    assert.equal(await readFile(join(root, template.id + '.cv'), 'utf8'), 'test cv');
    const changed = Buffer.concat([footage, Buffer.from('next')]);
    await upload(changed);
    await syncTemplateFiles(root, [template], resources);
    assert.deepEqual(await readFile(join(root, 'movie.mp4')), changed);
    const list = await resources();
    assert.equal(list.assets.length, 1);
    assert.equal(list.assets[0].sha256, createHash('sha256').update(changed).digest('hex'));
    await syncTemplateFiles(root, [], async () => ({ assets: [], download: () => {} }));
    await assert.rejects(access(join(root, 'movie.mp4')));
    assert.equal(await readFile(join(root, 'manual.png'), 'utf8'), 'keep');
    await assert.rejects(
      syncTemplateFiles(root, [
        { ...template, assets: [{ filename: '../escape.png', source: 'dGVzdA==' }] },
      ]),
      /Invalid/,
    );
  } finally {
    server?.closeAllConnections();
    if (server) await new Promise((done) => server.close(done));
    await rm(dir, { recursive: true, force: true });
  }
});
