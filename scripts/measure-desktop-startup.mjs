import { spawn, execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createServer } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import assert from 'node:assert/strict';
process.env.PLAYWRIGHT_BROWSERS_PATH = resolve('.cache/playwright');
const { chromium } = await import('playwright');
const dir = await mkdtemp(join(tmpdir(), 'cavalry-startup-'));
const central = createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ email: null, configured: true }));
});
const listen = (s) => new Promise((done) => s.listen(0, '127.0.0.1', () => done(s.address().port)));
const platform = 'http://127.0.0.1:' + (await listen(central)),
  measurements = [];
try {
  for (let i = 0; i < 2; i++) {
    const reservation = createServer(),
      port = await listen(reservation);
    await new Promise((done) => reservation.close(done));
    const env = {
      ...process.env,
      LOCALAPPDATA: dir,
      CAVALRY_AUTH_URL: platform,
      CAVALRY_DESKTOP_DATA_DIR: join(dir, 'workspace'),
      CAVALRY_DESKTOP_HIDDEN: '1',
      CAVALRY_DESKTOP_EPHEMERAL_PORT: '1',
    };
    delete env.ELECTRON_RUN_AS_NODE;
    const start = performance.now(),
      child = spawn(resolve(process.argv[2]), ['--remote-debugging-port=' + port], {
        env,
        windowsHide: true,
        stdio: 'ignore',
      });
    const exit = new Promise((done, reject) => {
      child.once('exit', done);
      child.once('error', reject);
    });
    exit.catch(() => {});
    let browser;
    try {
      let ready = false;
      for (let j = 0; j < 600; j++) {
        try {
          if ((await fetch('http://127.0.0.1:' + port + '/json/version')).ok) {
            ready = true;
            break;
          }
        } catch {}
        if (child.exitCode !== null) throw Error('App exited before startup');
        await delay(200);
      }
      assert.ok(ready, 'Startup timed out');
      browser = await chromium.connectOverCDP('http://127.0.0.1:' + port);
      const page = browser.contexts()[0].pages()[0];
      await page.getByRole('link', { name: 'Sign in with Cavalry' }).waitFor({ timeout: 30000 });
      const seconds = Math.round((performance.now() - start) / 100) / 10;
      measurements.push({ run: i + 1, seconds });
      console.log(JSON.stringify(measurements.at(-1)));
    } finally {
      await browser?.close();
      if (child.exitCode === null)
        execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
          windowsHide: true,
          stdio: 'ignore',
        });
      await exit;
      await delay(1000);
    }
  }
  await writeFile(
    process.argv[3] || 'test-results/startup.json',
    JSON.stringify({ executable: process.argv[2], measurements }, null, 2),
  );
} finally {
  central.closeAllConnections();
  await new Promise((done) => central.close(done));
  await rm(dir, {
    recursive: true,
    force: true,
    maxRetries: 20,
    retryDelay: 200,
  });
}
