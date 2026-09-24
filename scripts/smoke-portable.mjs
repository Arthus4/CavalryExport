import { spawn, execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import assert from 'node:assert/strict';
process.env.PLAYWRIGHT_BROWSERS_PATH = resolve('.cache/playwright');
const { chromium } = await import('playwright');
const { createApp } = await import('../server/index.mjs');
const data = await mkdtemp(join(tmpdir(), 'cavalry-portable-')),
  workspace = join(data, 'workspace');
await mkdir(join(data, 'central/auth'), { recursive: true });
const email = 'portable@example.test';
const auth = {
  user: () => email,
  isActive: () => true,
  accountVersion: () => 'test',
  async handle(_req, res, path) {
    if (path !== '/api/auth/session') return false;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ email, owner: false, configured: true }));
    return true;
  },
};
const central = await createApp({
  dataDir: join(data, 'central'),
  auth,
  ownerEmail: 'admin@example.test',
});
central.prependListener('request', (_req, res) =>
  res.setHeader('Set-Cookie', 'central=test; HttpOnly; SameSite=Strict; Path=/'),
);
const listen = (server) =>
  new Promise((done) => server.listen(0, '127.0.0.1', () => done(server.address().port)));
const platform = 'http://127.0.0.1:' + (await listen(central));
async function availablePort() {
  const s = createServer(),
    port = await listen(s);
  await new Promise((done) => s.close(done));
  return port;
}
const port = await availablePort();
let child, browser, exit, pid;
try {
  const env = {
    ...process.env,
    CAVALRY_AUTH_URL: platform,
    CAVALRY_DESKTOP_DATA_DIR: workspace,
    CAVALRY_DESKTOP_HIDDEN: '1',
    CAVALRY_DESKTOP_EPHEMERAL_PORT: '1',
  };
  delete env.ELECTRON_RUN_AS_NODE;
  child = spawn(resolve(process.argv[2]), ['--remote-debugging-port=' + port], {
    env,
    windowsHide: true,
    stdio: 'ignore',
  });
  exit = new Promise((done, reject) => {
    child.once('exit', (code) => done(code));
    child.once('error', reject);
  });
  exit.catch(() => {});
  let ready = false;
  for (let i = 0; i < 90; i++) {
    try {
      if ((await fetch('http://127.0.0.1:' + port + '/json/version')).ok) {
        ready = true;
        break;
      }
    } catch {}
    if (child.exitCode !== null) throw Error('Portable exited before startup.');
    await delay(1000);
  }
  assert.ok(ready, 'Portable startup timed out.');
  browser = await chromium.connectOverCDP('http://127.0.0.1:' + port);
  const page = browser.contexts()[0].pages()[0];
  await page
    .getByRole('heading', { name: 'Your projects', exact: true })
    .waitFor({ timeout: 60000 });
  assert.equal(new URL(page.url()).origin, platform);
  const local = await page.evaluate(
    async () => (await (await fetch('/api/deployment')).json()).localOrigin,
  );
  pid = Number(await readFile(join(workspace, '.desktop.lock'), 'utf8'));
  // The test window is hidden from startup. Native window closing is verified by smoke-electron.
  assert.equal((await fetch(local + '/api/deployment')).status, 200);

  // Explicit graceful Quit is tested against the packaged app in smoke-electron.
  console.log(
    'Portable EXE: extraction, hosted platform, client login and background local server verified.',
  );
} finally {
  await browser?.close();
  if (pid) {
    try {
      execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], {
        windowsHide: true,
        stdio: 'ignore',
      });
    } catch {}
  }
  if (child && child.exitCode === null) {
    try {
      execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
        windowsHide: true,
        stdio: 'ignore',
      });
    } catch {}
    await exit;
  }
  central.closeAllConnections();
  await new Promise((done) => central.close(done));
  await rm(data, {
    recursive: true,
    force: true,
    maxRetries: 20,
    retryDelay: 200,
  });
}
