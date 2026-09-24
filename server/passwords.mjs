import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
const derive = promisify(scrypt);
export async function hashPassword(password) {
  if (typeof password !== 'string' || password.length < 12 || password.length > 128)
    throw Error('Choisissez un mot de passe de 12 à 128 caractères.');
  const salt = randomBytes(16).toString('hex'),
    key = await derive(password, salt, 64);
  return { salt, hash: key.toString('hex') };
}
export async function checkPassword(password, record) {
  if (typeof password !== 'string' || password.length > 128) return false;
  const valid = record && /^[a-f0-9]{32}$/.test(record.salt) && /^[a-f0-9]{128}$/.test(record.hash);
  const key = await derive(password, valid ? record.salt : '00000000000000000000000000000000', 64);
  return !!valid && timingSafeEqual(key, Buffer.from(record.hash, 'hex'));
}
