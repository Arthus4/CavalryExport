import { createPublicKey, sign, verify, createHash } from 'node:crypto';
import { HttpError, object, text } from './http.mjs';
export const checksum = (b) => createHash('sha256').update(b).digest('hex');
export function signManifest(manifest, key) {
  const payload = Buffer.from(JSON.stringify(manifest));
  return {
    payload: payload.toString('base64'),
    signature: sign(null, payload, key).toString('base64'),
  };
}
const image = (value) =>
  typeof value === 'string' && /^[a-z0-9][a-z0-9./:_-]+@sha256:[a-f0-9]{64}$/.test(value);
export function verifyManifest(envelope, key, { now = Date.now(), minimum = 0 } = {}) {
  object(envelope, ['payload', 'signature']);
  if (
    typeof envelope.payload !== 'string' ||
    envelope.payload.length > 2_000_000 ||
    typeof envelope.signature !== 'string'
  )
    throw new HttpError(400, 'Invalid signed manifest.');
  const publicKey = createPublicKey(key);
  if (publicKey.asymmetricKeyType !== 'ed25519') throw new HttpError(400, 'Ed25519 key required.');
  const bytes = Buffer.from(envelope.payload, 'base64');
  if (!verify(null, bytes, publicKey, Buffer.from(envelope.signature, 'base64')))
    throw new HttpError(400, 'Invalid release signature.');
  const m = JSON.parse(bytes);
  object(m, ['schema', 'sequence', 'version', 'issuedAt', 'expiresAt', 'components', 'templates']);
  if (
    m.schema !== 1 ||
    !Number.isSafeInteger(m.sequence) ||
    m.sequence <= minimum ||
    !/^\d+\.\d+\.\d+(?:-[a-z0-9.-]+)?$/.test(m.version) ||
    !Number.isFinite(m.issuedAt) ||
    m.issuedAt > now + 300000 ||
    !Number.isFinite(m.expiresAt) ||
    m.expiresAt <= now ||
    m.expiresAt - m.issuedAt > 90 * 86400000
  )
    throw new HttpError(400, 'Expired, future or downgraded release.');
  object(m.components, ['node', 'postgres', 'proxy', 'engine', 'mcp']);
  for (const k of ['node', 'postgres', 'proxy']) {
    object(m.components[k], ['image', 'version']);
    if (!image(m.components[k].image))
      throw new HttpError(400, 'Images must be pinned by SHA-256 digest.');
    text(m.components[k].version, 80);
  }
  for (const k of ['engine', 'mcp']) text(m.components[k], 80);
  if (!Array.isArray(m.templates) || m.templates.length > 100)
    throw new HttpError(400, 'Too many templates.');
  const ids = new Set();
  for (const t of m.templates) {
    object(t, ['id', 'version', 'sha256', 'bytes']);
    if (
      !/^[a-z0-9][a-z0-9-]{0,79}$/.test(t.id) ||
      !/^\d+\.\d+\.\d+$/.test(t.version) ||
      ids.has(t.id) ||
      !/^[a-f0-9]{64}$/.test(t.sha256) ||
      !Number.isSafeInteger(t.bytes) ||
      t.bytes < 1 ||
      t.bytes > 70_000_000
    )
      throw new HttpError(400, 'Invalid template package.');
    ids.add(t.id);
  }
  return m;
}
export function verifyPackage(bytes, entry) {
  if (bytes.length !== entry.bytes || checksum(bytes) !== entry.sha256)
    throw new HttpError(400, 'Package checksum mismatch.');
  return JSON.parse(bytes);
}
