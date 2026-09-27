import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { PGlite } from '@electric-sql/pglite';
import { migrate } from '../server/database.mjs';
import { projectService } from '../server/projects.mjs';
import { templateRenders } from '../server/template-renders.mjs';

test('ten direct variants remain outside projects and retry safely', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cavalry-direct-'));
  const db = new PGlite();
  let renders;
  try {
    await migrate(db);
    const jobs = new Map(),
      encoded = [],
      encodedTemplates = [],
      encodingOptions = [];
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
      templatesFor: () =>
        new Map([
          ['lower', template],
          ['upper', { ...template, id: 'upper' }],
        ]),
      renderer: {
        outputDir: dir,
        async export(blocks, id, progress, options) {
          encoded.push(blocks[0].values);
          encodedTemplates.push([blocks[0].id, blocks[0].format]);
          encodingOptions.push(options);
          const file = join(dir, id + (options?.mov ? '.mov' : '.mp4'));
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
    assert.equal(zipJob.file, join(dir, zipJob.id + '.zip'));
    assert.ok(zipJob.file.endsWith('.zip'));
    const zipBytes = await readFile(zipJob.file);
    assert.equal(zipBytes.readUInt32LE(0), 0x04034b50);
    assert.equal(zipBytes.readUInt16LE(zipBytes.length - 12), 10);
    assert.equal(zipBytes.readUInt16LE(6) & 0x800, 0x800);
    assert.ok(zipBytes.includes(Buffer.from('1-Person 0.mp4')));
    assert.equal((await renders.call(bot, zipArgs, 'create_export_zip')).id, zipped.id);
    const alphaBatch = await renders.call(bot, {
      ...args,
      requestKey: 'transparent-person',
      format: 'landscape-alpha',
      variants: [args.variants[0]],
    });
    await renders.drain();
    assert.equal(encodingOptions.at(-1).alpha, true);
    assert.equal(encodingOptions.at(-1).mov, true);
    assert.ok(jobs.get(alphaBatch.jobs[0].id).file.endsWith('.mov'));
    const alphaZip = await renders.call(
      bot,
      {
        jobIds: [alphaBatch.jobs[0].id],
        name: 'Transparent',
        requestKey: 'zip-transparent',
      },
      'create_export_zip',
    );
    await renders.drain();
    assert.ok((await readFile(jobs.get(alphaZip.id).file)).includes(Buffer.from('1-Person 0.mov')));
    const mixedRequest = {
      requestKey: 'mixed-render-rows',
      renders: [
        { templateId: 'lower', name: 'Film', format: 'landscape', values: { person: 'Alex' } },
        {
          templateId: 'upper',
          name: 'Vertical',
          format: 'portrait-alpha',
          values: { person: 'Sam' },
        },
        { templateId: 'lower', name: 'Duplicate', format: 'landscape', values: { person: 'Jo' } },
      ],
    };
    const countBefore = encoded.length;
    await assert.rejects(
      renders.call(bot, {
        ...mixedRequest,
        renders: [
          ...mixedRequest.renders,
          { templateId: 'missing', name: 'Invalid', format: 'landscape', values: {} },
        ],
      }),
      { status: 404 },
    );
    assert.equal(encoded.length, countBefore, 'An invalid row must not start any render');
    const mixed = await renders.call(bot, mixedRequest);
    await renders.drain();
    assert.deepEqual(encodedTemplates.slice(-3), [
      ['lower', 'landscape'],
      ['upper', 'portrait'],
      ['lower', 'landscape'],
    ]);
    assert.deepEqual(
      encodingOptions.slice(-3).map((option) => option.mov),
      [false, true, false],
    );
    assert.deepEqual(
      (await renders.call(bot, mixedRequest)).jobs.map((job) => job.id),
      mixed.jobs.map((job) => job.id),
    );
    assert.equal(encoded.length, countBefore + 3, 'Retry must reuse the existing jobs');
    const recovered = new Map();
    const restarted = await projectService({ ...options, dir, auth: {}, jobs: recovered });
    assert.equal(recovered.get(zipped.id).file, zipJob.file);
    assert.equal(recovered.get(zipped.id).status, 'complete');
    await restarted.drain();
  } finally {
    await renders?.drain();
    await db.close();
    await rm(dir, { recursive: true, force: true });
  }
});
