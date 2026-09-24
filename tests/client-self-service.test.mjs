import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { studioBots } from '../server/studio-bots.mjs';
import { offlineSequences } from '../server/offline-sequences.mjs';
import { clientBackgrounds } from '../server/client-backgrounds.mjs';

test('self-service bot ownership cannot be forged; foreign revocation and background access fail', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cavalry-self-service-test-'));
  try {
    const auth = {
      user: (req) => req.headers.cookie || null,
      isActive: () => true,
      accountVersion: () => 1,
    };
    const bots = await studioBots({ dir, auth, ownerEmail: 'owner' });
    async function call(service, path, user, body = {}, method = 'POST') {
      const req = Readable.from([Buffer.from(JSON.stringify(body))]);
      Object.assign(req, {
        method,
        url: path,
        headers: {
          host: 'localhost',
          origin: 'http://localhost',
          'content-type': 'application/json',
          cookie: user,
        },
      });
      let status, result;
      await service.handle(
        req,
        {
          writeHead: (s) => {
            status = s;
          },
          end: (s) => {
            result = JSON.parse(s);
          },
        },
        path,
      );
      return { status, result };
    }
    assert.equal(
      (
        await call(bots, '/api/account/bots', 'alice', {
          action: 'create',
          name: 'Mine',
          owner: 'bob',
          permission: 'edit',
        })
      ).status,
      201,
    );
    const alice = await call(bots, '/api/account/bots', 'alice', {}, 'GET');
    assert.equal(alice.result.bots[0].owner, 'alice');
    assert.equal('tokenHash' in alice.result.bots[0], false);
    assert.equal((await call(bots, '/api/account/bots', 'bob', {}, 'GET')).result.bots.length, 0);
    assert.equal(
      (
        await call(bots, '/api/account/bots', 'bob', {
          action: 'revoke',
          id: alice.result.bots[0].id,
        })
      ).status,
      400,
    );
    assert.equal((await call(bots, '/api/admin/bots', 'alice', {}, 'GET')).status, 403);
    const backgrounds = clientBackgrounds({ dir, auth, ownerEmail: 'owner' });
    assert.equal(
      (await call(backgrounds, '/api/admin/backgrounds', 'alice', {}, 'GET')).status,
      403,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('offline status is scoped and a read-only bot cannot render', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cavalry-offline-test-'));
  try {
    const jobs = new Map([
      ['job', { id: 'job', owner: 'alice', status: 'complete', progress: 100 }],
    ]);
    const service = await offlineSequences({
      dir,
      renderer: {},
      templatesFor: () => new Map(),
      auth: { isActive: () => true },
      jobs,
    });
    assert.equal(
      (
        await service.call({ owner: 'alice', permission: 'read' }, 'export_status', {
          jobId: 'job',
        })
      ).downloadPath,
      '/api/exports/job/video',
    );
    await assert.rejects(
      service.call({ owner: 'bob', permission: 'edit' }, 'export_status', {
        jobId: 'job',
      }),
      /unavailable/,
    );
    await assert.rejects(
      service.call({ owner: 'alice', permission: 'read' }, 'export_sequence', {}),
      /permission/,
    );
    await assert.rejects(
      service.call({ owner: 'alice', permission: 'edit' }, 'list_sequences', {
        owner: 'bob',
      }),
      /Invalid/,
    );
    assert.deepEqual(
      await service.call({ owner: 'alice', permission: 'read' }, 'list_sequences', {}),
      { sequences: [] },
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
