import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { validateProject } from '../server/byoc/project-model.mjs';
import { accountProjectRepository } from '../server/account-projects.mjs';
import { migrate, projectRepository } from '../server/byoc/postgres.mjs';

test('compositions persist inside one project in central and Node stores and reject invalid nested data', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cavalry-compositions-'));
  const db = new PGlite();
  try {
    await migrate(db);
    const timeline = {
      motionBlocks: [],
      overlayBlocks: [],
      audioBlocks: [],
      videoMediaBlocks: [],
      compFields: {},
      resolution: 'landscape',
      trackNames: ['Track 1', 'Track 2'],
    };
    const first = { ...timeline, id: randomUUID(), name: 'First composition' };
    const second = {
      ...timeline,
      id: randomUUID(),
      name: 'Second composition',
      resolution: 'portrait',
    };
    const project = {
      ...timeline,
      id: randomUUID(),
      name: 'Client project',
      updatedAt: Date.now(),
      sources: [],
      activeCompositionId: first.id,
      compositions: [first, second],
    };
    for (const repo of [projectRepository(db), accountProjectRepository(dir)]) {
      const options = { owner: 'alice', repo, templates: new Map(), referencesOnly: true };
      const clean = await validateProject(project, options);
      await repo.save('alice', clean, null);
      const loaded = await repo.get('alice', project.id);
      assert.equal((await repo.list('alice')).length, 1);
      assert.equal(loaded.compositions.length, 2);
      assert.equal(loaded.compositions[1].resolution, 'portrait');
      const switched = await validateProject(
        { ...project, resolution: 'portrait', activeCompositionId: second.id },
        options,
      );
      await repo.save('alice', switched, loaded.revision);
      assert.equal((await repo.get('alice', project.id)).activeCompositionId, second.id);
      await assert.rejects(repo.get('bob', project.id), { status: 404 });
      for (const invalid of [
        { ...project, compositions: [first, first] },
        { ...project, activeCompositionId: randomUUID() },
        { ...project, compositions: [{ ...first, sources: [{ url: 'file:///private' }] }] },
        { ...project, compositions: [{ ...first, compositions: [second] }] },
        {
          ...project,
          compositions: Array.from({ length: 21 }, () => ({ ...first, id: randomUUID() })),
        },
      ])
        await assert.rejects(validateProject(invalid, options), { status: 400 });
    }
  } finally {
    await db.close();
    await rm(dir, { recursive: true, force: true });
  }
});
