import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm, unlink, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { desktopCloudSync, syncPath } from '../desktop/cloud-sync.mjs';

test('offline copies resume, preserve edits and local deletion never deletes cloud media', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cavalry-sync-test-')),
    root = join(dir, 'files'),
    stateDir = join(dir, 'private');
  let sync,
    requests = 0;
  try {
    await mkdir(stateDir);
    for (const path of [
      '../secret',
      '/secret',
      'C:/secret',
      'folder\\secret',
      'folder/NUL.txt',
      'folder/file:stream',
      'folder/.. /secret',
    ])
      await assert.rejects(syncPath(root, path));
    const bytes = Buffer.from('cloud rendered file'),
      id = randomUUID();
    const file = {
      id,
      kind: 'render',
      path: 'Renders/movie.mp4',
      size: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      url: '/api/exports/' + id + '/video',
    };
    const manifest = { files: [file], projects: [], limits: { maxFile: 250_000_000 } };
    await writeFile(join(stateDir, id + '.part'), bytes.subarray(0, 5));
    const request = async (url, options) => {
      requests++;
      if (url === '/api/cloud/manifest') return Response.json(manifest);
      assert.equal(url, file.url);
      const start = options.headers?.Range ? Number(options.headers.Range.match(/\d+/)[0]) : 0;
      return new Response(bytes.subarray(start), {
        status: start ? 206 : 200,
        headers: start
          ? { 'Content-Range': `bytes ${start}-${bytes.length - 1}/${bytes.length}` }
          : {},
      });
    };
    sync = await desktopCloudSync({ root, stateDir, request });
    await sync.refresh();
    assert.equal(sync.snapshot().status, 'synced');
    assert.deepEqual(await readFile(join(root, file.path)), bytes);
    await writeFile(join(root, file.path), 'my local edit');
    await sync.refresh();
    assert.equal(sync.snapshot().status, 'synced');
    const conflict = (await readdir(join(root, 'Renders'))).find((name) =>
      name.includes('.local-'),
    );
    assert.equal(await readFile(join(root, 'Renders', conflict), 'utf8'), 'my local edit');
    await unlink(join(root, file.path));
    await sync.refresh();
    assert.equal(sync.snapshot().files, 0);
    await assert.rejects(readFile(join(root, file.path)), { code: 'ENOENT' });
    await sync.pause(true);
    const before = requests;
    await sync.refresh();
    assert.equal(requests, before);
    await sync.close();
    sync = await desktopCloudSync({ root, stateDir, request });
    assert.equal(sync.snapshot().status, 'paused');
  } finally {
    await sync?.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test('a new local medium uploads once and is reconciled without keeping a duplicate', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cavalry-upload-test-')),
    root = join(dir, 'files');
  let sync,
    commits = 0,
    bytes = Buffer.alloc(0),
    info;
  const projectId = randomUUID(),
    mediaPath = 'Projects/Test/Medias';
  const manifest = {
    files: [],
    projects: [{ id: projectId, path: mediaPath }],
    limits: { maxFile: 250_000_000 },
  };
  try {
    await mkdir(join(root, mediaPath), { recursive: true });
    await writeFile(join(root, mediaPath, 'original.png'), 'new media');
    const request = async (url, options) => {
      if (url === '/api/cloud/manifest') return Response.json(manifest);
      const id = url.split('/').at(-1);
      if (options.method === 'POST') {
        info = JSON.parse(options.body);
        return Response.json({ offset: bytes.length, complete: false });
      }
      if (options.method === 'PATCH') {
        bytes = Buffer.concat([bytes, options.body]);
        return Response.json({ offset: bytes.length });
      }
      assert.equal(options.method, 'PUT');
      commits++;
      manifest.files.push({
        id,
        projectId,
        kind: 'media',
        size: bytes.length,
        sha256: info.sha256,
        path: mediaPath + '/published.png',
        url: '/api/projects/' + projectId + '/assets/' + id,
      });
      return Response.json({ id });
    };
    sync = await desktopCloudSync({ root, stateDir: join(dir, 'private'), request });
    await sync.refresh();
    await sync.refresh();
    await sync.refresh();
    assert.equal(sync.snapshot().status, 'synced');
    assert.equal(commits, 1);
    assert.deepEqual(await readdir(join(root, mediaPath)), ['published.png']);
    assert.equal(await readFile(join(root, mediaPath, 'published.png'), 'utf8'), 'new media');
  } finally {
    await sync?.close();
    await rm(dir, { recursive: true, force: true });
  }
});
