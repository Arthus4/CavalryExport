import { spawn } from 'node:child_process';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import assert from 'node:assert/strict';
const app = resolve(process.argv[2]),
  data = await mkdtemp(join(tmpdir(), 'cavalry-packaged-'));
const fixture = await readFile(new URL('../tests/fixtures/text-animation.cv', import.meta.url));
function child(args, extraEnv = {}) {
  return spawn(join(app, 'node.exe'), args, {
    cwd: app,
    env: { ...process.env, ...extraEnv },
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
  });
}
let server;
try {
  server = child(['--experimental-strip-types', 'scripts/desktop.mjs']);
  const exit = new Promise((done, reject) => {
    server.once('error', reject);
    server.once('exit', (code) =>
      code === 0 ? done() : reject(Error('Packaged server exited: ' + code)),
    );
  });
  let error = '';
  server.stderr.on('data', (b) => (error += b));
  const ready = new Promise((done, reject) => {
    let text = '';
    server.stdout.on('data', (b) => {
      text += b;
      for (const line of text.split('\n')) {
        if (line.startsWith('{"event":"ready"')) {
          done(JSON.parse(line));
          return;
        }
      }
    });
    server.once('exit', () => reject(Error(error)));
  });
  server.stdin.write(
    JSON.stringify({
      dataDir: data,
      ownerEmail: 'package-test@example.test',
      port: 0,
    }) + '\n',
  );
  const info = await Promise.race([
    ready,
    new Promise((_, reject) => {
      const timer = setTimeout(() => reject(Error('Startup timeout. ' + error)), 30000);
      timer.unref();
    }),
  ]);
  const base = new URL(info.url).origin;
  assert.equal((await fetch(base + '/')).status, 200);
  assert.equal((await fetch(base + '/api/projects')).status, 401);
  server.stdin.end();
  await exit;
  server = null;
  const code = `import {Renderer} from './server/renderer.mjs';import {readFile} from 'node:fs/promises';import {execFileSync} from 'node:child_process';import ffmpeg from 'ffmpeg-static';const scene={source:process.env.SCENE,inputs:[{id:'title',node:'textShape#1',default:'Local'}],values:{title:'Local'}};const renderer=new Renderer({outputDir:process.env.OUT});const m=await renderer.inspect(scene);const file=await renderer.export([{...scene,...m}],'packaged',()=>{});const bytes=await readFile(file);if(bytes.toString('ascii',4,8)!=='ftyp')throw Error('Invalid MP4');execFileSync(ffmpeg,['-v','error','-i',file,'-f','null','-']);console.log('Packaged Chromium + Web engine + FFmpeg: MP4 verified.');`;
  const render = child(['--input-type=module', '-e', code], {
    SCENE: fixture.toString('base64'),
    OUT: data,
    PLAYWRIGHT_BROWSERS_PATH: join(app, '.cache', 'playwright'),
  });
  render.stdin.end();
  render.stdout.pipe(process.stdout);
  render.stderr.pipe(process.stderr);
  await new Promise((done, reject) => {
    render.once('error', reject);
    render.once('exit', (code) => (code === 0 ? done() : reject(Error('Packaged render failed.'))));
  });
  console.log('Packaged server, login gate, shutdown and rendering verified.');
} finally {
  if (server) {
    server.stdin.end();
    await new Promise((done) => server.once('exit', done));
  }
  await rm(data, { recursive: true, force: true });
}
