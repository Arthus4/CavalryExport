import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { PGlite } from '@electric-sql/pglite';
import { migrate, projectRepository } from '../server/database.mjs';
import { projectService } from '../server/projects.mjs';
import { validateProject } from '../server/project-model.mjs';
import { studioCommand } from '../shared/studioCommands.ts';
const checksum = (data) => createHash('sha256').update(data).digest('hex');
const project = () => ({
  id: randomUUID(),
  name: 'Private montage',
  updatedAt: 1,
  resolution: 'landscape',
  trackNames: ['Video', 'Motion', 'Audio', 'Audio 2'],
  motionBlocks: [],
  overlayBlocks: [],
  audioBlocks: [],
  videoMediaBlocks: [],
  sources: [],
  compFields: {},
});
const temp = () => mkdtemp(join(tmpdir(), 'cavalry-projects-'));
const auth = {
  user: (req) =>
    ['alice', 'bob', 'admin'].includes(req.headers.cookie) ? req.headers.cookie : null,
  isActive: (u) => ['alice', 'bob', 'admin'].includes(u),
  handle: async () => false,
};
test('project asset groups and assignments survive storage', async () => {
  const db = new PGlite();
  try {
    await migrate(db);
    const repo = projectRepository(db);
    const p = project();
    const groupId = randomUUID();
    const mediaId = randomUUID();
    const input = {
      ...p,
      assetGroups: [{ id: groupId, name: 'Campaign' }],
      assetGroupIds: { [p.id]: groupId, [mediaId]: groupId },
    };
    const options = { owner: 'alice', repo, templates: new Map() };
    const checked = await validateProject(input, options);
    await repo.save('alice', checked, null);
    const restored = await repo.get('alice', p.id);
    assert.deepEqual(restored.assetGroups, input.assetGroups);
    assert.deepEqual(restored.assetGroupIds, input.assetGroupIds);
    await assert.rejects(
      validateProject({ ...input, assetGroupIds: { [p.id]: randomUUID() } }, options),
      { status: 400 },
    );
  } finally {
    await db.close();
  }
});
test('PostgreSQL migration, tenant isolation and optimistic revisions preserve user changes', async () => {
  const db = new PGlite();
  try {
    await migrate(db);
    await migrate(db);
    const repo = projectRepository(db),
      p = project();
    const first = await repo.save('alice', p, null);
    assert.equal((await repo.list('bob')).length, 0);
    await assert.rejects(repo.get('bob', p.id), { status: 404 });
    await assert.rejects(repo.save('alice', p, null), { status: 409 });
    const outcomes = await Promise.allSettled([
      repo.save('alice', { ...p, name: 'A' }, first.revision),
      repo.save('alice', { ...p, name: 'B' }, first.revision),
    ]);
    assert.equal(outcomes.filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal((await repo.history('alice', p.id)).name, p.name);
    await assert.rejects(repo.remove('bob', p.id, first.revision), {
      status: 409,
    });
    const asset = {
      id: randomUUID(),
      name: 'clip',
      type: 'video',
      size: 32,
      sha256: 'a'.repeat(64),
    };
    await repo.addAsset('alice', p.id, asset);
    await assert.rejects(repo.asset('bob', p.id, asset.id), { status: 404 });
    await assert.rejects(repo.asset('alice', randomUUID(), asset.id), {
      status: 404,
    });
  } finally {
    await db.close();
  }
});
test('Studio and offline Hermes edit the same persisted model with permission and revision checks', async () => {
  const db = new PGlite(),
    dir = await temp();
  try {
    await migrate(db);
    const service = await projectService({
      db,
      dir,
      auth,
      templatesFor: () => new Map(),
      renderer: { outputDir: join(dir, 'exports') },
      jobs: new Map(),
    });
    const p = project(),
      saved = await service.repo.save('alice', p, null),
      args = {
        projectId: p.id,
        revision: saved.revision,
        action: 'rename',
        name: 'From Hermes',
      };
    const expected = studioCommand(p, [], args);
    const changed = await service.call(
      { owner: 'alice', permission: 'edit' },
      'edit_project',
      args,
    );
    assert.equal(changed.name, expected.name);
    assert.equal((await service.repo.get('alice', p.id)).name, expected.name);
    await assert.rejects(
      service.call({ owner: 'alice', permission: 'edit' }, 'edit_project', args),
      { status: 409 },
    );
    await assert.rejects(
      service.call({ owner: 'bob', permission: 'edit' }, 'read_project', {
        projectId: p.id,
      }),
      { status: 404 },
    );
    await assert.rejects(
      service.call({ owner: 'alice', permission: 'read' }, 'edit_project', {
        ...args,
        revision: changed.revision,
      }),
      { status: 403 },
    );
    const undo = await service.call({ owner: 'alice', permission: 'edit' }, 'edit_project', {
      projectId: p.id,
      revision: changed.revision,
      action: 'undo',
    });
    assert.equal(undo.name, p.name);
    await assert.rejects(
      validateProject(
        { ...p, client_id: 'bob' },
        {
          owner: 'alice',
          repo: service.repo,
          templates: new Map(),
        },
      ),
    );
  } finally {
    await db.close();
    await rm(dir, { recursive: true, force: true });
  }
});
test('Hermes creates and fills persisted projects without a connected studio', async () => {
  const db = new PGlite(),
    dir = await temp();
  try {
    await migrate(db);
    const template = {
      id: randomUUID(),
      name: 'Title',
      duration: 2,
      inputs: [{ id: 'headline', label: 'Headline', default: 'Default' }],
    };
    const service = await projectService({
      db,
      dir,
      auth,
      templatesFor: (owner) => new Map(owner === 'alice' ? [[template.id, template]] : []),
      renderer: { outputDir: join(dir, 'exports') },
      jobs: new Map(),
    });
    const bot = { owner: 'alice', permission: 'edit' },
      args = {
        projectId: randomUUID(),
        name: 'From Telegram',
        format: 'portrait',
      };
    assert.equal((await service.call(bot, 'list_templates')).templates[0].fields[0].id, 'headline');
    assert.deepEqual(
      (await service.call({ owner: 'bob', permission: 'read' }, 'list_templates')).templates,
      [],
    );
    await assert.rejects(service.call({ ...bot, permission: 'read' }, 'create_project', args), {
      status: 403,
    });
    await assert.rejects(service.call(bot, 'create_project', { ...args, owner: 'bob' }), {
      status: 400,
    });
    await assert.rejects(service.call(bot, 'create_project', { ...args, format: 'invalid' }), {
      status: 400,
    });
    const created = await service.call(bot, 'create_project', args);
    assert.equal(created.resolution, 'portrait');
    assert.ok(created.revision);
    await assert.rejects(service.call(bot, 'create_project', args), {
      status: 409,
    });
    assert.equal((await service.call(bot, 'list_projects')).projects.length, 1);
    const filled = await service.call(bot, 'edit_project', {
      projectId: created.id,
      revision: created.revision,
      action: 'add_template',
      templateId: template.id,
      startTime: 0,
      lane: 0,
    });
    const edited = await service.call(bot, 'edit_project', {
      projectId: filled.id,
      revision: filled.revision,
      action: 'set_text',
      blockId: filled.motionBlocks[0].id,
      fieldId: 'headline',
      value: 'Bonjour Telegram',
    });
    const persisted = await service.call(bot, 'read_project', {
      projectId: edited.id,
    });
    assert.equal(persisted.compFields[filled.motionBlocks[0].id][0].value, 'Bonjour Telegram');
    await assert.rejects(
      service.call({ owner: 'bob', permission: 'edit' }, 'read_project', {
        projectId: edited.id,
      }),
      { status: 404 },
    );
  } finally {
    await db.close();
    await rm(dir, { recursive: true, force: true });
  }
});
test('project HTTP rejects unauthenticated access, CSRF, forged uploads, foreign assets and stale saves', async () => {
  const dir = await temp(),
    db = new PGlite();
  let server;
  try {
    await migrate(db);
    const service = await projectService({
      db,
      dir,
      auth,
      templatesFor: () => new Map(),
      renderer: { outputDir: join(dir, 'exports') },
      jobs: new Map(),
    });
    server = createServer(
      (req, res) => void service.handle(req, res, new URL(req.url, 'http://localhost').pathname),
    );
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const url = 'http://127.0.0.1:' + server.address().port;
    const request = (path, body, method = 'POST', cookie = 'alice', headers = {}) =>
      fetch(url + path, {
        method,
        headers: {
          cookie,
          origin: url,
          'Content-Type': 'application/json',
          ...headers,
        },
        ...(body === undefined
          ? {}
          : {
              body: typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body),
            }),
      });
    const p = project(),
      path = '/api/projects/' + p.id;
    assert.equal((await request('/api/projects', undefined, 'GET', '')).status, 401);
    assert.equal(
      (
        await request(path, { project: p, revision: null }, 'PUT', 'alice', {
          origin: 'https://evil.example',
        })
      ).status,
      403,
    );
    const saved = await (await request(path, { project: p, revision: null }, 'PUT')).json();
    assert.ok(saved.revision);
    assert.equal((await request(path, undefined, 'GET', 'bob')).status, 404);
    const headers = {
      'Content-Type': 'application/octet-stream',
      'X-Media-Type': 'image',
      'X-File-Name': '..%2Foutside.png',
    };
    assert.equal(
      (await request(path + '/assets', '<svg onload="alert(1)"/>', 'POST', 'alice', headers))
        .status,
      415,
    );
    const png = Buffer.from('89504e470d0a1a0a0000000049454e44', 'hex');
    const asset = await (await request(path + '/assets', png, 'POST', 'alice', headers)).json();
    assert.ok(asset.id);
    assert.equal(
      (await request(path + '/assets/' + asset.id, undefined, 'GET', 'bob')).status,
      404,
    );
    const response = await request(path + '/assets/' + asset.id, undefined, 'GET');
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), png);
    assert.equal(response.headers.get('content-type'), 'image/png');
    const partial = await request(path + '/assets/' + asset.id, undefined, 'GET', 'alice', {
      range: 'bytes=2-5',
    });
    assert.equal(partial.status, 206);
    assert.deepEqual(Buffer.from(await partial.arrayBuffer()), png.subarray(2, 6));
    assert.equal((await request(path, { project: p, revision: randomUUID() }, 'PUT')).status, 409);
    assert.equal(
      (await request(path, { project: { ...p, owner: 'bob' }, revision: saved.revision }, 'PUT'))
        .status,
      400,
    );
  } finally {
    if (server) await new Promise((r) => server.close(r));
    await db.close();
    await rm(dir, { recursive: true, force: true });
  }
});
test('canonical cloud render produces MP4, stays owner-scoped and survives job reload', async () => {
  const { execFile } = await import('node:child_process'),
    { promisify } = await import('node:util'),
    run = promisify(execFile);
  const { default: ffmpeg } = await import('ffmpeg-static'),
    { mkdir } = await import('node:fs/promises'),
    { hash } = await import('../server/http.mjs');
  const dir = await temp(),
    db = new PGlite();
  try {
    await migrate(db);
    const jobs = new Map(),
      renderer = { outputDir: join(dir, 'exports'), run: (fn) => fn() },
      service = await projectService({
        db,
        dir,
        auth,
        templatesFor: () => new Map(),
        renderer,
        jobs,
      });
    const p = project(),
      aid = randomUUID(),
      folder = join(dir, 'media', hash('alice'), p.id);
    await mkdir(folder, { recursive: true });
    const file = join(folder, aid);
    await run(
      ffmpeg,
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-f',
        'lavfi',
        '-i',
        'color=red:s=32x32:r=25:d=0.2',
        '-an',
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        '-f',
        'mp4',
        file,
      ],
      { windowsHide: true },
    );
    const bytes = await readFile(file);
    await service.repo.addAsset('alice', p.id, {
      id: aid,
      name: 'red.mp4',
      type: 'video',
      size: bytes.length,
      sha256: checksum(bytes),
    });
    const source = {
      id: randomUUID(),
      assetId: aid,
      name: 'red.mp4',
      type: 'video',
      duration: 0.2,
    };
    p.sources = [source];
    p.videoMediaBlocks = [
      {
        id: randomUUID(),
        source,
        name: source.name,
        track: 'video-media',
        lane: 0,
        startTime: 0,
        duration: 0.2,
      },
    ];
    const saved = await service.repo.save('alice', p, null),
      args = {
        projectId: p.id,
        revision: saved.revision,
        format: 'square',
        requestKey: randomUUID(),
      };
    await assert.rejects(
      service.call({ owner: 'bob', permission: 'edit' }, 'render_project', args),
      { status: 404 },
    );
    const job = await service.call({ owner: 'alice', permission: 'edit' }, 'render_project', args);
    assert.equal((await service.render('alice', args)).id, job.id);
    const deadline = Date.now() + 30000;
    while (jobs.get(job.id).status === 'rendering' && Date.now() < deadline)
      await new Promise((r) => setTimeout(r, 50));
    assert.equal(jobs.get(job.id).status, 'complete', jobs.get(job.id).error);
    assert.equal(jobs.get(job.id).file, join(renderer.outputDir, job.id + '.mp4'));
    assert.ok((await readFile(jobs.get(job.id).file)).length > 100);
    const alpha = await service.render('alice', {
      ...args,
      format: 'square-alpha',
      requestKey: randomUUID(),
    });
    const alphaDeadline = Date.now() + 30000;
    while (jobs.get(alpha.id).status === 'rendering' && Date.now() < alphaDeadline)
      await new Promise((r) => setTimeout(r, 50));
    assert.equal(jobs.get(alpha.id).status, 'complete', jobs.get(alpha.id).error);
    assert.equal(jobs.get(alpha.id).file, join(renderer.outputDir, alpha.id + '.mov'));
    assert.ok((await readFile(jobs.get(alpha.id).file)).length > 100);
    const batchArgs = {
      projectId: p.id,
      compositionId: p.id,
      revision: saved.revision,
      formats: ['square', 'square-alpha'],
      variants: [
        { name: 'First', values: {} },
        { name: 'Second', values: {} },
      ],
      requestKey: randomUUID(),
    };
    await assert.rejects(
      service.call({ owner: 'bob', permission: 'edit' }, 'render_template_variants', batchArgs),
      { status: 404 },
    );
    const batch = await service.call(
      { owner: 'alice', permission: 'edit' },
      'render_template_variants',
      batchArgs,
    );
    assert.equal(batch.jobs.length, 4);
    await service.drain();
    assert.deepEqual(
      batch.jobs.map((item) => jobs.get(item.id).format),
      ['square', 'square', 'square-alpha', 'square-alpha'],
    );
    assert.ok(batch.jobs.every((item) => jobs.get(item.id).status === 'complete'));
    assert.ok(jobs.get(batch.jobs[2].id).file.endsWith('.mov'));
    const restored = new Map();
    const restarted = await projectService({
      db,
      dir,
      auth,
      templatesFor: () => new Map(),
      renderer,
      jobs: restored,
    });
    await restarted.importActivity('alice');
    assert.equal(restored.get(job.id).file, jobs.get(job.id).file);
    assert.equal(restored.get(job.id).owner, 'alice');
    assert.equal(restored.get(job.id).status, 'complete');
    assert.equal(restored.get(alpha.id).file, jobs.get(alpha.id).file);
  } finally {
    await db.close();
    await rm(dir, { recursive: true, force: true });
  }
});
