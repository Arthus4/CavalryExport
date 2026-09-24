export function localRoute(path) {
  return (
    path === '/api/deployment' ||
    /^\/api\/(projects|exports|sequences)(\/|$)/.test(path) ||
    ['/api/montage-exports', '/api/account/bots', '/api/hermes/studio', '/api/hermes/mcp'].includes(
      path,
    )
  );
}
export async function authorizeCompanion(url, platform, centralFetch) {
  const post = (path, value, cookie = '') =>
    fetch(url + path, {
      method: 'POST',
      headers: { Origin: url, Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify(value),
      redirect: 'error',
    });
  const started = await post('/api/auth/central/start', { redirect: true });
  const start = await started.json();
  if (!started.ok) throw Error(start.error);
  const pending = started.headers.get('set-cookie')?.split(';')[0];
  const approved = await centralFetch(platform + '/api/node-login/complete', {
    method: 'POST',
    headers: { Origin: platform, 'Content-Type': 'application/json' },
    body: JSON.stringify({ userCode: start.userCode }),
  });
  const approval = await approved.json();
  if (!approved.ok) throw Error(approval.error);
  const callback = new URL(approval.returnTo);
  if (callback.origin !== url) throw Error('Invalid local authorization callback.');
  const accepted = await post(
    '/api/auth/central/poll',
    { handoff: new URLSearchParams(callback.hash.slice(1)).get('node_code') },
    pending,
  );
  if (!accepted.ok) throw Error((await accepted.json()).error);
  const cookie = accepted.headers.get('set-cookie')?.split(';')[0];
  if (!cookie) throw Error('Local session missing.');
  return cookie;
}
export async function forwardLocal(request, url, cookie) {
  const original = new URL(request.url),
    headers = new Headers({ Origin: url, Cookie: cookie });
  for (const name of ['content-type', 'range', 'if-range', 'x-file-name', 'x-media-type'])
    if (request.headers.has(name)) headers.set(name, request.headers.get(name));
  const response = await fetch(url + original.pathname + original.search, {
    method: request.method,
    headers,
    body: ['GET', 'HEAD'].includes(request.method) ? undefined : request.body,
    duplex: 'half',
    redirect: 'error',
    signal: request.signal,
  });
  const outgoing = new Headers(response.headers);
  outgoing.delete('set-cookie');
  outgoing.set('Cache-Control', 'no-store');
  return new Response(response.body, { status: response.status, headers: outgoing });
}

export async function templateResources(fetchCentral, owner) {
  const response = await fetchCentral('/api/account/template-assets');
  if (!response.ok) throw Error('Could not load template resources.');
  const data = await response.json();
  if (data.account !== owner || !Array.isArray(data.assets))
    throw Error('Template resource account mismatch.');
  return {
    assets: data.assets,
    download: (id) => fetchCentral('/api/account/template-assets?id=' + encodeURIComponent(id)),
  };
}
