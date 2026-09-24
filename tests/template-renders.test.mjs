import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { PGlite } from '@electric-sql/pglite';
import { migrate } from '../server/byoc/postgres.mjs';
import { localFiles } from '../server/local-files.mjs';
import { nodeProjects } from '../server/byoc/projects.mjs';
import { templateRenders } from '../server/template-renders.mjs';

test('ten direct variants remain outside projects and retry safely', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cavalry-direct-'));
  const db = new PGlite();
  let renders;
  try {
    await migrate(db);
    const jobs = new Map(),
      encoded = [];
    const template = {
      id: 'lower',
      name: 'Basic lower third',
      duration: 2,
      inputs: [
        { id: 'person', default: 'Name' },
        { id: 'title', default: 'Role' },
      ],
    };
    const options = {
      db,
      jobs,
      localFiles: await localFiles(join(dir, 'working'), 'alice'),
      templatesFor: () => new Map([['lower', template]]),
      renderer: {
        outputDir: dir,
        async export(blocks, id, progress) {
          encoded.push(blocks[0].values);
          const file = join(dir, id + '.mp4');
          await writeFile(file, JSON.stringify(blocks[0].values));
          progress(100);
          return file;
        },
      },
    };
    renders = templateRenders(options);
    const bot = { owner: 'alice', permission: 'edit', managed: true };
    const args = {
      templateId: 'lower',
      requestKey: 'ten-people',
      format: 'landscape',
      variants: Array.from({ length: 10 }, (_, i) => ({
        name: 'Person ' + i,
        values: { person: 'Name ' + i, title: 'Title ' + i },
      })),
    };
    await assert.rejects(renders.call({ ...bot, permission: 'read' }, args), { status: 403 });
    await assert.rejects(
      renders.call(bot, { ...args, variants: [{ name: 'Bad', values: { unknown: 'value' } }] }),
    );
    assert.equal(encoded.length, 0);
    const batch = await renders.call(bot, args);
    assert.equal(batch.jobs.length, 10);
    await renders.drain();
    assert.equal(encoded.length, 10);
    assert.deepEqual(
      encoded,
      args.variants.map((v) => v.values),
    );
    assert.ok([...jobs.values()].every((j) => j.status === 'complete'));
    assert.equal((await db.query('SELECT count(*)::int AS n FROM cavalry_projects')).rows[0].n, 0);
    renders = templateRenders(options);
    assert.deepEqual(
      (await renders.call(bot, args)).jobs.map((j) => j.id),
      batch.jobs.map((j) => j.id),
    );
    assert.equal(encoded.length, 10);
    await assert.rejects(renders.call(bot, { ...args, format: 'portrait' }), { status: 409 });
    const zipArgs = {
      jobIds: batch.jobs.map((j) => j.id),
      name: 'Lower thirds',
      requestKey: 'zip-ten',
    };
    await assert.rejects(renders.call({ ...bot, owner: 'bob' }, zipArgs, 'create_export_zip'), {
      status: 404,
    });
    const zipped = await renders.call(bot, zipArgs, 'create_export_zip');
    await renders.drain();
    const zipJob = jobs.get(zipped.id);
    assert.equal(zipJob.status, 'complete');
    assert.ok(zipJob.file.includes('Renders'));
    assert.ok(zipJob.file.endsWith('.zip'));
    const zipBytes = await readFile(zipJob.file);
    assert.equal(zipBytes.readUInt32LE(0), 0x04034b50);
    assert.equal(zipBytes.readUInt16LE(zipBytes.length - 12), 10);
    assert.equal(zipBytes.readUInt16LE(6) & 0x800, 0x800);
    assert.ok(zipBytes.includes(Buffer.from('1-Person 0.mp4')));
    assert.equal((await renders.call(bot, zipArgs, 'create_export_zip')).id, zipped.id);
    const recovered = new Map();
    const restarted = await nodeProjects({ ...options, dir, auth: {}, jobs: recovered });
    assert.equal(recovered.get(zipped.id).file, zipJob.file);
    assert.equal(recovered.get(zipped.id).status, 'complete');
    await restarted.drain();
  } finally {
    await renders?.drain();
    await db.close();
    await rm(dir, { recursive: true, force: true });
  }
});
