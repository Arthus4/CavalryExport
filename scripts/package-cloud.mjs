import { cp, mkdir, readFile, writeFile, stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, delimiter } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, Platform, Arch } from 'electron-builder';
import { authOrigin } from '../server/central-login.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
process.chdir(root);
if (process.platform !== 'win32' || process.arch !== 'x64') throw Error('Build on Windows x64.');
const platform = authOrigin(process.env.CAVALRY_AUTH_URL || '');
process.env.PATH = join(root, 'node-runtime') + delimiter + process.env.PATH;
const pkg = JSON.parse(await readFile('package.json', 'utf8'));
const stage = join(root, 'build', 'cloud-' + new Date().toISOString().replace(/[:.]/g, '-')),
  payload = join(stage, 'app');
await mkdir(payload, { recursive: true });
// No application server, AI runtime, container engine, rendering browser or production npm dependencies.
for (const file of [
  'desktop/cloud-main.mjs',
  'desktop/cloud-sync.mjs',
  'desktop/external-login.mjs',
  'desktop/login-page.mjs',
  'desktop/updates.mjs',
  'desktop/explorer-folder.mjs',
  'desktop/icon.png',
  'server/central-login.mjs',
  'server/http.mjs',
  'src/design-system.css',
  'src/notifications.css',
  'src/brand-mark.svg',
  'THIRD_PARTY.md',
]) {
  const target = join(payload, file);
  await mkdir(join(target, '..'), { recursive: true });
  await cp(file, target);
}
await writeFile(join(payload, 'desktop/platform.json'), JSON.stringify({ url: platform }));
await writeFile(
  join(payload, 'package.json'),
  JSON.stringify(
    {
      name: 'cavalry',
      version: pkg.version,
      private: true,
      type: 'module',
      main: 'desktop/cloud-main.mjs',
      description: 'CavalryExport Desktop file synchronization',
      author: 'Cavalry',
    },
    null,
    2,
  ),
);
const artifactName = 'Cavalry-Setup-' + pkg.version + '.exe',
  dirOnly = process.env.CAVALRY_PACKAGE_DIR_ONLY === '1';
const outputs = await build({
  targets: Platform.WINDOWS.createTarget([dirOnly ? 'dir' : 'nsis'], Arch.x64),
  config: {
    appId: 'app.cavalry.studio',
    productName: 'CavalryExport Desktop',
    electronVersion: pkg.devDependencies.electron,
    directories: { app: payload, output: join(stage, 'out') },
    npmRebuild: false,
    files: ['**/*', '!**/node_modules/**'],
    asar: true,
    win: {
      target: 'nsis',
      executableName: 'Cavalry',
      icon: join(root, 'desktop/icon.png'),
      signExecutable: false,
      artifactName,
    },
    nsis: {
      include: join(root, 'desktop/cloud-installer.nsh'),
      artifactName,
      oneClick: true,
      perMachine: false,
      allowElevation: false,
      deleteAppDataOnUninstall: false,
      createDesktopShortcut: true,
      createStartMenuShortcut: true,
      runAfterFinish: true,
      differentialPackage: false,
      packElevateHelper: false,
    },
  },
});
if (dirOnly) {
  console.log('Prepared CavalryExport Desktop: ' + join(stage, 'out/win-unpacked/Cavalry.exe'));
  process.exit(0);
}
const file = outputs.find((p) => p.endsWith(artifactName));
if (!file) throw Error('Installer not produced.');
const hash = createHash('sha256');
for await (const chunk of createReadStream(file)) hash.update(chunk);
const releases = join(root, 'releases');
await mkdir(releases, { recursive: true });
await cp(file, join(releases, artifactName));
let manifest = { packages: [] };
try {
  manifest = JSON.parse(await readFile(join(releases, 'distributions.json'), 'utf8'));
} catch (e) {
  if (e.code !== 'ENOENT') throw e;
}
manifest.packages = [
  {
    platform: 'windows-app',
    file: artifactName,
    version: pkg.version,
    bytes: (await stat(file)).size,
    sha256: hash.digest('hex'),
    signed: false,
  },
  ...manifest.packages.filter((p) => p.platform !== 'windows-app'),
];
await writeFile(join(releases, 'distributions.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log('Cloud installer: ' + join(releases, artifactName));
