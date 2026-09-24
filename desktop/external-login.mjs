import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { authOrigin } from '../server/central-login.mjs';
import { body } from '../server/byoc/http.mjs';

// The verifier and session cookie never enter either renderer or callback page.
export async function externalLogin(value, { openApp = false } = {}) {
  const platform = authOrigin(value),
    state = randomBytes(32).toString('hex');
  let resolve,
    reject,
    used = false,
    timer,
    deviceCode;
  const result = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  result.catch(() => {});
  const post = async (path, data, headers = {}) => {
    const response = await fetch(platform + '/api/node-login/' + path, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(data),
    });
    if (!response.ok)
      throw Error('The platform could not authorize this app. Update the server and try again.');
    return response;
  };
  const finish = (error) => {
    clearTimeout(timer);
    server.close();
    server.closeIdleConnections();
    if (error) reject(error);
  };
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (req.headers.host !== new URL(local).host) {
      res.writeHead(403).end();
      return;
    }
    if (req.method === 'GET' && req.url === '/') {
      const nonce = randomBytes(16).toString('hex');
      res.setHeader(
        'Content-Security-Policy',
        `default-src 'none'; script-src 'nonce-${nonce}'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'`,
      );
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.end(
        `<!doctype html><html lang="en"><meta charset="utf-8"><title>Cavalry sign-in</title><h1>Cavalry</h1><p id="status" role="status">Connecting your application…</p>${openApp ? '<a id="open-app" href="cavalry-desktop://open" hidden>Open Cavalry</a>' : ''}<script nonce="${nonce}">const params=new URLSearchParams(location.hash.slice(1));history.replaceState(null,'','/');fetch('/callback',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({handoff:params.get('node_code'),state:params.get('state')})}).then(r=>{if(!r.ok)throw Error();document.getElementById('status').textContent='Connected. You can return to Cavalry and close this tab.';const link=document.getElementById('open-app');if(link){link.hidden=false;document.getElementById('status').textContent='Connected. Open Cavalry below and confirm in your browser to return to the application.';}}).catch(()=>{document.getElementById('status').textContent='Connection expired. Please try again from Cavalry.';});</script></html>`,
      );
      return;
    }
    if (req.method !== 'POST' || req.url !== '/callback' || req.headers.origin !== local || used) {
      res.writeHead(403).end();
      return;
    }
    try {
      const data = await body(req, 1024);
      if (
        data.state !== state ||
        typeof data.handoff !== 'string' ||
        !/^[a-f0-9]{64}$/.test(data.handoff)
      ) {
        res.writeHead(403).end();
        return;
      }
      await complete(data);
      res.writeHead(200).end();
    } catch (error) {
      res.writeHead(400).end();
      finish(error);
    }
  });
  async function complete(data) {
    if (
      used ||
      data.state !== state ||
      typeof data.handoff !== 'string' ||
      !/^[a-f0-9]{64}$/.test(data.handoff)
    )
      throw Error('Invalid or expired application callback.');
    try {
      used = true;
      const grant = await (await post('token', { deviceCode, handoff: data.handoff })).json();
      if (typeof grant.token !== 'string' || !/^[a-f0-9]{64}$/.test(grant.token))
        throw Error('Invalid platform authorization.');
      const response = await post('app-session', {}, { Authorization: 'Bearer ' + grant.token });
      const cookie = response.headers.get('set-cookie'),
        match = /^cavalry_session=([a-f0-9]{64});/.exec(cookie || ''),
        age = /Max-Age=(\d+)/i.exec(cookie || '');
      if (!match || !age || !cookie.includes('HttpOnly')) throw Error('Invalid platform session.');
      resolve({ value: match[1], expires: Date.now() / 1000 + Number(age[1]) });
      finish();
    } catch (error) {
      finish(error);
      throw error;
    }
  }
  await new Promise((yes, no) => {
    server.once('error', no);
    server.listen(0, '127.0.0.1', yes);
  });
  const local = 'http://127.0.0.1:' + server.address().port;
  timer = setTimeout(() => finish(Error('Connection expired. Please try again.')), 300000);
  timer.unref();
  try {
    const data = await (
      await post('start', { returnTo: local, desktop: true, callbackState: state })
    ).json();
    if (!/^[a-f0-9]{64}$/.test(data.deviceCode) || !/^[A-F0-9]{12}$/.test(data.userCode))
      throw Error('Invalid authorization response.');
    deviceCode = data.deviceCode;
    return {
      url:
        platform +
        '/?node_login=' +
        data.userCode +
        '&node_flow=desktop' +
        (openApp ? '&node_protocol=1' : ''),
      userCode: data.userCode,
      result,
      complete,
      cancel: () => finish(Error('Connection cancelled.')),
    };
  } catch (error) {
    finish(error);
    throw error;
  }
}
