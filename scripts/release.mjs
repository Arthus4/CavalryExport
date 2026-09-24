import { generateKeyPairSync, createPrivateKey, randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { signManifest, verifyManifest, checksum } from '../server/byoc/releases.mjs';
const [action, path, out] = process.argv.slice(2);
if (action === 'keygen') {
  await mkdir(path, { recursive: true, mode: 0o700 });
  const pair = generateKeyPairSync('ed25519'),
    passphrase = randomBytes(32).toString('hex');
  await writeFile(
    join(path, 'signing.key'),
    pair.privateKey.export({
      type: 'pkcs8',
      format: 'pem',
      cipher: 'aes-256-cbc',
      passphrase,
    }),
    { flag: 'wx', mode: 0o600 },
  );
  await writeFile(join(path, 'signing.passphrase'), passphrase, {
    flag: 'wx',
    mode: 0o600,
  });
  await writeFile(
    join(path, 'signing.pub'),
    pair.publicKey.export({ type: 'spki', format: 'pem' }),
    { flag: 'wx', mode: 0o644 },
  );
  console.log(
    'Offline signing key created. Keep signing.key and its passphrase offline, separately from the Control Plane.',
  );
} else if (action === 'sign') {
  const source = JSON.parse(await readFile(path, 'utf8')),
    keyPath = process.env.SIGNING_KEY_FILE,
    passphrase = (await readFile(process.env.SIGNING_PASSPHRASE_FILE, 'utf8')).trim();
  const key = createPrivateKey({ key: await readFile(keyPath), passphrase });
  const packages = [];
  for (const entry of source.templates) {
    const bytes = await readFile(entry.file);
    delete entry.file;
    entry.bytes = bytes.length;
    entry.sha256 = checksum(bytes);
    packages.push({ sha256: entry.sha256, base64: bytes.toString('base64') });
  }
  const envelope = signManifest(source, key);
  const { createPublicKey } = await import('node:crypto');
  verifyManifest(envelope, createPublicKey(key).export({ type: 'spki', format: 'pem' }));
  await writeFile(out, JSON.stringify({ envelope, packages }), {
    flag: 'wx',
    mode: 0o600,
  });
  console.log('Signed publication created.');
} else
  throw Error(
    'Usage: node scripts/release.mjs keygen DIRECTORY | sign manifest.json publication.json',
  );
