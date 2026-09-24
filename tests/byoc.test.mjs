import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, randomBytes, generateKeyPairSync, sign } from 'node:crypto';
import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { PGlite } from '@electric-sql/pglite';
import { migrate, projectRepository } from '../server/byoc/postgres.mjs';
import { nodeProjects } from '../server/byoc/projects.mjs';
import { validateProject } from '../server/byoc/project-model.mjs';
import { signManifest, verifyManifest, verifyPackage, checksum } from '../server/byoc/releases.mjs';
import { encryptSecrets, decryptSecrets } from '../server/byoc/secrets.mjs';
import { publicIPv4, requestBytes } from '../server/byoc/network.mjs';
import { hetzner } from '../server/byoc/providers.mjs';
import { createControlPlane } from '../server/byoc/control-plane.mjs';
import { proofText } from '../server/byoc/enrollment.mjs';
import { templateVersions } from '../server/byoc/template-versions.mjs';
import { studioCommand } from '../shared/studioCommands.ts';
const keys = generateKeyPairSync('ed25519'),
  publicKey = keys.publicKey.export({ type: 'spki', format: 'pem' });
const image = 'registry.example.com/cavalry@sha256:' + 'a'.repeat(64);
const manifest = (sequence = 1) => ({
  schema: 1,
  sequence,
  version: '1.0.' + sequence,
  issuedAt: Date.now() - 1000,
  expiresAt: Date.now() + 3600000,
  components: {
    ...Object.fromEntries(
      ['node', 'postgres', 'proxy'].map((k) => [k, { image, version: '1.0.0' }]),
    ),
    engine: '1.0.0',
    mcp: '1.0.0',
  },
  templates: [],
});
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
const temp = () => mkdtemp(join(tmpdir(), 'cavalry-byoc-'));
const auth = {
  user: (req) =>
    ['alice', 'bob', 'admin'].includes(req.headers.cookie) ? req.headers.cookie : null,
  isActive: (u) => ['alice', 'bob', 'admin'].includes(u),
  handle: async () => false,
};
test('signed releases reject tampering, downgrade, expiry, mutable images and altered packages', () => {
  const m = manifest(),
    envelope = signManifest(m, keys.privateKey);
  assert.equal(verifyManifest(envelope, publicKey).version, m.version);
  assert.throws(() =>
    verifyManifest(
      {
        ...envelope,
        payload: Buffer.from(JSON.stringify({ ...m, version: '9.0.0' })).toString('base64'),
      },
      publicKey,
    ),
  );
  assert.throws(() => verifyManifest(envelope, publicKey, { minimum: 1 }));
  assert.throws(() => verifyManifest(envelope, publicKey, { now: m.expiresAt + 1 }));
  m.components.postgres.image = 'postgres:latest';
  assert.throws(() => verifyManifest(signManifest(m, keys.privateKey), publicKey));
  const bytes = Buffer.from('{"schema":1}'),
    entry = { bytes: bytes.length, sha256: checksum(bytes) };
  assert.equal(verifyPackage(bytes, entry).schema, 1);
  assert.throws(() => verifyPackage(Buffer.from('{"schema":2}'), entry));
});
test('secret vault encrypts credentials and detects modifications', () => {
  const key = randomBytes(32),
    values = { token: 'private-token' },
    vault = encryptSecrets(values, key);
  assert.equal(JSON.stringify(vault).includes(values.token), false);
  assert.deepEqual(decryptSecrets(vault, key), values);
  assert.throws(() => decryptSecrets(vault, randomBytes(32)));
  const data = Buffer.from(vault.data, 'base64');
  data[0] ^= 1;
  assert.throws(() => decryptSecrets({ ...vault, data: data.toString('base64') }, key));
});
test('outbound networking rejects local, rebinding and cross-origin destinations before connecting', async () => {
  for (const ip of [
    '127.0.0.1',
    '169.254.169.254',
    '10.1.1.1',
    '192.168.1.1',
    '172.16.1.1',
    '100.64.0.1',
    '::1',
    '999.1.1.1',
  ])
    assert.equal(publicIPv4(ip), false);
  assert.equal(publicIPv4('8.8.8.8'), true);
  await assert.rejects(
    requestBytes('https://cloud.example.com/', {
      resolve: async () => ['8.8.8.8', '127.0.0.1'],
    }),
  );
  await assert.rejects(
    requestBytes('https://cloud.example.com/', {
      allowedOrigin: 'https://other.example.com',
      resolve: async () => {
        throw Error('Should not resolve');
      },
    }),
    /origin not allowed/,
  );
  await assert.rejects(requestBytes('http://cloud.example.com/'));
});
test('provider adapter validates direct billing and uses only its official API', async () => {
  const calls = [],
    provider = hetzner(async (url, options) => {
      calls.push({ url, options });
      return { server: { id: 42, public_net: { ipv4: { ip: '8.8.8.8' } } } };
    });
  const input = {
      name: 'studio',
      serverType: 'cx-test',
      location: 'fsn1',
      sshKeyIds: [12],
      acceptProviderBilling: true,
    },
    token = 'x'.repeat(64);
  await assert.rejects(provider.create(token, { ...input, acceptProviderBilling: false }, 'init'));
  await assert.rejects(
    provider.create(token, { ...input, location: 'https://evil.example' }, 'init'),
  );
  assert.equal(calls.length, 0);
  assert.equal((await provider.create(token, input, 'init')).providerId, '42');
  assert.equal(calls[0].url, 'https://api.hetzner.cloud/v1/servers');
  assert.equal(JSON.parse(calls[0].options.data).ssh_keys[0], 12);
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
    const service = await nodeProjects({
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
    const service = await nodeProjects({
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
    const service = await nodeProjects({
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
test('control plane scopes enrollment and release access; replay and revocation are rejected', async () => {
  const dir = await temp();
  let server;
  try {
    server = await createControlPlane({
      dir,
      auth,
      ownerEmail: 'admin',
      publicKey,
      controlPlaneUrl: 'https://control.example.com',
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const url = 'http://127.0.0.1:' + server.address().port;
    const request = (path, body, cookie = 'alice', method = 'POST', extra = {}) =>
      fetch(url + path, {
        method,
        headers: {
          cookie,
          origin: url,
          'Content-Type': 'application/json',
          ...extra,
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    const created = await (
        await request('/api/control/nodes', {
          name: 'My server',
          provider: 'linux',
        })
      ).json(),
      nodeId = created.node.id;
    assert.ok(created.enrollment.token);
    assert.equal(created.node.enrollmentHash, undefined);
    assert.equal(
      (await (await request('/api/control/nodes', undefined, 'bob', 'GET')).json()).nodes.length,
      0,
    );
    assert.equal(
      (await request('/api/control/nodes/' + nodeId + '/revoke', {}, 'bob')).status,
      404,
    );
    const enrollment = {
      nodeId,
      token: created.enrollment.token,
      publicKey,
      origin: 'https://node.example.com',
    };
    assert.equal((await request('/api/nodes/enroll', enrollment, '')).status, 200);
    assert.equal((await request('/api/nodes/enroll', enrollment, '')).status, 401);
    const path = '/api/node/heartbeat',
      payload = { version: '1.0.0', status: 'ready' },
      timestamp = String(Date.now()),
      nonce = randomUUID();
    const headers = {
      'x-node-id': nodeId,
      'x-node-time': timestamp,
      'x-node-nonce': nonce,
      'x-node-signature': sign(
        null,
        Buffer.from(proofText('POST', path, timestamp, nonce, JSON.stringify(payload))),
        keys.privateKey,
      ).toString('base64'),
    };
    assert.equal((await request(path, payload, '', 'POST', headers)).status, 200);
    assert.equal((await request(path, payload, '', 'POST', headers)).status, 401);
    const publication = {
      audience: 'alice',
      envelope: signManifest(manifest(), keys.privateKey),
      packages: [],
    };
    assert.equal((await request('/api/control/releases', publication, 'bob')).status, 403);
    const publications = await Promise.all([
      request('/api/control/releases', publication, 'admin'),
      request('/api/control/releases', publication, 'admin'),
    ]);
    assert.deepEqual(publications.map((r) => r.status).sort(), [201, 400]);
    assert.equal(
      (await (await request('/api/control/releases', undefined, 'bob', 'GET')).json()).release,
      null,
    );
    assert.equal((await request('/api/control/nodes/' + nodeId + '/revoke', {})).status, 200);
    headers['x-node-nonce'] = randomUUID();
    headers['x-node-signature'] = sign(
      null,
      Buffer.from(
        proofText('POST', path, timestamp, headers['x-node-nonce'], JSON.stringify(payload)),
      ),
      keys.privateKey,
    ).toString('base64');
    assert.equal((await request(path, payload, '', 'POST', headers)).status, 401);
    assert.equal(
      (await readFile(join(dir, 'registry.json'), 'utf8')).includes(created.enrollment.token),
      false,
    );
  } finally {
    if (server) await new Promise((r) => server.close(r));
    await rm(dir, { recursive: true, force: true });
  }
});
test('immutable template versions cannot overwrite media or source', async () => {
  const dir = await temp();
  try {
    const versions = await templateVersions(dir),
      t = { id: randomUUID(), source: 'original', assets: [] };
    await versions.save(t);
    await versions.save(t);
    await assert.rejects(versions.save({ ...t, source: 'replacement' }));
    assert.equal((await versions.load())[0].source, 'original');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('installer verifies signatures, encrypts secrets and refuses to overwrite an existing Node', async () => {
  const { execFile } = await import('node:child_process'),
    { promisify } = await import('node:util'),
    run = promisify(execFile);
  const dir = await temp(),
    config = {
      nodeId: randomUUID(),
      token: 'c'.repeat(64),
      controlPlane: 'https://control.example.com',
      origin: 'https://node.example.com',
      owner: 'owner@example.com',
      publicKey,
      envelope: signManifest(manifest(), keys.privateKey),
    };
  try {
    const configFile = join(dir, 'enrollment.json'),
      root = join(dir, 'node');
    await writeFile(configFile, JSON.stringify(config));
    const options = {
      env: { ...process.env, INSTALL_DIR: root },
      windowsHide: true,
    };
    await run(process.execPath, ['scripts/install-node.mjs', configFile], options);
    const vault = JSON.parse(await readFile(join(root, 'secrets/secrets.enc'), 'utf8')),
      master = await readFile(join(root, 'secrets/master.key'));
    assert.match(decryptSecrets(vault, master).postgres_password, /^[a-f0-9]{64}$/);
    assert.match(
      await readFile(join(root, 'owner-activation.txt'), 'utf8'),
      /^https:\/\/node.example.com\/#activate=[a-f0-9]{64}/,
    );
    assert.match(await readFile(join(root, 'release.env'), 'utf8'), /POSTGRES_IMAGE=.*@sha256:/);
    await assert.rejects(
      run(process.execPath, ['scripts/install-node.mjs', configFile], options),
      /Installation already exists/,
    );
    assert.deepEqual(await readFile(join(root, 'secrets/master.key')), master);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
test('canonical node render produces MP4, stays owner-scoped and survives job reload', async () => {
  const { execFile } = await import('node:child_process'),
    { promisify } = await import('node:util'),
    run = promisify(execFile);
  const { default: ffmpeg } = await import('ffmpeg-static'),
    { mkdir } = await import('node:fs/promises'),
    { hash } = await import('../server/byoc/http.mjs');
  const dir = await temp(),
    db = new PGlite();
  try {
    await migrate(db);
    const jobs = new Map(),
      renderer = { outputDir: join(dir, 'exports'), run: (fn) => fn() },
      files = await (
        await import('../server/local-files.mjs')
      ).localFiles(join(dir, 'Cavalry Export'), 'alice', dir),
      service = await nodeProjects({
        db,
        dir,
        auth,
        templatesFor: () => new Map(),
        renderer,
        jobs,
        localFiles: files,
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
    assert.equal(jobs.get(job.id).file, await files.renderPath('alice', p, jobs.get(job.id)));
    assert.ok((await readFile(jobs.get(job.id).file)).length > 100);
    const restored = new Map();
    const restarted = await nodeProjects({
      db,
      dir,
      auth,
      templatesFor: () => new Map(),
      renderer,
      jobs: restored,
      localFiles: files,
    });
    await restarted.importActivity('alice');
    assert.equal(restored.get(job.id).file, jobs.get(job.id).file);
    assert.equal(restored.get(job.id).owner, 'alice');
    assert.equal(restored.get(job.id).status, 'complete');
  } finally {
    await db.close();
    await rm(dir, { recursive: true, force: true });
  }
});
