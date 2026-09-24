import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, rm, symlink, access } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { localFiles } from '../server/local-files.mjs';
import { explorerEntries } from '../desktop/explorer-folder.mjs';

test('project folders use names, separate duplicates and preserve files across rename and restart', async () => {
  const root = await mkdtemp(join(tmpdir(), 'cavalry-project-folders-'));
  try {
    const files = await localFiles(join(root, 'Cavalry Export'), 'owner', root);
    const a = { id: randomUUID(), name: 'Summer campaign' },
      b = { id: randomUUID(), name: a.name };
    const [first, second] = await Promise.all([
      files.project('owner', a),
      files.project('owner', b),
    ]);
    assert.equal(first.root, join(root, 'Cavalry Export', 'Projects', 'Summer campaign'));
    assert.notEqual(first.root, second.root);
    await writeFile(join(first.media, 'video.mp4'), 'video');
    const renamed = await files.project('owner', { ...a, name: 'Winter campaign' });
    assert.equal(await readFile(join(renamed.media, 'video.mp4'), 'utf8'), 'video');
    await assert.rejects(access(first.root));
    const reopened = await localFiles(join(root, 'Cavalry Export'), 'owner', root);
    assert.deepEqual(await reopened.project('owner', { ...a, name: 'Winter campaign' }), renamed);
    await assert.rejects(files.project('other', a), /account/);
    const safe = await files.project('owner', { id: randomUUID(), name: '../CON:movie' });
    assert.equal(
      safe.root.startsWith(join(root, 'Cavalry Export', 'Projects') + '\\') ||
        safe.root.startsWith(join(root, 'Cavalry Export', 'Projects') + '/'),
      true,
    );
    const linked = { id: randomUUID(), name: 'Linked project' };
    const folder = await files.project('owner', linked);
    await rm(folder.media, { recursive: true });
    try {
      await symlink(root, folder.media, process.platform === 'win32' ? 'junction' : 'dir');
      await assert.rejects(files.project('owner', linked), /links/);
    } catch (e) {
      if (e.code !== 'EPERM') throw e;
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('Explorer registration uses only app-owned current-user keys and an explicit folder target', () => {
  const folder = join(tmpdir(), 'Cavalry Export'),
    executable = join(tmpdir(), 'Cavalry.exe');
  const entries = explorerEntries(folder, executable);
  assert.ok(entries.every(([key]) => key.startsWith('HKCU\\')));
  assert.equal(entries.find(([, name]) => name === 'TargetFolderPath')[3], folder);
  assert.throws(() => explorerEntries('../elsewhere', executable), /Invalid/);
});
