import { createPublicKey, verify } from 'node:crypto';
import { hash, id, HttpError } from './http.mjs';
export const proofText = (method, path, timestamp, nonce, payload = '') =>
  [method, path, timestamp, nonce, hash(payload)].join('\n');
export function nodeAuthenticator(store, auth, { now = Date.now } = {}) {
  const nonces = new Map();
  return (req, path, payload = '') => {
    const nodeId = req.headers['x-node-id'],
      timestamp = req.headers['x-node-time'],
      nonce = req.headers['x-node-nonce'],
      signature = req.headers['x-node-signature'];
    if (
      !id(nodeId) ||
      !/^\d{13}$/.test(timestamp || '') ||
      Math.abs(now() - Number(timestamp)) > 300000 ||
      !id(nonce) ||
      typeof signature !== 'string' ||
      signature.length > 200
    )
      throw new HttpError(401, 'Invalid node proof.');
    const node = store.read().nodes.find((n) => n.id === nodeId && !n.revoked && n.publicKey);
    if (
      !node ||
      !auth.isActive(node.owner) ||
      !verify(
        null,
        Buffer.from(proofText(req.method, path, timestamp, nonce, payload)),
        createPublicKey(node.publicKey),
        Buffer.from(signature, 'base64'),
      )
    )
      throw new HttpError(401, 'Unknown node.');
    for (const [key, expiry] of nonces) if (expiry < now()) nonces.delete(key);
    const key = nodeId + nonce;
    if (nonces.has(key) || nonces.size > 10000) throw new HttpError(401, 'Replayed node proof.');
    nonces.set(key, now() + 300000);
    return node;
  };
}
