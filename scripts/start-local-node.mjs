import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { decryptSecrets } from '../server/byoc/secrets.mjs';
import { connectDatabase } from '../server/byoc/postgres.mjs';
const authDir = join(process.env.DATA_DIR || '/app/data', 'auth');
const secrets = decryptSecrets(
  JSON.parse(await readFile(join(authDir, 'local-node.enc'), 'utf8')),
  await readFile(join(authDir, 'local-node.key')),
);
await writeFile('/run/cavalry/postgres_password', secrets.postgres_password, {
  mode: 0o600,
});
// Credentials exist only in a tmpfs Docker volume, regenerated on every start.
// PostgreSQL may restart once if it raced this writer after a host reboot.
let database;
for (let attempt = 0; attempt < 60; attempt++) {
  try {
    database = await connectDatabase();
    break;
  } catch (e) {
    if (attempt === 59) throw e;
    await new Promise((done) => setTimeout(done, 2000));
  }
}
const { createApp } = await import('../server/index.mjs');
const { nodeLogin } = await import('../server/central-login.mjs');
const auth = nodeLogin({
  platform: process.env.CAVALRY_AUTH_URL,
  ownerEmail: process.env.AUTH_OWNER_EMAIL?.trim().toLowerCase(),
  secure: false,
});
const server = await createApp({ mode: 'node', database, auth });
server.listen(3001, '0.0.0.0', () => console.log('Cavalry Node ready.'));
let stopping = false;
const stop = () => {
  if (stopping) return;
  stopping = true;
  server.close(() => {});
  server.closeIdleConnections();
};
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
