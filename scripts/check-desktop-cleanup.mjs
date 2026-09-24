import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
const root = await mkdtemp(join(tmpdir(), 'cavalry-cleanup-exe-'));
try {
  const base = join(root, 'Local'),
    state = join(base, 'Cavalry Node'),
    work = join(root, 'Work');
  await mkdir(state, { recursive: true });
  await writeFile(join(state, 'desktop-location.json'), JSON.stringify({ folder: work }));
  for (const name of ['media', 'renders', '.cavalry']) {
    await mkdir(join(work, name), { recursive: true });
    await writeFile(join(work, name, 'fixture'), 'delete');
  }
  await writeFile(
    join(work, '.cavalry', 'desktop-owner'),
    JSON.stringify({ email: 'fixture@example.test' }),
  );
  await writeFile(join(work, 'keep.txt'), 'keep');
  await mkdir(join(base, 'Cavalry', 'Runtime'), { recursive: true });
  await writeFile(join(base, 'Cavalry', 'Runtime', 'fixture'), 'delete');
  const env = {
    ...process.env,
    LOCALAPPDATA: base,
    CAVALRY_UNINSTALL_TEMP: join(root, 'helper-profile'),
    CAVALRY_DESKTOP_DATA_DIR: join(state, 'workspace'),
  };
  delete env.ELECTRON_RUN_AS_NODE;
  const code = await new Promise((done, reject) => {
    const child = spawn(resolve(process.argv[2]), ['--uninstall-cleanup'], {
      env,
      windowsHide: true,
      stdio: 'ignore',
    });
    const timer = setTimeout(() => {
      child.kill();
      reject(Error('Cleanup timed out.'));
    }, 30000);
    child.once('error', reject);
    child.once('exit', (code) => {
      clearTimeout(timer);
      done(code);
    });
  });
  assert.equal(code, 0);
  await assert.rejects(readFile(join(state, 'desktop-location.json')), {
    code: 'ENOENT',
  });
  await assert.rejects(readFile(join(work, 'media', 'fixture')), {
    code: 'ENOENT',
  });
  assert.equal(await readFile(join(work, 'keep.txt'), 'utf8'), 'keep');
  console.log(
    'Packaged Windows cleanup deleted only the isolated Cavalry fixture, including media and renders.',
  );
} finally {
  assert.ok(root.startsWith(join(tmpdir(), 'cavalry-cleanup-exe-')));
  await rm(root, {
    recursive: true,
    force: true,
    maxRetries: 10,
    retryDelay: 500,
  });
}
