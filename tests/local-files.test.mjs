import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, readFile, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import ffmpeg from '../server/ffmpeg.mjs';
import { localFiles } from '../server/local-files.mjs';
import { Renderer } from '../server/renderer.mjs';
import { PGlite } from '@electric-sql/pglite';
import { migrate } from '../server/byoc/postgres.mjs';
import { createApp } from '../server/index.mjs';
import { nodeProjects } from '../server/byoc/projects.mjs';
import { randomUUID } from 'node:crypto';
const exec = promisify(execFile);

test('folder imports and uploaded files share authenticated project storage and byte-range playback', async () => {
  const root = await mkdtemp(join(tmpdir(), 'cavalry-folder-api-')),
    db = new PGlite();
  let server;
  try {
    await migrate(db);
    const files = await localFiles(root, 'owner');
    const id = randomUUID(),
      projectInfo = { id, name: 'Folder project' };
    const folders = await files.project('owner', projectInfo);
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a6QAAAABJRU5ErkJggg==',
      'base64',
    );
    await writeFile(join(folders.media, 'folder.png'), png);
    await writeFile(join(files.paths.motion, 'texture.png'), png);
    server = await createApp({
      dataDir: root,
      database: db,
      mode: 'node',
      localFiles: files,
      renderer: { outputDir: files.paths.exports },
      auth: {
        handle: async () => false,
        user: (req) => (req.headers.cookie === 'owner' ? 'owner' : null),
        isActive: () => true,
      },
    });
    await new Promise((done) => server.listen(0, '127.0.0.1', done));
    const base = 'http://127.0.0.1:' + server.address().port;
    const headers = { Cookie: 'owner', Origin: base, 'Content-Type': 'application/json' };
    const project = {
      id,
      name: 'Folder project',
      resolution: 'landscape',
      trackNames: ['Track 1'],
      motionBlocks: [],
      overlayBlocks: [],
      audioBlocks: [],
      videoMediaBlocks: [],
      sources: [],
      compFields: {},
    };
    assert.equal(
      (
        await fetch(base + '/api/projects/' + id, {
          method: 'PUT',
          headers,
          body: JSON.stringify({ project, revision: null }),
        })
      ).status,
      200,
    );
    const path = base + '/api/projects/' + id + '/local-media';
    assert.equal((await fetch(path)).status, 401);
    const first = await (await fetch(path, { headers })).json();
    assert.equal(first.sources.length, 1);
    const source = first.sources[0];
    assert.equal(source.name, 'folder.png');
    assert.equal(source.duration, 10);
    assert.equal(
      (await (await fetch(path, { headers })).json()).sources[0].assetId,
      source.assetId,
    );
    const range = await fetch(base + source.url, { headers: { ...headers, Range: 'bytes=0-7' } });
    assert.equal(range.status, 206);
    assert.deepEqual(Buffer.from(await range.arrayBuffer()), png.subarray(0, 8));
    const motion = base + '/api/projects/motion-assets/texture.png';
    assert.equal((await fetch(motion)).status, 403);
    assert.deepEqual(Buffer.from(await (await fetch(motion, { headers })).arrayBuffer()), png);
    const upload = await fetch(base + '/api/projects/' + id + '/assets', {
      method: 'POST',
      headers: {
        ...headers,
        'Content-Type': 'application/octet-stream',
        'X-File-Name': 'browser.png',
        'X-Media-Type': 'image',
      },
      body: png,
    });
    assert.equal(upload.status, 201);
    const uploaded = await upload.json();
    assert.ok(
      (await files.scan('owner', projectInfo)).files.some((file) =>
        file.name.startsWith('browser'),
      ),
    );
    const again = await (await fetch(path, { headers })).json();
    assert.equal(new Set(again.sources.map((s) => s.assetId)).size, again.sources.length);
    // An upgrade must restore old imports before a Studio project is opened.
    await rm(join(folders.media, 'browser.png'));
    const restarted = await nodeProjects({
      db,
      dir: root,
      auth: {},
      templatesFor: () => new Map(),
      renderer: { outputDir: files.paths.exports },
      jobs: new Map(),
      localFiles: files,
    });
    assert.ok((await restarted.importActivity('owner')).some((job) => job.id === uploaded.id));
    assert.deepEqual(await readFile(join(folders.media, 'browser.png')), png);
    assert.equal(
      await restarted.importFile('owner', uploaded.id),
      join(folders.media, 'browser.png'),
    );
    assert.equal(await restarted.importFile('other', uploaded.id), null);
    await restarted.drain();
  } finally {
    server?.closeAllConnections();
    if (server) await new Promise((done) => server.close(done));
    await db.close();
    await rm(root, { recursive: true, force: true });
  }
});

test('local folders reject traversal, other accounts and unsupported files', async () => {
  const root = await mkdtemp(join(tmpdir(), 'cavalry-folders-'));
  try {
    const files = await localFiles(root, 'owner');
    const project = { id: randomUUID(), name: 'Source project' },
      folders = await files.project('owner', project);
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a6QAAAABJRU5ErkJggg==',
      'base64',
    );
    await writeFile(join(folders.media, 'photo.png'), png);
    await writeFile(join(folders.media, 'bad.mp4'), 'not a video');
    const scan = await files.scan('owner', project);
    assert.equal(scan.files.length, 1);
    assert.equal(scan.files[0].name, 'photo.png');
    assert.equal(scan.files[0].duration, 10);
    assert.deepEqual(scan.errors, ['bad.mp4']);
    await assert.rejects(files.scan('other', project), /account/);
    await assert.rejects(files.motion('owner', '../photo.png'), /filename/);
    await assert.rejects(files.motion('owner', 'C:\\photo.png'), /filename/);
    await assert.rejects(files.motion('owner', 'test.html'), /Unsupported/);
    await files.publish('owner', scan.files[0].path, 'photo.png', scan.files[0].sha256, project);
    await files.publish('owner', scan.files[0].path, 'photo.png', scan.files[0].sha256, project);
    assert.equal((await files.scan('owner', project)).files.length, 1);
    try {
      await symlink(join(folders.media, 'photo.png'), join(files.paths.motion, 'escape.png'));
      await assert.rejects(files.motion('owner', 'escape.png'), /regular files/);
    } catch (error) {
      if (error.code !== 'EPERM') throw error;
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test(
  'a local video named in a Cavalry scene plays different decoded frames',
  { timeout: 120000 },
  async () => {
    const root = await mkdtemp(join(tmpdir(), 'cavalry-local-video-'));
    try {
      const files = await localFiles(root, 'owner');
      await exec(ffmpeg, [
        '-v',
        'error',
        '-f',
        'lavfi',
        '-i',
        'testsrc2=size=320x180:rate=25:duration=2',
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        join(files.paths.motion, 'local-video.mp4'),
      ]);
      const renderer = new Renderer({ outputDir: files.paths.exports });
      renderer.localFiles = files;
      const scene = {
        source: (await readFile(new URL('./fixtures/local-video.cv', import.meta.url))).toString(
          'base64',
        ),
        inputs: [],
      };
      await renderer.withPage(async (page) => {
        await page.evaluate((scene) => window.engine.open(scene), scene);
        const first = await page.evaluate(() => window.engine.frame(0));
        const last = await page.evaluate(() => window.engine.frame(20));
        assert.notEqual(first, last, 'Local motion footage must change with the timeline');
        assert.ok(
          Buffer.from(first, 'base64').length > 1000,
          'Video must be visible, not an empty shader',
        );
      });
      const output = await renderer.export([{ ...scene, duration: 1 }], 'local-motion', () => {});
      const { stdout } = await exec(ffmpeg, ['-v', 'error', '-i', output, '-f', 'framemd5', '-']);
      const frames = stdout.split('\n').filter((line) => line.startsWith('0,'));
      assert.equal(frames.length, 25);
      assert.ok(new Set(frames.map((line) => line.split(',').at(-1))).size > 1);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
);
