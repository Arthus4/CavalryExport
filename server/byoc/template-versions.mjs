import { mkdir, readFile, writeFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { importTemplate } from '../templates.mjs';
import { verifyManifest, verifyPackage, checksum } from './releases.mjs';
export async function templateVersions(dir) {
  const root = join(dir, 'template-versions');
  await mkdir(root, { recursive: true, mode: 0o700 });
  return {
    async installed(version) {
      try {
        return JSON.parse(await readFile(join(root, 'installed.json'), 'utf8')).version === version;
      } catch (e) {
        if (e.code === 'ENOENT') return false;
        throw e;
      }
    },
    async markInstalled(version) {
      await writeFile(join(root, 'installed.json'), JSON.stringify({ version }), { mode: 0o600 });
    },
    async save(t) {
      try {
        await writeFile(join(root, t.id + '.json'), JSON.stringify(t), {
          flag: 'wx',
          mode: 0o600,
        });
      } catch (e) {
        if (e.code !== 'EEXIST') throw e;
        const previous = JSON.parse(await readFile(join(root, t.id + '.json'), 'utf8'));
        if (
          [
            'source',
            'assets',
            'inputs',
            'name',
            'filename',
            'duration',
            'account',
            'templateFamily',
            'templateVersion',
          ].some((k) => JSON.stringify(previous[k]) !== JSON.stringify(t[k]))
        )
          throw Error('Immutable template version already exists.');
      }
    },
    async load() {
      const result = [];
      for (const file of await readdir(root))
        if (/^[a-f0-9-]{36}\.json$/.test(file))
          result.push(JSON.parse(await readFile(join(root, file), 'utf8')));
      return result;
    },
  };
}
export async function installTemplateUpdates({
  versions,
  owner,
  inspect,
  templates,
  updatesDir,
  keyFile,
  releaseVersion,
}) {
  if (!updatesDir || !keyFile || !releaseVersion || (await versions.installed(releaseVersion)))
    return;
  let envelope;
  try {
    envelope = JSON.parse(await readFile(join(updatesDir, 'available.json'), 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT') return;
    throw e;
  }
  const m = verifyManifest(envelope, await readFile(keyFile, 'utf8'));
  if (m.version !== releaseVersion) return; // Staging is not installing.
  for (const entry of m.templates) {
    const pkg = verifyPackage(await readFile(join(updatesDir, entry.sha256 + '.json')), entry);
    if (
      pkg.schema !== 1 ||
      !pkg.template ||
      Object.keys(pkg).some((k) => !['schema', 'template'].includes(k))
    )
      throw Error('Unsupported template package.');
    const t = importTemplate(pkg.template),
      digest = checksum(Buffer.from(entry.id + '@' + entry.version)).slice(0, 32);
    t.id = [
      digest.slice(0, 8),
      digest.slice(8, 12),
      digest.slice(12, 16),
      digest.slice(16, 20),
      digest.slice(20),
    ].join('-');
    t.account = owner;
    t.templateFamily = entry.id;
    t.templateVersion = entry.version;
    t.versionDate = m.issuedAt;
    const compositions = await inspect(t);
    await versions.save(t);
    for (const c of compositions) templates.set(c.id, c);
  }
  await versions.markInstalled(releaseVersion);
}
