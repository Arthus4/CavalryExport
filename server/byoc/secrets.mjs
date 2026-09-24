import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
export function encryptSecrets(values, key) {
  if (key.length !== 32) throw Error('A 256-bit key is required.');
  const iv = randomBytes(12),
    cipher = createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(values), 'utf8'), cipher.final()]);
  return {
    version: 1,
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    data: data.toString('base64'),
  };
}
export function decryptSecrets(envelope, key) {
  if (envelope.version !== 1) throw Error('Unknown vault version.');
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(envelope.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(envelope.tag, 'base64'));
  return JSON.parse(
    Buffer.concat([decipher.update(Buffer.from(envelope.data, 'base64')), decipher.final()]),
  );
}
