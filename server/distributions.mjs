import { readFile, stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { join } from 'node:path';
// Only the Desktop app is publicly distributed for now.
const names = { 'windows-app': 'Cavalry-Setup.exe' };
export function distributions({ dir, auth }) {
  return async (req, res, path) => {
    if (path !== '/api/distributions' && !path.startsWith('/api/distributions/')) return false;
    const send = (status, data) => {
      res.writeHead(status, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      res.end(JSON.stringify(data));
      return true;
    };
    if (!auth.user(req)) return send(401, { error: 'Sign in required.' });
    if (req.method !== 'GET' && req.method !== 'HEAD')
      return send(405, { error: 'Method not allowed.' });
    let manifest;
    try {
      manifest = JSON.parse(await readFile(join(dir, 'distributions.json'), 'utf8'));
    } catch (e) {
      if (e.code === 'ENOENT')
        return path === '/api/distributions'
          ? send(200, { packages: [] })
          : send(404, { error: 'Package unavailable.' });
      throw e;
    }
    const packages = [];
    for (const [platform, name] of Object.entries(names)) {
      const item = manifest.packages?.find(
        (p) =>
          p.platform === platform &&
          ([name, 'Cavalry-Portable.exe'].includes(p.file) ||
            (platform === 'windows-app' &&
              /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-beta\.(0|[1-9]\d*))?$/.test(
                p.version,
              ) &&
              [
                'Cavalry-Companion-Setup-' + p.version + '.exe',
                'Cavalry-Setup-' + p.version + '.exe',
                'Cavalry-Portable-' + p.version + '.exe',
              ].includes(p.file))),
      );
      if (!item || !/^[a-f0-9]{64}$/.test(item.sha256) || typeof item.version !== 'string')
        continue;
      try {
        const info = await stat(join(dir, item.file));
        if (!info.isFile() || info.size !== item.bytes) continue;
        packages.push({ ...item, url: '/api/distributions/' + platform });
      } catch (e) {
        if (e.code !== 'ENOENT') throw e;
      }
    }
    if (path === '/api/distributions') return send(200, { packages });
    const selected = packages.find((p) => path === '/api/distributions/' + p.platform);
    if (!selected) return send(404, { error: 'Package unavailable.' });
    res.writeHead(200, {
      'Content-Type': selected.file.endsWith('.exe')
        ? 'application/octet-stream'
        : 'application/zip',
      'Content-Disposition': 'attachment; filename="' + selected.file + '"',
      'Content-Length': selected.bytes,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    if (req.method === 'HEAD') {
      res.end();
      return true;
    }
    const stream = createReadStream(join(dir, selected.file));
    stream.on('error', () => res.destroy());
    res.on('close', () => stream.destroy());
    stream.pipe(res);
    return true;
  };
}
