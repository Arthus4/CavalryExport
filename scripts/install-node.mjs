import { readFile, mkdir, writeFile, copyFile, access, chown, unlink } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { randomBytes, generateKeyPairSync } from 'node:crypto';
import { httpsOrigin, id, text } from '../server/byoc/http.mjs';
import { encryptSecrets } from '../server/byoc/secrets.mjs';
import { verifyManifest } from '../server/byoc/releases.mjs';
import { totpAuth } from '../server/totp-auth.mjs';
const config = JSON.parse(await readFile(process.argv[2] || '/config.json', 'utf8')),
  root = resolve(process.env.INSTALL_DIR || '/install');
if (!id(config.nodeId) || !/^[a-f0-9]{64}$/.test(config.token)) throw Error('Invalid enrollment.');
config.manifest = verifyManifest(config.envelope, config.publicKey);
const nodeOrigin = httpsOrigin(config.origin);
httpsOrigin(config.controlPlane);
const owner = text(config.owner, 254);
for (const k of ['node', 'postgres', 'proxy'])
  if (!/^[a-z0-9][a-z0-9./:_-]+@sha256:[a-f0-9]{64}$/.test(config.manifest?.components?.[k]?.image))
    throw Error('Pinned release images required.');
try {
  await access(join(root, 'release.env'));
  throw Error('Installation already exists. Use the updater; do not overwrite customer data.');
} catch (e) {
  if (e.code !== 'ENOENT') throw e;
}
for (const d of ['secrets', 'updates', 'data', 'data/auth'])
  await mkdir(join(root, d), { recursive: true, mode: 0o700 });
const write = (p, s) => writeFile(join(root, p), s, { flag: 'wx', mode: 0o600 });
const keys = generateKeyPairSync('ed25519');
await write('secrets/postgres_password', randomBytes(32).toString('hex'));
await write('secrets/update_public_key', config.publicKey);
await write('secrets/node_private_key', keys.privateKey.export({ type: 'pkcs8', format: 'pem' }));
await write(
  'secrets/node_config',
  JSON.stringify({
    nodeId: config.nodeId,
    token: config.token,
    controlPlane: config.controlPlane,
    origin: nodeOrigin,
    version: config.manifest.version,
  }),
);
await write(
  'release.env',
  'NODE_IMAGE=' +
    config.manifest.components.node.image +
    '\nPOSTGRES_IMAGE=' +
    config.manifest.components.postgres.image +
    '\nPROXY_IMAGE=' +
    config.manifest.components.proxy.image +
    '\nNODE_DOMAIN=' +
    new URL(nodeOrigin).hostname +
    '\nAUTH_OWNER_EMAIL=' +
    owner +
    '\nNODE_RELEASE_VERSION=' +
    config.manifest.version +
    '\nRELEASE_SEQUENCE=' +
    config.manifest.sequence +
    '\nCAVALRY_SECRET_DIR=/dev/shm/cavalry-node-secrets\n',
);
await copyFile(new URL('../deploy/node/compose.yml', import.meta.url), join(root, 'compose.yml'));
await copyFile(
  new URL('../deploy/node/install-service.sh', import.meta.url),
  join(root, 'install-service.sh'),
);
await copyFile(
  new URL('../deploy/node/start-node.sh', import.meta.url),
  join(root, 'start-node.sh'),
);
await copyFile(new URL('../deploy/node/Caddyfile', import.meta.url), join(root, 'Caddyfile'));
await copyFile(
  new URL('../deploy/node/apply-update.sh', import.meta.url),
  join(root, 'apply-update.sh'),
);
const auth = await totpAuth({ dir: join(root, 'data/auth'), ownerEmail: owner });
const token = await auth.invite(owner);
await write('owner-activation.txt', nodeOrigin + '/#activate=' + token + '\n');
if (process.platform !== 'win32') {
  for (const p of [
    'secrets',
    'updates',
    'data',
    'data/auth',
    'secrets/postgres_password',
    'secrets/update_public_key',
    'secrets/node_private_key',
    'secrets/node_config',
    'data/auth/key',
    'data/auth/accounts.enc',
  ])
    await chown(join(root, p), 1000, 1000);
}
const values = {};
for (const name of ['postgres_password', 'update_public_key', 'node_private_key', 'node_config']) {
  values[name] = await readFile(join(root, 'secrets', name), 'utf8');
}
const master = randomBytes(32);
await write('secrets/master.key', master);
await write('secrets/secrets.enc', JSON.stringify(encryptSecrets(values, master)));
for (const name of Object.keys(values)) await unlink(join(root, 'secrets', name));
console.log(
  'Node files prepared. Point your DNS to this server, start Compose, then read owner-activation.txt locally. No private link or credential was sent to the control plane.',
);
