import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { verifyManifest, verifyPackage } from '../server/byoc/releases.mjs';
const dir = process.env.NODE_UPDATES_DIR || '/updates',
  key = await readFile(process.env.UPDATE_PUBLIC_KEY_FILE, 'utf8');
const minimum = Number(process.argv[2]);
if (!Number.isSafeInteger(minimum) || minimum < 1) throw Error('Installed sequence required.');
const m = verifyManifest(JSON.parse(await readFile(join(dir, 'available.json'), 'utf8')), key, {
  minimum,
});
for (const t of m.templates) verifyPackage(await readFile(join(dir, t.sha256 + '.json')), t);
for (const [name, key] of [
  ['NODE', 'node'],
  ['POSTGRES', 'postgres'],
  ['PROXY', 'proxy'],
])
  console.log(name + '_IMAGE=' + m.components[key].image);
console.log('NODE_RELEASE_VERSION=' + m.version + '\nRELEASE_SEQUENCE=' + m.sequence);
