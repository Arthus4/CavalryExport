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
const server = await createApp({
  auth,
  ownerEmail: owner,
});
server.listen(Number(process.env.API_PORT), '127.0.0.1');
