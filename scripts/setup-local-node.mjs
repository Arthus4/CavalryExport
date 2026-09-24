import { mkdir, readFile, writeFile, chown } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { encryptSecrets } from '../server/byoc/secrets.mjs';
const ownerEmail = (process.env.AUTH_OWNER_EMAIL || '').trim().toLowerCase();
if (ownerEmail.length > 254 || !/^\S+@[^\s@]+\.[^\s@]+$/.test(ownerEmail))
  throw Error('Set a valid AUTH_OWNER_EMAIL.');
const data = process.env.DATA_DIR || '/app/data',
  authDir = join(data, 'auth');
await mkdir(authDir, { recursive: true, mode: 0o700 });
const keyPath = join(authDir, 'local-node.key'),
  vaultPath = join(authDir, 'local-node.enc');
let key;
try {
  key = await readFile(keyPath);
} catch (e) {
  if (e.code !== 'ENOENT') throw e;
  key = randomBytes(32);
  await writeFile(keyPath, key, { flag: 'wx', mode: 0o600 });
}
try {
  await readFile(vaultPath);
} catch (e) {
  if (e.code !== 'ENOENT') throw e;
  await writeFile(
    vaultPath,
    JSON.stringify(encryptSecrets({ postgres_password: randomBytes(32).toString('hex') }, key)),
    { flag: 'wx', mode: 0o600 },
  );
}
for (const path of [data, authDir, keyPath, vaultPath]) await chown(path, 1000, 1000);
console.log(
  'Storage ready. Open http://127.0.0.1:47831 and sign in through your central Cavalry platform.',
);
