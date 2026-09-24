import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createPublicKey, sign, randomUUID } from 'node:crypto';
import { proofText } from '../server/byoc/enrollment.mjs';
import { requestJSON, requestBytes } from '../server/byoc/network.mjs';
import { verifyManifest, verifyPackage } from '../server/byoc/releases.mjs';
import { httpsOrigin } from '../server/byoc/http.mjs';
const config = JSON.parse(await readFile(process.env.NODE_CONFIG, 'utf8')),
  key = await readFile(process.env.NODE_PRIVATE_KEY, 'utf8'),
  trusted = await readFile(process.env.UPDATE_PUBLIC_KEY_FILE, 'utf8');
const origin = httpsOrigin(config.controlPlane),
  dir = process.env.NODE_UPDATES_DIR || '/updates';
await mkdir(dir, { recursive: true });
async function call(path, payload) {
  const timestamp = String(Date.now()),
    nonce = randomUUID(),
    data = payload ? JSON.stringify(payload) : '',
    method = payload ? 'POST' : 'GET';
  const headers = {
    'Content-Type': 'application/json',
    'x-node-id': config.nodeId,
    'x-node-time': timestamp,
    'x-node-nonce': nonce,
    'x-node-signature': sign(
      null,
      Buffer.from(proofText(method, path, timestamp, nonce, data)),
      key,
    ).toString('base64'),
  };
  return requestBytes(origin + path, {
    method,
    headers,
    data: data || undefined,
    allowedOrigin: origin,
  });
}
async function poll() {
  let registered = false;
  try {
    await readFile(join(dir, 'registered'));
    registered = true;
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
  if (!registered) {
    try {
      await call('/api/node/release');
      registered = true;
    } catch {
      /* First enrollment, or an unavailable control plane: retry safely. */
    }
  }
  if (!registered) {
    await requestJSON(origin + '/api/nodes/enroll', {
      method: 'POST',
      allowedOrigin: origin,
      headers: { 'Content-Type': 'application/json' },
      data: JSON.stringify({
        nodeId: config.nodeId,
        token: config.token,
        publicKey: createPublicKey(key).export({ type: 'spki', format: 'pem' }),
        origin: config.origin,
      }),
    });
    await writeFile(join(dir, 'registered'), '1', { mode: 0o600 });
  }
  await writeFile(join(dir, 'registered'), '1', { mode: 0o600 });
  let status = 'degraded';
  try {
    const r = await fetch('http://node:3001/api/health', {
      signal: AbortSignal.timeout(5000),
    });
    if (r.ok) status = 'ready';
  } catch {}
  await call('/api/node/heartbeat', {
    version: process.env.NODE_RELEASE_VERSION || config.version,
    status,
  });
  const { release } = JSON.parse(await call('/api/node/release'));
  if (release) {
    let minimum = 0;
    try {
      minimum = JSON.parse(await readFile(join(dir, 'highest.json'), 'utf8')).sequence;
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
    }
    // Reverify signatures and expiry even if this is the already-staged release.
    const m = verifyManifest(release, trusted, {
      minimum: Math.max(0, minimum - 1),
    });
    if (m.sequence > minimum) {
      for (const t of m.templates) {
        const bytes = await call('/api/node/packages/' + t.sha256);
        verifyPackage(bytes, t);
        await writeFile(join(dir, t.sha256 + '.json'), bytes, { mode: 0o600 });
      }
      await writeFile(join(dir, 'available.pending'), JSON.stringify(release), {
        mode: 0o600,
      });
      await rename(join(dir, 'available.pending'), join(dir, 'available.json'));
      await writeFile(join(dir, 'highest.pending'), JSON.stringify({ sequence: m.sequence }), {
        mode: 0o600,
      });
      await rename(join(dir, 'highest.pending'), join(dir, 'highest.json'));
    }
  }
  await writeFile(join(dir, 'heartbeat'), String(Date.now()), { mode: 0o600 });
}
await poll().catch(() =>
  console.error('Node enrollment/update check failed; local studio remains available.'),
);
let polling = false;
setInterval(() => {
  if (polling) return;
  polling = true;
  void poll()
    .catch(() => console.error('Update check failed; keeping existing version.'))
    .finally(() => {
      polling = false;
    });
}, 300000);
