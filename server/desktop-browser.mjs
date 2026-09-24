import { body, send } from './byoc/http.mjs';
import { localRoute } from '../desktop/bridge.mjs';

// Only the configured platform can pair; every private request also needs a
// local capability bound to the authenticated browser AND desktop identities.
export async function desktopBrowser(req, res, { platform, url, auth }) {
  const path = new URL(req.url, url).pathname;
  if (req.headers.origin !== platform || !platform) return false;
  res.setHeader('Access-Control-Allow-Origin', platform);
  res.setHeader('Vary', 'Origin');
  res.setHeader(
    'Access-Control-Expose-Headers',
    'Content-Length, Content-Range, Accept-Ranges, Content-Disposition, Content-Type',
  );
  if (
    !localRoute(path) &&
    !['/api/desktop/presence', '/api/desktop/connect', '/api/desktop/status'].includes(path)
  ) {
    send(res, 403, { error: 'Route not available to the browser.' });
    return true;
  }
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, POST, PUT, DELETE, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Authorization, Content-Type, Range, If-Range, X-File-Name, X-Media-Type',
    );
    res.setHeader('Access-Control-Allow-Private-Network', 'true');
    res.writeHead(204).end();
    return true;
  }
  try {
    await auth.refresh();
    if (path === '/api/desktop/presence' && req.method === 'GET') {
      send(res, 200, { companion: true, protocol: 1 });
      return true;
    }
    if (path === '/api/desktop/connect' && req.method === 'POST') {
      const data = await body(req, 1024);
      send(res, 200, await auth.authorizeBrowser(data.token));
      return true;
    }
    const token = /^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization || '')?.[1];
    if (!token)
      throw Object.assign(Error('Connect this browser to Cavalry Desktop.'), {
        status: 401,
      });
    // Never forward the browser's cookies or central bearer to local handlers.
    req.headers.cookie = 'cavalry_node_session=' + token;
    delete req.headers.authorization;
    if (!auth.user(req))
      throw Object.assign(Error('Desktop connection expired. Connect again.'), {
        status: 401,
      });
    if (path === '/api/desktop/status' && req.method === 'GET') {
      send(res, 200, { online: true });
      return true;
    }
    if (path === '/api/deployment' && req.method === 'GET') {
      send(res, 200, {
        mode: 'node',
        desktop: true,
        companion: true,
        browserCompanion: true,
        projectStorage: 'central',
        localOrigin: url,
      });
      return true;
    }
    req.headers.origin = url;
    return false;
  } catch (e) {
    send(res, e.status || 503, {
      error: e.status ? e.message : 'Local connection unavailable.',
    });
    return true;
  }
}
