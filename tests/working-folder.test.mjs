import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm, access } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { prepareWorkingFolder, workingFiles, privateMedia } from '../desktop/working-folder.mjs';

test('working folder relocation verifies files, retains originals until commit and leaves internal storage in place', async () => {
  const root = await mkdtemp(join(tmpdir(), 'cavalry-relocate-'));
  try {
    const source = join(root, 'source'),
      target = join(root, 'target');
    for (const name of ['Template', 'Medias', 'Exports', 'postgres']) {
      await mkdir(join(source, name), { recursive: true });
      await writeFile(join(source, name, 'test'), name);
    }
    await mkdir(join(source, 'Template', 'nested'), { recursive: true });
    await writeFile(join(source, 'Template', 'nested', 'video.mp4'), 'video fixture');
    await mkdir(join(source, 'Projects', 'Demo', 'Medias'), { recursive: true });
    await writeFile(join(source, 'Projects', 'Demo', 'Medias', 'clip.mp4'), 'project media');
    const finish = await prepareWorkingFolder(source, target);
    for (const name of ['Template', 'Medias', 'Exports']) {
      assert.equal(await readFile(join(source, name, 'test'), 'utf8'), name);
      assert.equal(
        await readFile(join(target, name === 'Exports' ? 'Renders' : name, 'test'), 'utf8'),
        name,
      );
    }
    await finish();
    assert.equal(
      await readFile(join(target, 'Projects', 'Demo', 'Medias', 'clip.mp4'), 'utf8'),
      'project media',
    );
    await assert.rejects(access(join(source, 'Projects', 'Demo', 'Medias', 'clip.mp4')));
    assert.equal(
      await readFile(join(target, 'Template', 'nested', 'video.mp4'), 'utf8'),
      'video fixture',
    );
    await assert.rejects(access(join(source, 'Template', 'nested', 'video.mp4')));
    await assert.rejects(access(join(source, 'Template/test')));
    assert.equal(await readFile(join(source, 'postgres/test'), 'utf8'), 'postgres');
    await assert.rejects(access(join(target, 'postgres')));
    assert.equal(workingFiles(source, source, target), join(target, 'Cavalry Export'));
    assert.equal(privateMedia(source, source, join(source, 'media')), join(source, 'media'));
    assert.notEqual(workingFiles(join(source, 'accounts/other'), source, target), target);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('legacy folders migrate under Cavalry Export and initialize an empty account', async () => {
  const root = await mkdtemp(join(tmpdir(), 'cavalry-layout-'));
  try {
    const target = workingFiles(root, root, root);
    await mkdir(join(root, 'Exports'));
    await writeFile(join(root, 'Exports', 'video.mp4'), 'render');
    await mkdir(join(root, 'renders'));
    await writeFile(join(root, 'renders', 'older.mp4'), 'old render');
    const finish = await prepareWorkingFolder(root, target);
    assert.equal(await readFile(join(target, 'Renders', 'video.mp4'), 'utf8'), 'render');
    if (process.platform === 'win32')
      assert.equal(await readFile(join(target, 'Renders', 'older.mp4'), 'utf8'), 'old render');
    await finish();
    await assert.rejects(access(join(root, 'Exports', 'video.mp4')));
    const empty = join(root, 'new-account', 'Cavalry Export');
    await (
      await prepareWorkingFolder(join(root, 'missing-legacy'), empty)
    )();
    for (const name of ['Projects', 'Template']) await access(join(empty, name));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('working folder collisions fail without replacing or deleting either file', async () => {
  const root = await mkdtemp(join(tmpdir(), 'cavalry-collision-'));
  try {
    const source = join(root, 'source'),
      target = join(root, 'target');
    await mkdir(join(source, 'Medias'), { recursive: true });
    await mkdir(join(target, 'Medias'), { recursive: true });
    await writeFile(join(source, 'Medias/file'), 'original');
    await writeFile(join(target, 'Medias/file'), 'different');
    await assert.rejects(prepareWorkingFolder(source, target), /different file/);
    assert.equal(await readFile(join(source, 'Medias/file'), 'utf8'), 'original');
    assert.equal(await readFile(join(target, 'Medias/file'), 'utf8'), 'different');
    await assert.rejects(prepareWorkingFolder(source, join(source, 'Medias/nested')), /outside/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
