import { createServer } from 'node:http';
import { randomUUID, randomBytes, createPublicKey } from 'node:crypto';
import { readFile, mkdir, writeFile, rename } from 'node:fs/promises';
import { join, resolve, sep, extname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { totpAuth } from '../totp-auth.mjs';
import { controlStore } from './control-store.mjs';
import { nodeAuthenticator } from './enrollment.mjs';
import { verifyManifest, verifyPackage } from './releases.mjs';
import { providers, hetzner } from './providers.mjs';
import {
  body,
  send,
  securityHeaders,
  origin,
  object,
  text,
  id,
  hash,
  httpsOrigin,
  HttpError,
} from './http.mjs';
import { cloudInit } from './installer.mjs';
try {
  process.loadEnvFile();
} catch (e) {
  if (e.code !== 'ENOENT') throw e;
}
export async function createControlPlane({
  dir = resolve(process.env.DATA_DIR || 'data/control'),
  distDir = resolve('dist'),
  auth: override,
  ownerEmail = process.env.AUTH_OWNER_EMAIL,
  publicKey,
  controlPlaneUrl = process.env.CONTROL_PLANE_URL,
  provider = hetzner(),
  now = Date.now,
} = {}) {
  ownerEmail = (ownerEmail || '').trim().toLowerCase();
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const auth = override ?? (await totpAuth({ dir: join(dir, 'auth'), ownerEmail, secure: true }));
  const store = await controlStore(dir),
    authenticateNode = nodeAuthenticator(store, auth, { now });
  publicKey ??= await readFile(process.env.UPDATE_PUBLIC_KEY_FILE, 'utf8');
  const cpOrigin = httpsOrigin(controlPlaneUrl);
  const releases = join(dir, 'releases');
  await mkdir(releases, { recursive: true, mode: 0o700 });
  const latest = async (owner) => {
    try {
      return JSON.parse(await readFile(join(releases, hash(owner) + '.json'), 'utf8'));
    } catch (e) {
      if (e.code === 'ENOENT') return null;
      throw e;
    }
  };
  let publicationQueue = Promise.resolve();
  const serializePublication = (fn) => {
    const task = publicationQueue.then(fn);
    publicationQueue = task.catch(() => {});
    return task;
  };
  const publicNode = ({
    enrollmentHash: _enrollmentHash,
    publicKey: _publicKey,
    owner: _owner,
    ...node
  }) => node;
  return createServer(async (req, res) => {
    securityHeaders(res);
    try {
      const path = new URL(req.url, 'http://localhost').pathname;
      if (path === '/api/deployment') return send(res, 200, { mode: 'control-plane' });
      if (path === '/api/health') return send(res, 200, { ok: true, role: 'control-plane' });
      if (await auth.handle(req, res, path)) return;
      if (path === '/api/nodes/enroll' && req.method === 'POST') {
        const b = await body(req, 4096);
        object(b, ['nodeId', 'token', 'publicKey', 'origin']);
        if (
          !id(b.nodeId) ||
          typeof b.token !== 'string' ||
          b.token.length !== 64 ||
          typeof b.publicKey !== 'string' ||
          b.publicKey.length > 512 ||
          createPublicKey(b.publicKey).asymmetricKeyType !== 'ed25519'
        )
          throw new HttpError(400, 'Invalid enrollment.');
        const nodeOrigin = httpsOrigin(b.origin);
        await store.change((state) => {
          const n = state.nodes.find(
            (n) =>
              n.id === b.nodeId &&
              !n.revoked &&
              !n.publicKey &&
              n.enrollmentHash === hash(b.token) &&
              n.expiresAt > now(),
          );
          if (!n || !auth.isActive(n.owner))
            throw new HttpError(401, 'Enrollment expired or already used.');
          n.publicKey = b.publicKey;
          n.origin = nodeOrigin;
          n.status = 'connected';
          n.lastSeen = now();
          delete n.enrollmentHash;
        });
        return send(res, 200, { ok: true });
      }
      if (path === '/api/node/heartbeat' && req.method === 'POST') {
        const b = await body(req, 4096);
        object(b, ['version', 'status']);
        text(b.version, 80);
        if (!['ready', 'updating', 'degraded'].includes(b.status))
          throw new HttpError(400, 'Invalid status.');
        const node = authenticateNode(req, path, JSON.stringify(b));
        await store.change((state) => {
          const n = state.nodes.find((n) => n.id === node.id);
          n.version = b.version;
          n.status = b.status;
          n.lastSeen = now();
        });
        return send(res, 200, { ok: true });
      }
      if (path === '/api/node/release' && req.method === 'GET') {
        const node = authenticateNode(req, path);
        return send(res, 200, { release: await latest(node.owner) });
      }
      const packageMatch = path.match(/^\/api\/node\/packages\/([a-f0-9]{64})$/);
      if (packageMatch && req.method === 'GET') {
        const node = authenticateNode(req, path),
          envelope = await latest(node.owner);
        if (!envelope) throw new HttpError(404, 'Package unavailable.');
        const manifest = verifyManifest(envelope, publicKey, { now: now() });
        if (!manifest.templates.some((t) => t.sha256 === packageMatch[1]))
          throw new HttpError(404, 'Package unavailable.');
        const bytes = await readFile(join(releases, packageMatch[1] + '.json'));
        res.writeHead(200, {
          'Content-Type': 'application/json',
          'X-Content-Type-Options': 'nosniff',
        });
        res.end(bytes);
        return;
      }
      if (path.startsWith('/api/')) {
        const owner = auth.user(req);
        if (!owner) throw new HttpError(401, 'Sign in required.');
        if (req.method !== 'GET') origin(req);
        if (path === '/api/control/providers' && req.method === 'GET')
          return send(res, 200, { providers });
        if (path === '/api/control/nodes' && req.method === 'GET')
          return send(res, 200, {
            nodes: store
              .read()
              .nodes.filter((n) => n.owner === owner)
              .map(publicNode),
          });
        if (path === '/api/control/projects' && req.method === 'GET')
          return send(res, 200, {
            projects: store
              .read()
              .projects.filter((p) => p.owner === owner)
              .map(({ owner: _owner, ...p }) => p),
          });
        if (path === '/api/control/projects' && req.method === 'POST') {
          const b = await body(req, 4096);
          object(b, ['nodeId', 'name']);
          if (!id(b.nodeId)) throw new HttpError(400, 'Invalid node.');
          const p = {
            id: randomUUID(),
            nodeId: b.nodeId,
            name: text(b.name, 80),
            owner,
            createdAt: now(),
          };
          await store.change((state) => {
            if (!state.nodes.some((n) => n.id === b.nodeId && n.owner === owner && !n.revoked))
              throw new HttpError(404, 'Node unavailable.');
            if (state.projects.filter((v) => v.owner === owner).length >= 200)
              throw new HttpError(400, 'Project limit reached.');
            state.projects.push(p);
          });
          return send(res, 201, { id: p.id });
        }
        if (path === '/api/control/nodes' && req.method === 'POST') {
          const b = await body(req, 4096);
          object(b, ['name', 'provider']);
          if (!providers.some((p) => p.id === b.provider))
            throw new HttpError(400, 'Unknown provider.');
          const token = randomBytes(32).toString('hex'),
            node = {
              id: randomUUID(),
              owner,
              name: text(b.name, 80),
              provider: b.provider,
              status: 'pending',
              createdAt: now(),
              expiresAt: now() + 3600000,
              enrollmentHash: hash(token),
            };
          await store.change((state) => {
            if (state.nodes.filter((n) => n.owner === owner && !n.revoked).length >= 20)
              throw new HttpError(400, 'Node limit reached.');
            state.nodes.push(node);
          });
          return send(res, 201, {
            node: publicNode(node),
            enrollment: {
              nodeId: node.id,
              token,
              controlPlane: cpOrigin,
              publicKey,
            },
          });
        }
        const match = path.match(/^\/api\/control\/nodes\/([a-f0-9-]{36})\/(revoke|provision)$/);
        if (match && req.method === 'POST') {
          const node = store
            .read()
            .nodes.find((n) => n.id === match[1] && n.owner === owner && !n.revoked);
          if (!node) throw new HttpError(404, 'Node unavailable.');
          if (match[2] === 'revoke') {
            await store.change((s) => {
              s.nodes.find((n) => n.id === node.id).revoked = true;
            });
            return send(res, 200, { ok: true });
          }
          if (node.provider !== 'hetzner' || node.status !== 'pending' || node.providerId)
            throw new HttpError(
              409,
              'Provisioning unavailable. Check your cloud account before retrying.',
            );
          const b = await body(req, 20000);
          object(b, ['token', 'enrollmentToken', 'config', 'nodeOrigin']);
          if (hash(b.enrollmentToken || '') !== node.enrollmentHash || node.expiresAt <= now())
            throw new HttpError(401, 'Enrollment expired.');
          const release = await latest(owner);
          if (!release)
            throw new HttpError(
              409,
              'Publish a signed release for this account before provisioning.',
            );
          const manifest = verifyManifest(release, publicKey, { now: now() });
          const init = cloudInit({
            nodeId: node.id,
            token: b.enrollmentToken,
            controlPlane: cpOrigin,
            publicKey,
            origin: httpsOrigin(b.nodeOrigin),
            owner,
            manifest,
            envelope: release,
          });
          // Persist the attempted state BEFORE the billable call; no blind retry after timeout.
          await store.change((s) => {
            const n = s.nodes.find((n) => n.id === node.id);
            if (n.status !== 'pending') throw new HttpError(409, 'Provisioning already attempted.');
            n.status = 'provisioning';
          });
          try {
            const result = await provider.create(b.token, b.config, init);
            await store.change((s) =>
              Object.assign(
                s.nodes.find((n) => n.id === node.id),
                result,
              ),
            );
            return send(res, 201, result);
          } catch {
            await store.change((s) => {
              s.nodes.find((n) => n.id === node.id).status = 'check-provider';
            });
            throw new HttpError(
              502,
              'Provisioning result uncertain. Check your provider account; no automatic retry was made.',
            );
          }
        }
        if (path === '/api/control/hetzner/catalog' && req.method === 'POST') {
          const b = await body(req, 4096);
          object(b, ['token']);
          return send(res, 200, await provider.catalog(b.token));
        }
        if (path === '/api/control/releases' && req.method === 'GET') {
          const envelope = await latest(owner);
          return send(res, 200, {
            release: envelope ? verifyManifest(envelope, publicKey, { now: now() }) : null,
            envelope,
          });
        }
        if (path === '/api/control/releases' && req.method === 'POST') {
          if (owner !== ownerEmail) throw new HttpError(403, 'Publisher access required.');
          const b = await body(req, 95_000_000);
          object(b, ['audience', 'envelope', 'packages']);
          if (!auth.isActive(b.audience) || !Array.isArray(b.packages))
            throw new HttpError(400, 'Active audience and packages required.');
          return await serializePublication(async () => {
            const old = await latest(b.audience),
              minimum = old ? JSON.parse(Buffer.from(old.payload, 'base64')).sequence : 0;
            const m = verifyManifest(b.envelope, publicKey, {
              minimum,
              now: now(),
            });
            if (b.packages.length !== m.templates.length)
              throw new HttpError(400, 'Missing packages.');
            for (const t of m.templates) {
              const pkg = b.packages.find((p) => p.sha256 === t.sha256);
              if (!pkg || typeof pkg.base64 !== 'string')
                throw new HttpError(400, 'Missing package.');
              const bytes = Buffer.from(pkg.base64, 'base64');
              verifyPackage(bytes, t);
              await writeFile(join(releases, t.sha256 + '.json'), bytes, {
                mode: 0o600,
              });
            }
            await store.change((state) => {
              state.templateBindings ??= {};
              state.releaseVersions ??= {};
              const versionKey = hash(b.audience) + '@' + m.version;
              const content = hash(
                JSON.stringify({
                  components: m.components,
                  templates: m.templates,
                }),
              );
              if (
                state.releaseVersions[versionKey] &&
                state.releaseVersions[versionKey] !== content
              )
                throw new HttpError(409, 'Release version is immutable. Publish a new version.');
              for (const t of m.templates) {
                const k = hash(b.audience) + '@' + t.id + '@' + t.version;
                if (state.templateBindings[k] && state.templateBindings[k] !== t.sha256)
                  throw new HttpError(409, 'Template version is immutable.');
                state.templateBindings[k] = t.sha256;
              }
              state.releaseVersions[versionKey] = content;
            });
            const file = join(releases, hash(b.audience) + '.json');
            await writeFile(file + '.pending', JSON.stringify(b.envelope), {
              mode: 0o600,
            });
            await rename(file + '.pending', file);
            return send(res, 201, { version: m.version });
          });
        }
        throw new HttpError(404, 'Unknown route.');
      }
      if (!['GET', 'HEAD'].includes(req.method)) throw new HttpError(405, 'Method not allowed.');
      const file = resolve(
        distDir,
        path === '/' ? 'index.html' : decodeURIComponent(path).slice(1),
      );
      if (!file.startsWith(resolve(distDir) + sep)) throw new HttpError(404, 'Not found.');
      let bytes;
      try {
        bytes = await readFile(file);
      } catch {
        throw new HttpError(404, 'Not found.');
      }
      res.writeHead(200, {
        'Content-Type':
          {
            '.html': 'text/html',
            '.js': 'text/javascript',
            '.css': 'text/css',
            '.svg': 'image/svg+xml',
          }[extname(file)] || 'application/octet-stream',
        'X-Content-Type-Options': 'nosniff',
      });
      res.end(req.method === 'HEAD' ? undefined : bytes);
    } catch (e) {
      if (!res.headersSent)
        send(res, e.status || 400, {
          error: e.status ? e.message : 'Request rejected.',
        });
      else res.destroy();
    }
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href)
  (await createControlPlane()).listen(
    Number(process.env.API_PORT || 3001),
    process.env.HOST || '127.0.0.1',
  );
