import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { migrate } from '../server/byoc/postgres.mjs';
import { nodeProjects } from '../server/byoc/projects.mjs';

test('Batch HTTP routes enforce authentication, origin, ownership and retry idempotency', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cavalry-batch-http-'));
  const db = new PGlite();
  let projects;
  try {
    await migrate(db);
    let encodes = 0;
    projects = await nodeProjects({
      db,
      dir,
      jobs: new Map(),
      auth: { user: (req) => req.headers['x-test-owner'] || null },
      templatesFor: (owner) =>
        new Map(
          owner === 'alice'
            ? [
                [
                  'lower',
                  {
                    id: 'lower',
                    name: 'Lower third',
                    duration: 2,
                    inputs: [{ id: 'person', default: 'Name' }],
                  },
                ],
              ]
            : [],
        ),
      renderer: {
        outputDir: dir,
        export: async (_blocks, id) => {
          encodes++;
          const file = join(dir, id + '.mp4');
          await writeFile(file, 'fixture');
          return file;
        },
      },
    });
    async function request(
      data,
      {
        owner = 'alice',
        origin = 'http://studio.test',
        path = '/api/exports/batch',
        method = 'POST',
      } = {},
    ) {
      const req = Readable.from([Buffer.from(JSON.stringify(data))]);
      req.method = method;
      req.headers = {
        host: 'studio.test',
        origin,
        'content-type': 'application/json',
        'x-test-owner': owner,
      };
      let status, result;
      const res = {
        writeHead(code) {
          status = code;
        },
        end(text) {
          result = JSON.parse(text);
        },
      };
      assert.equal(await projects.handle(req, res, path), true);
      return { status, result };
    }
    const args = {
      templateId: 'lower',
      format: 'landscape',
      requestKey: 'batch-fixture',
      variants: [{ name: 'Alice', values: { person: 'Alice' } }],
    };
    assert.equal((await request(args, { owner: '' })).status, 401);
    assert.equal((await request(args, { origin: 'https://attacker.test' })).status, 403);
    assert.equal((await request(args, { owner: 'bob' })).status, 404);
    assert.equal((await request(args, { method: 'GET' })).status, 405);
    assert.equal((await request({ ...args, owner: 'bob' })).status, 400);
    const first = await request(args);
    assert.equal(first.status, 202);
    const second = await request(args);
    assert.equal(second.result.jobs[0].id, first.result.jobs[0].id);
    await projects.drain();
    assert.equal(encodes, 1);
    assert.equal(
      (await request({ ...args, variants: [{ name: 'Changed', values: {} }] })).status,
      409,
    );
    const zip = {
      jobIds: first.result.jobs.map((job) => job.id),
      name: 'Batch',
      requestKey: 'zip-fixture',
    };
    assert.equal(
      (await request(zip, { owner: 'bob', path: '/api/exports/batch/archive' })).status,
      404,
    );
    assert.equal((await request(zip, { path: '/api/exports/batch/archive' })).status, 202);
  } finally {
    await projects?.drain();
    await db.close();
    await rm(dir, { recursive: true, force: true });
  }
});
