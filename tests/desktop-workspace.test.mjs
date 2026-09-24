import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { workspaceForAccount } from '../desktop/workspace.mjs';
test('desktop keeps original data and separates central accounts and issuers', async () => {
  const root = await mkdtemp(join(tmpdir(), 'cavalry-accounts-')),
    platform = 'https://cavalry.example';
  try {
    assert.equal(await workspaceForAccount(root, platform, 'first@example.test'), root);
    await writeFile(
      join(root, 'desktop-owner'),
      JSON.stringify({ email: 'first@example.test', platform }),
    );
    assert.equal(await workspaceForAccount(root, platform, 'first@example.test'), root);
    const client = await workspaceForAccount(root, platform, 'client@example.test');
    assert.notEqual(client, root);
    assert.equal(client, await workspaceForAccount(root, platform, 'CLIENT@example.test'));
    assert.notEqual(
      client,
      await workspaceForAccount(root, 'https://other.example', 'client@example.test'),
    );
    assert.notEqual(client, await workspaceForAccount(root, platform, 'another@example.test'));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
