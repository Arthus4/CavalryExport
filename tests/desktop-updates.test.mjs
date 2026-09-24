import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { desktopUpdates, updateRelease } from '../desktop/updates.mjs';

test('beta updates are numerically ordered and stable installs ignore betas', () => {
  const release = (version) => ({
    packages: [
      {
        platform: 'windows-app',
        version,
        file: 'Cavalry-Companion-Setup-' + version + '.exe',
        url: '/api/distributions/windows-app',
        bytes: 1,
        sha256: 'a'.repeat(64),
      },
    ],
  });
  for (const [current, next, offered] of [
    ['0.1.0-beta.1', '0.1.0-beta.2', true],
    ['0.1.0-beta.2', '0.1.0-beta.10', true],
    ['0.1.0-beta.2', '0.1.0-beta.1', false],
    ['0.1.0-beta.1', '0.1.0-beta.1', false],
    ['0.1.0-beta.1', '0.1.0', true],
    ['0.1.0', '0.2.0-beta.1', false],
    ['0.2.0-beta.1', '0.1.0', false],
    ['0.1.0-beta.1', '0.2.0-beta.1', true],
  ])
    assert.equal(Boolean(updateRelease(release(next), current)), offered, current + ' -> ' + next);
  for (const bad of [
    '0.1.0-beta',
    '0.1.0-beta.01',
    '0.1.0-beta.1/../x',
    '0.1.0-beta.9007199254740992',
    '01.1.0',
  ])
    assert.throws(() => updateRelease(release(bad), '0.1.0-beta.1'));
});

test('updates are opt-in, versioned, bounded and verified again before execution', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cavalry-update-test-')),
    bytes = Buffer.from('fixture, never executable');
  const item = {
    platform: 'windows-app',
    version: '1.2.0',
    file: 'Cavalry-Companion-Setup-1.2.0.exe',
    url: '/api/distributions/windows-app',
    bytes: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex'),
  };
  let downloads = 0,
    checks = 0,
    executions = 0,
    corrupt = false;
  const request = async (path) => {
    if (path === '/api/distributions') {
      checks++;
      return Response.json({ packages: [item] });
    }
    assert.equal(path, '/api/distributions/windows-app');
    downloads++;
    return new Response(corrupt ? Buffer.alloc(bytes.length) : bytes, {
      headers: { 'Content-Length': String(bytes.length) },
    });
  };
  const updater = desktopUpdates({
    current: '1.1.14',
    dir,
    request,
    launch: async (path) => {
      assert.deepEqual(await readFile(path), bytes);
      executions++;
    },
  });
  try {
    for (const current of ['1.2.0', '1.3.0', '2.0.0'])
      assert.equal(updateRelease({ packages: [item] }, current), null);
    for (const bad of [
      { url: 'https://attacker.test/setup.exe' },
      { file: '../setup.exe' },
      { version: '1.2.0 & cmd' },
      { bytes: -1 },
      { sha256: 'x' },
      { bytes: 5 * 1024 ** 3 },
    ])
      assert.throws(() => updateRelease({ packages: [{ ...item, ...bad }] }, '1.0.0'));
    await Promise.all([updater.check(), updater.check()]);
    await updater.check();
    assert.equal(checks, 1);
    assert.equal(downloads, 0);
    assert.equal(updater.snapshot().status, 'available');
    corrupt = true;
    await updater.download();
    assert.equal(updater.snapshot().status, 'error');
    await updater.install();
    assert.equal(executions, 0);
    corrupt = false;
    await updater.download();
    assert.equal(updater.snapshot().status, 'ready');
    assert.equal(executions, 0);
    const file = join(dir, 'cavalry-update-' + item.sha256 + '.exe');
    await writeFile(file, Buffer.alloc(bytes.length));
    await updater.install();
    assert.equal(executions, 0);
    assert.equal(updater.snapshot().status, 'error');
    await updater.download();
    await updater.install();
    assert.equal(executions, 1);
    assert.equal(downloads, 3);
  } finally {
    await updater.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test('failed update checks are throttled and closing aborts a pending request', async () => {
  let calls = 0;
  const updater = desktopUpdates({
    current: '1.0.0',
    dir: 'unused',
    launch: () => assert.fail(),
    request: async () => {
      calls++;
      throw Error('offline');
    },
  });
  await updater.check();
  await updater.check();
  assert.equal(calls, 1);
  await updater.check(true);
  assert.equal(calls, 2);
  await updater.close();
  const pending = desktopUpdates({
    current: '1.0.0',
    dir: 'unused',
    launch: () => assert.fail(),
    request: (_path, { signal }) =>
      new Promise((_, reject) =>
        signal.addEventListener('abort', () => reject(signal.reason), {
          once: true,
        }),
      ),
  });
  void pending.check();
  await pending.close();
});
