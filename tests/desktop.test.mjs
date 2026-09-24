import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import { createServer, request } from 'node:http';
import { startDesktop } from '../server/desktop.mjs';
import { projectRepository } from '../server/byoc/postgres.mjs';
import { distributions } from '../server/distributions.mjs';

test('desktop persists PostgreSQL projects, enforces local origin/auth and locks the workspace', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cavalry-desktop-'));
  let app;
  try {
    const options = {
      dataDir: dir,
      ownerEmail: 'owner@example.test',
      port: 0,
      renderer: { outputDir: join(dir, 'exports') },
    };
    app = await startDesktop(options);
    assert.equal((await fetch(app.url + '/api/projects')).status, 401);
    assert.equal(
      (
        await fetch(app.url + '/api/health', {
          headers: { Origin: 'https://foreign.example' },
        })
      ).status,
      403,
    );
    const hostStatus = await new Promise((done, reject) => {
      const req = request(
        app.url + '/api/health',
        { headers: { Host: 'attacker.example' } },
        (res) => {
          res.resume();
          done(res.statusCode);
        },
      );
      req.on('error', reject);
      req.end();
    });
    assert.equal(hostStatus, 403);
    const deployment = await (await fetch(app.url + '/api/deployment')).json();
    assert.equal(deployment.desktop, true);
    assert.equal(deployment.mode, 'node');
    assert.equal(new URL(app.activationUrl).hash, '');
    const state = await (await fetch(app.url + '/api/auth/session')).json();
    assert.equal(state.central, true);
    assert.equal(state.configured, false);
    const token = '';
    const setup = await fetch(app.url + '/api/auth/setup', {
      method: 'POST',
      headers: { Origin: app.url, 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    });
    assert.equal(setup.status, 403);
    await assert.rejects(startDesktop(options), /already open/);
    const project = { id: randomUUID(), name: 'Kept after restart' };
    const saved = await projectRepository(app.db).save('owner@example.test', project, null);
    await app.close();
    app = null;
    app = await startDesktop(options);
    assert.equal(
      (await projectRepository(app.db).get('owner@example.test', project.id)).revision,
      saved.revision,
    );
    await assert.rejects(
      projectRepository(app.db).get('other@example.test', project.id),
      /not found/,
    );
    await app.close();
    app = null;
    await assert.rejects(
      startDesktop({ ...options, ownerEmail: 'other@example.test' }),
      /another owner/,
    );
    app = await startDesktop(options); // failed starts release their lock
  } finally {
    await app?.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test('distribution downloads require login and only serve allowlisted artifacts', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cavalry-distributions-'));
  const bytes = Buffer.from('test installer'),
    sha256 = createHash('sha256').update(bytes).digest('hex');
  await writeFile(join(dir, 'Cavalry-Node-Setup.exe'), bytes);
  await writeFile(join(dir, 'Cavalry-Node-Portable.zip'), bytes);
  await writeFile(join(dir, 'Cavalry-Portable.exe'), bytes);
  await writeFile(
    join(dir, 'distributions.json'),
    JSON.stringify({
      packages: [
        {
          platform: 'windows',
          file: 'Cavalry-Node-Setup.exe',
          version: '1.0.0',
          sha256,
          bytes: bytes.length,
          signed: false,
        },
        {
          platform: 'windows-portable',
          file: 'Cavalry-Node-Portable.zip',
          version: '1.0.0',
          sha256,
          bytes: bytes.length,
          signed: false,
        },
      ],
    }),
  );
  const manifest = JSON.parse(await readFile(join(dir, 'distributions.json'), 'utf8'));
  manifest.packages.push({
    platform: 'windows-app',
    file: 'Cavalry-Portable.exe',
    version: '1.0.0',
    sha256,
    bytes: bytes.length,
    signed: false,
  });
  await writeFile(join(dir, 'distributions.json'), JSON.stringify(manifest));
  const handle = distributions({
    dir,
    auth: {
      user: (req) => (req.headers.cookie === 'signed-in' ? 'client' : null),
    },
  });
  const server = createServer(async (req, res) => {
    if (!(await handle(req, res, new URL(req.url, 'http://local').pathname)))
      res.writeHead(404).end();
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const base = 'http://127.0.0.1:' + server.address().port,
    headers = { Cookie: 'signed-in' };
  try {
    assert.equal((await fetch(base + '/api/distributions/windows')).status, 401);
    const items = await (await fetch(base + '/api/distributions', { headers })).json();
    assert.deepEqual(
      items.packages.map((p) => p.platform),
      ['windows-app'],
    );
    assert.equal((await fetch(base + '/api/distributions/windows-app')).status, 401);
    const app = await fetch(base + '/api/distributions/windows-app', {
      headers,
    });
    assert.equal(app.headers.get('content-type'), 'application/octet-stream');
    assert.equal(await app.text(), bytes.toString());
    assert.equal((await fetch(base + '/api/distributions/windows-portable')).status, 401);
    for (const platform of ['windows-portable', 'windows', 'linux'])
      assert.equal((await fetch(base + '/api/distributions/' + platform, { headers })).status, 404);
    assert.equal((await fetch(base + '/api/distributions/%2e%2e%2f.env', { headers })).status, 404);
    assert.equal((await fetch(base + '/api/distributions/linux', { headers })).status, 404);
    const entry = manifest.packages.find((p) => p.platform === 'windows-app');
    entry.file = 'Cavalry-Portable-1.1.2.exe';
    entry.version = '1.1.2';
    const newer = Buffer.from('new desktop exe');
    entry.bytes = newer.length;
    entry.sha256 = createHash('sha256').update(newer).digest('hex');
    await writeFile(join(dir, entry.file), newer);
    await writeFile(join(dir, 'distributions.json'), JSON.stringify(manifest));
    const versioned = await fetch(base + '/api/distributions/windows-app', {
      headers,
    });
    assert.equal(versioned.status, 200);
    assert.match(versioned.headers.get('content-disposition'), /Cavalry-Portable-1.1.2.exe/);
    assert.equal(await versioned.text(), newer.toString());
    entry.version = '0.1.0-beta.1';
    entry.file = 'Cavalry-Companion-Setup-' + entry.version + '.exe';
    await writeFile(join(dir, entry.file), newer);
    await writeFile(join(dir, 'distributions.json'), JSON.stringify(manifest));
    const beta = await fetch(base + '/api/distributions/windows-app', {
      headers,
    });
    assert.equal(beta.status, 200);
    assert.equal(await beta.text(), newer.toString());
    entry.file = '../secret.exe';
    await writeFile(join(dir, 'distributions.json'), JSON.stringify(manifest));
    assert.equal((await fetch(base + '/api/distributions/windows-app', { headers })).status, 404);
  } finally {
    server.closeAllConnections();
    await new Promise((done) => server.close(done));
    await rm(dir, { recursive: true, force: true });
  }
});
