import { mkdtemp, rm, mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import assert from 'node:assert/strict';
import { totpAuth, totp } from '../server/totp-auth.mjs';
process.env.PLAYWRIGHT_BROWSERS_PATH = resolve('.cache/playwright');
const { _electron: electron, chromium } = await import('playwright');
const { createApp } = await import('../server/index.mjs');
const folder = await mkdtemp(join(tmpdir(), 'cavalry-browser-login-'));
let app,
  browser,
  server,
  time = Date.now();
try {
  const auth = await totpAuth({
    dir: join(folder, 'auth'),
    ownerEmail: 'admin@example.test',
    secure: false,
    now: () => time,
  });
  server = await createApp({
    dataDir: join(folder, 'central'),
    auth,
    ownerEmail: 'admin@example.test',
    mode: 'standalone',
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const platform = 'http://127.0.0.1:' + server.address().port;
  const post = (path, data) =>
    fetch(platform + path, {
      method: 'POST',
      headers: { Origin: platform, 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
  const email = 'client@example.test',
    password = 'Cavalry fixture password 2026',
    token = await auth.invite(email);
  const setup = await (await post('/api/auth/setup', { token })).json();
  let bits = '';
  for (const c of setup.secret)
    bits += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0');
  const secret = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  assert.equal(
    (
      await post('/api/auth/activate', {
        token,
        password,
        code: totp(secret, Math.floor(time / 30000)),
      })
    ).status,
    200,
  );
  time += 30000;
  const env = {
    ...process.env,
    CAVALRY_AUTH_URL: platform,
    CAVALRY_DESKTOP_DATA_DIR: join(folder, 'workspace'),
    CAVALRY_DESKTOP_HIDDEN: '1',
    CAVALRY_DESKTOP_EPHEMERAL_PORT: '1',
  };
  delete env.ELECTRON_RUN_AS_NODE;
  app = await electron.launch({
    executablePath: resolve(process.argv[2]),
    env,
    timeout: 60000,
  });
  const page = await app.firstWindow();
  await page.getByRole('link', { name: 'Sign in with Cavalry' }).waitFor();
  await app.evaluate(({ shell }) => {
    shell.openExternal = async (url) => {
      globalThis.testSignInURL = url;
    };
  });
  await page.getByRole('link', { name: 'Sign in with Cavalry' }).click();
  await page.getByRole('heading', { name: 'Check your browser' }).waitFor();
  const loginURL = await app.evaluate(async () => {
    for (let i = 0; i < 100; i++) {
      if (globalThis.testSignInURL) return globalThis.testSignInURL;
      await new Promise((done) => setTimeout(done, 50));
    }
    throw Error('External browser not opened.');
  });
  browser = await chromium.launch({ headless: true });
  const site = await browser.newPage();
  await site.goto(loginURL);
  await site.getByLabel('Email address').fill(email);
  await site.getByRole('button', { name: 'Continue', exact: true }).click();
  await site.getByLabel('Password', { exact: true }).fill(password);
  await site.getByRole('button', { name: 'Continue', exact: true }).click();
  await site
    .getByLabel('Security code', { exact: true })
    .fill(totp(secret, Math.floor(time / 30000)));
  await site.getByRole('button', { name: 'Connect Cavalry Desktop', exact: true }).click();
  await page
    .getByRole('heading', { name: 'Your projects', exact: true })
    .waitFor({ timeout: 60000 });
  assert.equal(new URL(page.url()).origin, platform);
  const account = await page.evaluate(async () => await (await fetch('/api/auth/session')).json());
  assert.equal(account.email, email);
  assert.equal(account.owner, false);
  const profile = await page.evaluate(async () => {
    const r = await fetch('/api/auth/profile', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Desktop browser test' }),
    });
    return { status: r.status, body: await r.text() };
  });
  assert.equal(profile.status, 200, profile.body);
  const local = await page.evaluate(async () => await (await fetch('/api/deployment')).json());
  assert.equal(local.companion, true);
  assert.equal(await page.evaluate(async () => (await fetch('/api/projects')).status), 200);
  await mkdir('test-results', { recursive: true });
  const shot = await app.evaluate(async ({ BrowserWindow }) =>
    (
      await BrowserWindow.getAllWindows()[0].webContents.capturePage(undefined, {
        stayHidden: true,
      })
    )
      .toPNG()
      .toString('base64'),
  );
  await writeFile('test-results/external-login-studio.png', Buffer.from(shot, 'base64'));
  // Browser logout invalidates the app's linked session without copying cookies.
  await site.goto(platform + '/?account');
  await site.getByRole('button', { name: 'Self-hosted', exact: true }).click();
  await site.getByText('1 signed-in app', { exact: true }).waitFor();
  await page.goto(platform + '/?account');
  await page.getByRole('button', { name: 'Self-hosted', exact: true }).click();
  await page.getByText('This desktop app', { exact: true }).waitFor();
  assert.equal(
    await site.evaluate(async () => (await fetch('/api/auth/logout', { method: 'POST' })).status),
    200,
  );
  // A desktop left open must discover invalidation without a manual reload.
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.getByRole('link', { name: 'Sign in with Cavalry' }).waitFor();
  console.log(
    'PASS: external password/TOTP client login, hosted Studio, local Node, central POST and browser revocation.',
  );
} finally {
  await app?.close();
  await browser?.close();
  if (server) {
    server.closeAllConnections();
    await new Promise((done) => server.close(done));
  }
  await rm(folder, { recursive: true, force: true });
}
