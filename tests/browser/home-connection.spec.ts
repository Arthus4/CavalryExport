import { test, expect } from '@playwright/test';

test('home keeps connection controls compact and refreshes available companions', async ({
  page,
}) => {
  let discovered = false;
  await page.route('http://127.0.0.1:47831/**', (route) => route.abort());
  await page.route('**/api/auth/session', (route) =>
    route.fulfill({
      json: { email: 'client@example.test', owner: false, configured: true },
    }),
  );
  await page.route('**/api/deployment', (route) =>
    route.fulfill({ json: { mode: 'standalone', projectStorage: 'central' } }),
  );
  await page.route('**/api/templates', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/account/projects', (route) => route.fulfill({ json: { projects: [] } }));
  await page.route('**/api/desktop-links', (route) =>
    route.fulfill({
      json: {
        devices: discovered ? [{ id: 'fixture', name: 'Home computer' }] : [],
        iceServers: [],
      },
    }),
  );
  await page.goto('/?app=1');
  const card = page.getByRole('region', { name: 'Companion connection' });
  await expect(card.getByText('Companion · Disconnected', { exact: true })).toBeVisible();
  await expect(page.locator('.home-start > .home-connection-summary')).toHaveCount(1);
  await expect(
    card.getByRole('button', { name: 'Use this computer', exact: true }),
  ).not.toBeVisible();
  discovered = true;
  await card.getByRole('button', { name: 'Refresh companion status' }).click();
  await expect(card.getByRole('button', { name: 'Refresh companion status' })).toBeEnabled();
  await expect(card.getByRole('button')).toHaveCount(1);
  await expect(card.getByText('Manage connection', { exact: true })).toHaveCount(0);
});

test('home connects automatically and keeps only refresh when the companion is connected', async ({
  page,
}) => {
  let connections = 0,
    probes = 0;
  await page.addInitScript(() => {
    // Exercise connection orchestration without an installed app or a real service worker.
    const controller = {
      postMessage: (_message: unknown, ports: MessagePort[]) => ports[0].postMessage({ ok: true }),
    };
    Object.defineProperty(navigator, 'serviceWorker', {
      value: {
        controller,
        register: async () => ({}),
        ready: Promise.resolve({}),
        addEventListener: () => {},
      },
    });
  });
  await page.route('**/api/auth/session', (r) =>
    r.fulfill({
      json: { email: 'client@example.test', owner: false, configured: true },
    }),
  );
  await page.route('**/api/deployment', async (r) => {
    const active = await page.evaluate(
      () => sessionStorage.getItem('cavalry-local-workspace') === 'true',
    );
    await r.fulfill({
      json: active
        ? {
            mode: 'node',
            projectStorage: 'central',
            companion: true,
            browserCompanion: true,
          }
        : { mode: 'standalone', projectStorage: 'central' },
    });
  });
  await page.route('**/api/templates', (r) => r.fulfill({ json: [] }));
  await page.route('**/api/account/projects', (r) => r.fulfill({ json: { projects: [] } }));
  await page.route('**/api/projects', (r) => r.fulfill({ json: { projects: [] } }));
  await page.route('**/api/desktop-links', (r) =>
    r.fulfill({ json: { devices: [], iceServers: [] } }),
  );
  await page.route('**/api/node-login/browser-token', (r) =>
    r.fulfill({ json: { token: 'a'.repeat(64) } }),
  );
  await page.route('http://127.0.0.1:47831/api/desktop/presence', (r) => {
    probes++;
    return r.fulfill({
      headers: { 'Access-Control-Allow-Origin': '*' },
      json: { protocol: 1 },
    });
  });
  await page.route('http://127.0.0.1:47831/api/desktop/connect', (r) => {
    expect(r.request().postDataJSON()).toEqual({ token: 'a'.repeat(64) });
    connections++;
    return r.fulfill({
      headers: { 'Access-Control-Allow-Origin': '*' },
      json: { token: 'b'.repeat(64) },
    });
  });
  await page.route('http://127.0.0.1:47831/api/desktop/status', (r) =>
    r.fulfill({
      headers: { 'Access-Control-Allow-Origin': '*' },
      json: { ok: true },
    }),
  );
  await page.goto('/?app=1');
  const card = page.getByRole('region', { name: 'Companion connection' });
  await expect(card.getByText('Companion · Connected', { exact: true })).toBeVisible();
  expect(connections).toBe(1);
  await expect(card.getByRole('button')).toHaveCount(1);
  await expect(card.getByText('Manage connection', { exact: true })).toHaveCount(0);
  const previousProbes = probes;
  await card.getByRole('button', { name: 'Refresh companion status' }).click();
  await expect(card.getByRole('button', { name: 'Refresh companion status' })).toBeEnabled();
  expect(probes).toBe(previousProbes);
  expect(connections).toBe(1);
});
