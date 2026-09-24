import { mkdir, open, unlink, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { migrate } from './byoc/postgres.mjs';
import { nodeLogin, authOrigin } from './central-login.mjs';
import { createApp } from './index.mjs';
import { desktopBrowser } from './desktop-browser.mjs';
import { localFiles } from './local-files.mjs';

// The desktop uses the same PostgreSQL schema and HTTP/MCP handlers as Linux.
// An exclusive lock is held for the full database lifetime, including shutdown.
export async function startDesktop({
  dataDir,
  ownerEmail,
  platform = process.env.CAVALRY_AUTH_URL,
  port = 47831,
  distDir,
  renderer,
  templateLoader,
  templateAssetsLoader,
  mediaDir,
  filesDir,
} = {}) {
  dataDir = resolve(dataDir);
  ownerEmail = String(ownerEmail || '')
    .trim()
    .toLowerCase();
  if (ownerEmail.length > 254 || !/^\S+@[^\s@]+\.[^\s@]+$/.test(ownerEmail))
    throw Error('Enter a valid owner email.');
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw Error('Invalid local port.');
  if (platform) platform = authOrigin(platform);
  await mkdir(dataDir, { recursive: true, mode: 0o700 });
  const lockPath = join(dataDir, '.desktop.lock');
  let lock;
  try {
    lock = await open(lockPath, 'wx', 0o600);
  } catch (e) {
    if (e.code === 'EEXIST')
      throw Error(
        'This workspace is already open. After a crash, close all Cavalry Node processes before removing .desktop.lock in the data folder.',
      );
    throw e;
  }
  await lock.writeFile(String(process.pid));
  let db,
    server,
    closed = false;
  async function close() {
    if (closed) return;
    closed = true;
    if (server?.listening) {
      server.closeIdleConnections();
      await new Promise((done, reject) => server.close((e) => (e ? reject(e) : done())));
    }
    await server?.drain();
    await db?.close();
    await lock.close();
    await unlink(lockPath);
  }
  try {
    const configPath = join(dataDir, 'desktop-owner');
    try {
      const saved = JSON.parse(await readFile(configPath, 'utf8'));
      if (saved.email !== ownerEmail)
        throw Error('This workspace belongs to another owner. Choose its original email.');
      if (saved.platform && platform && saved.platform !== platform)
        throw Error('This workspace is linked to a different platform.');
      platform ||= saved.platform;
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
    }
    await writeFile(configPath, JSON.stringify({ email: ownerEmail, platform }), { mode: 0o600 });
    await mkdir(join(dataDir, 'auth'), { recursive: true, mode: 0o700 });
    db = new PGlite(join(dataDir, 'postgres'));
    await db.waitReady;
    await migrate(db);
    const folders = await localFiles(filesDir || dataDir, ownerEmail, dataDir);
    if (renderer) renderer.localFiles = folders;
    const auth = nodeLogin({ platform, ownerEmail, secure: false });
    server = await createApp({
      mode: 'node',
      dataDir,
      distDir,
      renderer,
      auth,
      ownerEmail,
      database: db,
      desktop: true,
      templateLoader,
      templateAssetsLoader,
      mediaDir,
      localFiles: folders,
      centralProjectRequest: platform ? auth.projectRequest : undefined,
    });
    // Bind and validate the literal loopback host; no LAN exposure or DNS rebinding.
    const handlers = server.listeners('request');
    server.removeAllListeners('request');
    server.on('request', async (req, res) => {
      const expected = '127.0.0.1:' + server.address().port;
      if (
        req.headers.host !== expected ||
        (req.headers.origin &&
          req.headers.origin !== 'http://' + expected &&
          req.headers.origin !== platform)
      ) {
        res.writeHead(403, { 'Cache-Control': 'no-store' });
        res.end('Local origin required.');
        return;
      }
      if (
        await desktopBrowser(req, res, {
          platform,
          url: 'http://' + expected,
          auth,
        })
      )
        return;
      for (const handler of handlers) handler.call(server, req, res);
    });
    await new Promise((done, reject) => {
      server.once('error', reject);
      server.listen(port, '127.0.0.1', () => {
        server.removeListener('error', reject);
        done();
      });
    });
    const url = 'http://127.0.0.1:' + server.address().port;
    return { server, db, url, activationUrl: url, close };
  } catch (e) {
    await close();
    throw e;
  }
}
