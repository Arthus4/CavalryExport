import { readFile, writeFile, chmod, chown } from 'node:fs/promises';
import { join } from 'node:path';
import { decryptSecrets } from '../server/byoc/secrets.mjs';
const values = decryptSecrets(
  JSON.parse(await readFile('/vault/secrets.enc', 'utf8')),
  await readFile('/vault/master.key'),
);
const names = ['postgres_password', 'update_public_key', 'node_private_key', 'node_config'];
for (const name of names) {
  if (typeof values[name] !== 'string') throw Error('Missing secret.');
  const file = join('/runtime', name);
  await writeFile(file, values[name], { mode: 0o600 });
  await chown(file, 1000, name === 'postgres_password' ? 999 : 1000);
  await chmod(file, name === 'postgres_password' ? 0o640 : 0o600);
}
