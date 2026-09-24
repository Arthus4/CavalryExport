import { cp, mkdir, readFile, writeFile, readdir, stat, access } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { authOrigin } from '../server/central-login.mjs';
const root = fileURLToPath(new URL('../', import.meta.url));
process.chdir(root);
if (process.platform !== 'win32' || process.arch !== 'x64') throw Error('Build on Windows x64.');
const platform = authOrigin(process.env.CAVALRY_AUTH_URL || ''),
  pkg = JSON.parse(await readFile('package.json', 'utf8')),
  lock = JSON.parse(await readFile('package-lock.json', 'utf8'));
const stage = join(root, 'build', 'native-' + new Date().toISOString().replace(/[:.]/g, '-')),
  payload = join(stage, 'app'),
  app = join(payload, 'app');
await mkdir(join(app, 'desktop'), { recursive: true });
for (const name of ['public', 'server', 'THIRD_PARTY.md'])
  await cp(name, join(app, name), { recursive: true });
for (const name of [
  'native-companion.mjs',
  'native-peer.mjs',
  'external-login.mjs',
  'workspace.mjs',
  'bridge.mjs',
  'uninstall.mjs',
])
  await cp(join('desktop', name), join(app, 'desktop', name));
await writeFile(join(app, 'desktop/platform.json'), JSON.stringify({ url: platform }));
await writeFile(
  join(app, 'package.json'),
  JSON.stringify({
    name: 'cavalry-native',
    version: pkg.version,
    type: 'module',
    private: true,
  }),
);
await cp('node-runtime/node.exe', join(app, 'node.exe'));
await cp('node-runtime/LICENSE', join(app, 'NODE-LICENSE.txt'));
await mkdir(join(app, 'shared'), { recursive: true });
for (const [from, to] of [
  ['shared/studioCommands.ts', 'shared/studioCommands.js'],
  ['src/peerTransport.ts', 'shared/peerTransport.js'],
])
  await build({
    entryPoints: [resolve(from)],
    outfile: join(app, to),
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'node24',
    minify: true,
  });
for (const [file, from, to] of [
  ['server/byoc/projects.mjs', '../../shared/studioCommands.ts', '../../shared/studioCommands.js'],
  ['desktop/native-peer.mjs', '../src/peerTransport.ts', '../shared/peerTransport.js'],
]) {
  const path = join(app, file);
  await writeFile(path, (await readFile(path, 'utf8')).replace(from, to));
}
for (const [path, info] of Object.entries(lock.packages)) {
  if (!path || info.dev || info.link) continue;
  try {
    await access(path);
  } catch (e) {
    if (e.code === 'ENOENT' && info.optional) continue;
    throw e;
  }
  await cp(path, join(app, path), { recursive: true });
}
for (const name of (await readdir('.cache/playwright')).filter((n) =>
  /^chromium-\d+$|^winldd-\d+$/.test(n),
))
  await cp(join('.cache/playwright', name), join(app, '.cache/playwright', name), {
    recursive: true,
  });
const run = (file, args) => {
  const r = spawnSync(file, args, { stdio: 'inherit', windowsHide: true });
  if (r.error) throw r.error;
  if (r.status !== 0) throw Error('Build command failed.');
};
run(join(process.env.WINDIR, 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'), [
  '/nologo',
  '/target:winexe',
  '/platform:x64',
  '/out:' + join(payload, 'Cavalry.exe'),
  '/reference:System.Windows.Forms.dll',
  '/reference:System.Drawing.dll',
  '/reference:System.Web.Extensions.dll',
  '/reference:System.Security.dll',
  '/resource:' + resolve('desktop/icon.png') + ',cavalry.png',
  resolve('desktop/NativePanel.cs'),
]);
console.log('Native app: ' + payload);
if (process.env.CAVALRY_PACKAGE_DIR_ONLY === '1') process.exit(0);
const nsisRoot = join(process.env.LOCALAPPDATA, 'electron-builder/Cache/nsis-3.0.4.1');
let compiler;
for (const folder of await readdir(nsisRoot)) {
  const candidate = join(nsisRoot, folder, 'makensis.exe');
  try {
    await access(candidate);
    compiler = candidate;
    break;
  } catch {}
}
if (!compiler) throw Error('Install NSIS 3 to build the Windows installer.');
const name = 'Cavalry-Setup-' + pkg.version + '.exe',
  file = join(stage, name);
run(compiler, [
  '/V2',
  '/DPAYLOAD_DIR=' + payload,
  '/DOUTPUT_FILE=' + file,
  '/DAPP_VERSION=' + pkg.version,
  resolve('desktop/native-installer.nsi'),
]);
const hash = createHash('sha256');
for await (const chunk of createReadStream(file)) hash.update(chunk);
const item = {
  platform: 'windows-app',
  file: name,
  version: pkg.version,
  bytes: (await stat(file)).size,
  sha256: hash.digest('hex'),
  signed: false,
};
await mkdir('releases', { recursive: true });
await cp(file, join('releases', name));
let manifest = { packages: [] };
try {
  manifest = JSON.parse(await readFile('releases/distributions.json', 'utf8'));
} catch (e) {
  if (e.code !== 'ENOENT') throw e;
}
manifest.packages = [item, ...manifest.packages.filter((p) => p.platform !== 'windows-app')];
await writeFile('releases/distributions.json', JSON.stringify(manifest, null, 2) + '\n');
console.log('Windows installer: ' + resolve('releases', name));
