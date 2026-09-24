import { resolve, join } from 'node:path';
import { totpAuth } from '../server/totp-auth.mjs';
try {
  process.loadEnvFile();
} catch (e) {
  if (e.code !== 'ENOENT') throw e;
}
const email = (process.env.AUTH_OWNER_EMAIL || '').trim().toLowerCase();
if (!email) throw Error('Renseignez AUTH_OWNER_EMAIL dans .env avant de continuer.');
const origin = new URL(process.env.APP_URL || 'http://127.0.0.1:5173');
if (!['http:', 'https:'].includes(origin.protocol) || origin.username || origin.password)
  throw Error('APP_URL invalide.');
if (origin.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname))
  throw Error('HTTPS requis hors de la machine locale.');
const auth = await totpAuth({
  dir: join(resolve(process.env.DATA_DIR || 'data'), 'auth'),
  ownerEmail: email,
});
const token = await auth.invite(email, process.argv.includes('--reset'));
console.log(
  'Lien privé valable 24 heures. Redémarrez l’app, puis ouvrez ce lien :\n' +
    origin.origin +
    '/#activate=' +
    token,
);
