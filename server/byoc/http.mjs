import { createHash } from 'node:crypto';
export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
export const hash = (value) => createHash('sha256').update(value).digest('hex');
export const id = (value) =>
  typeof value === 'string' &&
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(value);
export function object(value, keys) {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).some((k) => !keys.includes(k))
  )
    throw new HttpError(400, 'Invalid properties.');
  return value;
}
export function text(value, max = 200) {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    value.length > max ||
    [...value].some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)
  )
    throw new HttpError(400, 'Invalid text.');
  return value.trim();
}
export function origin(req) {
  let allowed = false;
  try {
    const u = new URL(req.headers.origin);
    allowed = ['http:', 'https:'].includes(u.protocol) && u.host === req.headers.host;
  } catch {}
  if (!allowed) throw new HttpError(403, 'Same-origin request required.');
}
export async function body(req, limit = 1_000_000) {
  if (!(req.headers['content-type'] || '').startsWith('application/json'))
    throw new HttpError(415, 'JSON required.');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new HttpError(413, 'Request too large.');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks));
  } catch {
    throw new HttpError(400, 'Invalid JSON.');
  }
}
export function securityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Content-Security-Policy', "frame-ancestors 'none'");
}
export function send(res, status, value) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  });
  res.end(JSON.stringify(value));
}
export function httpsOrigin(value) {
  const u = new URL(value);
  if (
    u.protocol !== 'https:' ||
    u.username ||
    u.password ||
    u.hash ||
    u.search ||
    u.pathname !== '/' ||
    (u.port && u.port !== '443') ||
    !/^([a-z0-9-]+\.)+[a-z]{2,}$/i.test(u.hostname) ||
    /\.(localhost|local|internal|test|invalid)$/i.test(u.hostname)
  )
    throw new HttpError(400, 'A public HTTPS domain is required.');
  return u.origin;
}
