// Design-only boundary: application API calls resolve from memory in this frame.
// Unknown routes and writes fail closed; nothing is forwarded to a real account or server.
export const email = 'demo@studio.example';
export const client = 'client@studio.example';
// Headless captures may start hidden; design fixtures always display their mocked activity.
Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
let state = 'default';
export function fixtureState(value: string) {
  state = value;
}
const runtime = {
  mode: 'managed',
  engine: 'podman',
  installed: true,
  running: false,
  configured: true,
  preparing: false,
  installation: null,
  error: '',
  profileRevision: 'demo',
  settings: {
    provider: 'nous',
    model: 'Demo model',
    channel: 'telegram',
    allowedUsers: '123456789',
    permission: 'edit',
    autoStart: true,
  },
  nous: { connected: true, busy: false, error: '', verification: null, models: ['Demo model'] },
  secrets: { telegramToken: true },
  telegramBackup: { saved: true, error: '' },
  channels: { telegram: { enabled: true, allowedUsers: '123456789' } },
};
export const deployment = {
  mode: 'cloud' as const,
  companion: true,
  cloud: true as const,
  projectStorage: 'cloud' as const,
};
const original = globalThis.fetch.bind(globalThis);
globalThis.fetch = async (input, options) => {
  const url = new URL(
    typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
    location.href,
  );
  if (!url.pathname.startsWith('/api/')) {
    if (url.origin !== location.origin)
      throw Error('External requests are disabled in this design preview.');
    return original(input, options);
  }
  const path = url.pathname,
    method = options?.method || (input instanceof Request ? input.method : 'GET');
  if (path === '/api/hermes/studio') return Response.json({ command: null });
  if (method !== 'GET' && method !== 'HEAD')
    return Response.json(
      { error: 'Preview only. This action does not change your account or files.' },
      { status: 409 },
    );
  if (path === '/api/deployment') return Response.json(deployment);
  if (path === '/api/auth/profile')
    return Response.json({
      email,
      name: 'Alex Martin',
      company: 'Demo Studio',
      provider: 'nous',
      model: 'Demo model',
    });
  if (path === '/api/auth/accounts')
    return Response.json({
      accounts: [
        { email, owner: true, status: 'active', sessions: 1 },
        { email: client, owner: false, status: 'active', sessions: 2 },
        { email: 'invited@studio.example', owner: false, status: 'pending', sessions: 0 },
      ],
    });
  if (path === '/api/templates') return Response.json([]);
  if (path === '/api/admin/templates')
    return Response.json({
      templates: [
        { account: client, name: 'Lower thirds', count: 6, versionDate: Date.UTC(2026, 8, 23) },
      ],
    });
  if (path === '/api/admin/backgrounds')
    return Response.json({
      backgrounds: [
        {
          id: 'demo-video',
          name: 'Background.mp4',
          size: 12400000,
          createdAt: Date.UTC(2026, 8, 23),
        },
      ],
    });
  if (/\/bots$/.test(path))
    return Response.json({
      bots: [
        {
          id: 'demo-bot',
          name: 'Hermes',
          owner: client,
          permission: 'edit',
          revoked: false,
          connected: true,
          lastSeen: Date.UTC(2026, 8, 23),
        },
      ],
    });
  if (path === '/api/admin/teams') return Response.json({ teams: [], requests: [], messages: [] });
  if (path === '/api/hermes/runtime') return Response.json(runtime);
  if (path === '/api/desktop-shell/sync')
    return Response.json({
      folder: 'C:\\Work\\Cavalry Export',
      status: 'synced',
      files: 12,
      current: '',
      transferred: 0,
      total: 0,
      error: '',
      update: {
        current: '0.1.0-beta.5',
        status: state === 'update' ? 'available' : 'current',
        version: state === 'update' ? '0.1.0-beta.6' : null,
        downloaded: 0,
        bytes: 0,
        error: '',
      },
    });
  if (path === '/api/exports') {
    if (state === 'error') return Response.json({ error: 'Server unavailable.' }, { status: 503 });
    return Response.json({
      deliveryUnavailable: false,
      jobs:
        state === 'empty'
          ? []
          : [
              {
                id: 'demo-render',
                kind: 'export',
                name: 'Interview',
                format: 'landscape',
                status: 'rendering',
                progress: 45,
                receivedAt: new Date().toISOString(),
                file: null,
                error: null,
                deliveries: [],
              },
              {
                id: 'demo-import',
                kind: 'import',
                name: 'Product launch',
                fileName: 'Interview.mp4',
                format: '',
                status: 'complete',
                progress: 100,
                receivedAt: new Date().toISOString(),
                file: 'C:\\Work\\Cavalry Export\\Projects\\Product launch\\Medias\\Interview.mp4',
                error: null,
                deliveries: [],
              },
            ],
    });
  }
  if (path === '/api/distributions') return Response.json({ packages: [] });
  if (/desktop|devices/.test(path))
    return Response.json({ devices: [], sessions: [], desktops: [] });
  return Response.json(
    { error: 'This route is not connected in the design preview.' },
    { status: 404 },
  );
};
