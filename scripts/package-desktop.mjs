import { cp, mkdir, readFile, writeFile, readdir, stat, access } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { authOrigin } from '../server/central-login.mjs';
const root = fileURLToPath(new URL('../', import.meta.url));
process.chdir(root);
if (process.platform !== 'win32' || process.arch !== 'x64')
  throw Error('Build this Windows x64 distribution on Windows x64.');
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const build = join(root, 'build', 'desktop-' + stamp),
  payload = join(build, 'app'),
  linux = join(build, 'linux'),
  out = join(root, 'releases');
const pkg = JSON.parse(await readFile('package.json', 'utf8')),
  lock = JSON.parse(await readFile('package-lock.json', 'utf8'));
const run = (file, args) => {
  const result = spawnSync(file, args, {
    cwd: root,
    stdio: 'inherit',
    windowsHide: true,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw Error(file + ' failed.');
};
const hash = async (file) => {
  const sha = createHash('sha256');
  for await (const b of createReadStream(file)) sha.update(b);
  return sha.digest('hex');
};
const quote = (s) => "'" + s.replaceAll("'", "''") + "'";
const zip = (from, to) =>
  run('powershell.exe', [
    '-NoProfile',
    '-NonInteractive',
    '-Command',
    'Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::CreateFromDirectory(' +
      quote(from) +
      ',' +
      quote(to) +
      ')',
  ]);
await mkdir(payload, { recursive: true });
await mkdir(linux, { recursive: true });
await mkdir(out, { recursive: true });
if (process.env.CAVALRY_AUTH_URL)
  await writeFile(
    join(payload, 'platform.json'),
    JSON.stringify({ url: authOrigin(process.env.CAVALRY_AUTH_URL) }),
  );
// Explicit allowlist: never copy .env, accounts, media, backups or a live database.
for (const name of [
  'dist',
  'public',
  'src',
  'server',
  'shared',
  'scripts',
  'deploy',
  'package.json',
  'THIRD_PARTY.md',
  'DESKTOP.md',
  'CENTRAL-LOGIN.md',
  'SELF-HOSTED.md',
  'ARCHITECTURE.md',
])
  await cp(name, join(payload, name), {
    recursive: true,
    filter: (p) => !p.endsWith('.env'),
  });
await cp('node-runtime/node.exe', join(payload, 'node.exe'));
await cp('node-runtime/LICENSE', join(payload, 'NODE-LICENSE.txt'));
await cp('deploy/desktop/PORTABLE.txt', join(payload, 'READ-ME-FIRST.txt'));
for (const [path, info] of Object.entries(lock.packages)) {
  if (!path || info.dev || info.link) continue;
  try {
    await access(path);
  } catch (e) {
    if (e.code === 'ENOENT' && info.optional) continue;
    throw e;
  }
  await cp(path, join(payload, path), { recursive: true });
}
await cp('.cache/playwright', join(payload, '.cache/playwright'), {
  recursive: true,
  filter: (p) => !p.includes('.links'),
});
const csc = join(process.env.WINDIR, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
run(csc, [
  '/nologo',
  '/target:winexe',
  '/platform:x64',
  '/out:' + join(payload, 'Cavalry Node.exe'),
  '/reference:System.Windows.Forms.dll',
  '/reference:System.Drawing.dll',
  '/reference:System.Web.Extensions.dll',
  join(root, 'deploy', 'desktop', 'Launcher.cs'),
]);
const sums = [];
async function walk(dir, prefix = '') {
  for (const item of await readdir(dir, { withFileTypes: true })) {
    const name = prefix + item.name,
      file = join(dir, item.name);
    if (item.isSymbolicLink()) throw Error('Unexpected link in distribution.');
    if (item.isDirectory()) await walk(file, name + '/');
    else sums.push((await hash(file)) + '  ' + name);
  }
}
await walk(payload);
await writeFile(join(payload, 'SHA256SUMS'), sums.join('\n') + '\n');
const payloadZip = join(build, 'payload.zip');
zip(payload, payloadZip);
const installer = join(build, 'Cavalry-Node-Setup.exe');
run(csc, [
  '/nologo',
  '/target:winexe',
  '/platform:x64',
  '/out:' + installer,
  '/reference:System.Windows.Forms.dll',
  '/reference:System.IO.Compression.dll',
  '/reference:System.IO.Compression.FileSystem.dll',
  '/resource:' + payloadZip + ',payload.zip',
  join(root, 'deploy', 'desktop', 'Setup.cs'),
]);
for (const name of [
  'src',
  'public',
  'server',
  'shared',
  'scripts',
  'deploy',
  'package.json',
  'package-lock.json',
  'index.html',
  'vite.config.ts',
  'tsconfig.json',
  'Dockerfile',
  '.dockerignore',
  'SELF-HOSTED.md',
  'DESKTOP.md',
  'CENTRAL-LOGIN.md',
  'THIRD_PARTY.md',
])
  await cp(name, join(linux, name), {
    recursive: true,
    filter: (p) => !p.endsWith('.env'),
  });
const linuxZip = join(build, 'Cavalry-Node-Linux.zip');
zip(linux, linuxZip);
const packages = [];
for (const [platform, file, name] of [
  ['windows', installer, 'Cavalry-Node-Setup.exe'],
  ['windows-portable', payloadZip, 'Cavalry-Node-Portable.zip'],
  ['linux', linuxZip, 'Cavalry-Node-Linux.zip'],
]) {
  packages.push({
    platform,
    file: name,
    version: pkg.version,
    bytes: (await stat(file)).size,
    sha256: await hash(file),
    signed: false,
  });
  await cp(file, join(out, name));
}
let previous = [];
try {
  previous = JSON.parse(await readFile(join(out, 'distributions.json'), 'utf8')).packages || [];
} catch (e) {
  if (e.code !== 'ENOENT') throw e;
}
await writeFile(
  join(out, 'distributions.json'),
  JSON.stringify(
    {
      packages: [
        ...previous.filter((p) => !packages.some((n) => n.platform === p.platform)),
        ...packages,
      ],
    },
    null,
    2,
  ) + '\n',
);
console.log('Created Windows portable ZIP, installer and Linux source package in ' + resolve(out));
console.log('Unsigned development artifacts. No automatic update installation is enabled.');
