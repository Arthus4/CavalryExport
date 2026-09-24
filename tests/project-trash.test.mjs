import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { accountProjectRepository } from '../server/account-projects.mjs';
import { migrate, projectRepository } from '../server/byoc/postgres.mjs';
import { hash } from '../server/byoc/http.mjs';
const day = 86400000;
const document = () => ({ id: randomUUID(), name: 'Keep me', updatedAt: 1, sources: [] });

test('account trash restores before 30 days, expires payloads and prevents stale resurrection', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cavalry-trash-'));
  let now = Date.now();
  const repo = accountProjectRepository(dir, { now: () => now });
  try {
    const p = document();
    const saved = await repo.save('alice', p, null);
    await repo.remove('alice', p.id, saved.revision);
    assert.deepEqual(await repo.list('alice'), []);
    assert.deepEqual(await repo.listTrash('bob'), []);
    const [trashed] = await repo.listTrash('alice');
    assert.equal(trashed.name, p.name);
    await assert.rejects(repo.restore('bob', p.id, trashed.revision));
    await assert.rejects(repo.save('alice', p, saved.revision));
    now += 29 * day;
    const restored = await repo.restore('alice', p.id, trashed.revision);
    assert.equal((await repo.get('alice', p.id)).name, p.name);
    await repo.remove('alice', p.id, restored.revision);
    const [again] = await repo.listTrash('alice');
    now += 30 * day;
    assert.deepEqual(await repo.listTrash('alice'), []);
    await assert.rejects(repo.restore('alice', p.id, again.revision));
    await repo.purgeTrash();
    const stored = JSON.parse(await readFile(join(dir, hash('alice'), p.id + '.json')));
    assert.equal(stored.document, undefined);
    assert.equal(stored.history, undefined);
    assert.deepEqual(await repo.import('alice', p), { deleted: true });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('node trash keeps documents restorable and clears expired history', async () => {
  const db = new PGlite();
  await migrate(db);
  const repo = projectRepository(db);
  try {
    const p = document();
    const saved = await repo.save('alice', p, null);
    await repo.remove('alice', p.id, saved.revision);
    assert.deepEqual(await repo.list('alice'), []);
    const [trashed] = await repo.listTrash('alice');
    assert.equal(trashed.name, p.name);
    await assert.rejects(repo.get('alice', p.id));
    await assert.rejects(repo.save('alice', p, saved.revision));
    await assert.rejects(repo.restore('bob', p.id, trashed.revision));
    const restored = await repo.restore('alice', p.id, trashed.revision);
    await repo.remove('alice', p.id, restored.revision);
    await db.query(
      "UPDATE cavalry_projects SET deleted_at=now() - interval '31 days' WHERE id=$1",
      [p.id],
    );
    await repo.purgeTrash();
    assert.deepEqual(await repo.listTrash('alice'), []);
    assert.deepEqual(
      (await db.query('SELECT document FROM cavalry_projects WHERE id=$1', [p.id])).rows[0]
        .document,
      {},
    );
    await assert.rejects(repo.save('alice', p, null));
  } finally {
    await db.close();
  }
});
