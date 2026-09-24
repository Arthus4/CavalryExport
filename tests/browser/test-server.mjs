import { createApp } from '../../server/index.mjs';

const owner = 'browser-tests@example.test';
const auth = {
  async handle(req, res, path) {
    if (path !== '/api/auth/session' || req.method !== 'GET') return false;
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    });
    res.end(JSON.stringify({ email: owner, owner: true, configured: true }));
    return true;
  },
  user: () => owner,
  isActive: (email) => email === owner,
  accountVersion: (email) => (email === owner ? 'browser-tests' : null),
};
const { mkdir } = await import('node:fs/promises');
const { join } = await import('node:path');
await mkdir(join(process.env.DATA_DIR, 'auth'), { recursive: true });
let database;
if (process.env.TEST_NODE === 'true') {
  const { PGlite } = await import('@electric-sql/pglite');
  database = new PGlite();
  await (await import('../../server/byoc/postgres.mjs')).migrate(database);
}
const actualAuth =
  process.env.TEST_CENTRAL_LOGIN === 'true'
    ? (await import('../../server/central-login.mjs')).nodeLogin({
        platform: 'http://127.0.0.1:3002',
        ownerEmail: owner,
      })
    : auth;
const server = await createApp({
  auth: actualAuth,
  ownerEmail: owner,
  database,
  localFiles: database
    ? await (await import('../../server/local-files.mjs')).localFiles(process.env.DATA_DIR, owner)
    : undefined,
  mode: database ? 'node' : 'standalone',
});
server.listen(Number(process.env.API_PORT), '127.0.0.1');
