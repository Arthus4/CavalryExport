import https from 'node:https';
import { resolve4 } from 'node:dns/promises';
import { HttpError, httpsOrigin } from './http.mjs';
export function publicIPv4(ip) {
  if (!/^\d+\.\d+\.\d+\.\d+$/.test(ip)) return false;
  const p = ip.split('.').map(Number);
  if (p.some((n) => n > 255)) return false;
  const [a, b, c] = p;
  return !(
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 168 || b === 0 || b === 2)) ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113)
  );
}
export async function requestBytes(
  url,
  { method = 'GET', headers = {}, data, max = 70_000_000, allowedOrigin, resolve = resolve4 } = {},
) {
  const u = new URL(url);
  httpsOrigin(u.origin);
  if (u.username || u.password || u.hash || (allowedOrigin && u.origin !== allowedOrigin))
    throw new HttpError(400, 'Outbound origin not allowed.');
  const addresses = await resolve(u.hostname);
  if (!addresses.length || addresses.some((ip) => !publicIPv4(ip)))
    throw new HttpError(400, 'Private or reserved destination forbidden.');
  return new Promise((done, reject) => {
    const req = https.request(
      u,
      {
        method,
        headers,
        lookup: (_host, opts, cb) =>
          opts.all ? cb(null, [{ address: addresses[0], family: 4 }]) : cb(null, addresses[0], 4),
      },
      (res) => {
        if (res.statusCode < 200 || res.statusCode >= 300) {
          res.resume();
          reject(new HttpError(502, 'Remote request failed (' + res.statusCode + ').'));
          return;
        }
        let size = 0;
        const chunks = [];
        res.on('data', (c) => {
          size += c.length;
          if (size > max) {
            res.destroy();
            reject(new HttpError(502, 'Remote response too large.'));
          } else chunks.push(c);
        });
        res.on('end', () => done(Buffer.concat(chunks)));
        res.on('error', reject);
      },
    );
    req.setTimeout(30_000, () => req.destroy(new Error('Outbound timeout.')));
    req.on('error', reject);
    req.end(data);
  });
}
export async function requestJSON(url, options = {}) {
  return JSON.parse(await requestBytes(url, { max: 1_000_000, ...options }));
}
