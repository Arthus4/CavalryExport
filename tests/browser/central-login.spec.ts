import { test, expect } from '@playwright/test';
test('Desktop approval stays explicit and refuses an invalid application return address', async ({
  page,
}) => {
  let approvals = 0,
    denials = 0;
  await page.route('**/api/auth/session', (r) =>
    r.fulfill({
      json: { email: 'client@example.test', owner: false, configured: true },
    }),
  );
  await page.route('**/api/node-login/approve', (r) => {
    approvals++;
    return r.fulfill({
      json: { returnTo: 'https://untrusted.example/connect' },
    });
  });
  await page.route('**/api/node-login/deny', (r) => {
    denials++;
    return r.fulfill({ json: { ok: true } });
  });
  await page.goto('/?node_login=123456ABCDEF&node_flow=desktop&node_protocol=1');
  await expect(page.getByRole('heading', { name: 'Connect your companion' })).toBeVisible();
  await expect(page.getByText('1234 56AB CDEF', { exact: true })).toBeVisible();
  expect(approvals).toBe(0);
  await page.getByRole('button', { name: 'Connect Cavalry Export', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('Invalid app return address.');
  expect(approvals).toBe(1);
  await expect(page.getByRole('link', { name: 'Open Cavalry', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Deny request' }).click();
  await expect(page.getByRole('heading', { name: 'Connection declined' })).toBeVisible();
  expect(denials).toBe(1);
  expect(approvals).toBe(1);
});
test('Desktop approval returns the browser home only after the companion connects', async ({
  page,
}) => {
  let connected = false,
    polls = 0;
  await page.route('**/api/auth/session', (r) =>
    r.fulfill({
      json: { email: 'client@example.test', owner: false, configured: true },
    }),
  );
  await page.route('**/api/node-login/approve', (r) =>
    r.fulfill({
      json: {
        returnTo:
          'http://127.0.0.1:12345/#node_code=' + 'a'.repeat(64) + '&state=' + 'b'.repeat(64),
      },
    }),
  );
  await page.route('**/api/node-login/status', (r) => {
    polls++;
    return r.fulfill({ json: { connected } });
  });
  await page.goto('/?node_login=123456ABCDEF&node_flow=desktop&node_protocol=1');
  await page.getByRole('button', { name: 'Connect Cavalry Export', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Open Cavalry', exact: true })).toHaveAttribute(
    'href',
    /^cavalry-desktop:\/\/connect\?/,
  );
  await expect.poll(() => polls).toBeGreaterThan(0);
  await expect(page).toHaveURL(/node_login=123456ABCDEF/);
  connected = true;
  await expect(page).toHaveURL(new URL('/', page.url()).href);
});

test('Node directs login to the platform without collecting a local password', async ({ page }) => {
  await page.route('**/api/auth/session', (r) =>
    r.fulfill({
      json: {
        email: null,
        owner: false,
        configured: true,
        central: true,
        platform: 'https://studio.example.test',
      },
    }),
  );
  await page.route('**/api/auth/central/start', (r) =>
    r.fulfill({
      json: {
        userCode: '123456ABCDEF',
        redirect: true,
        url: 'https://studio.example.test/?node_login=123456ABCDEF&node_flow=redirect',
      },
    }),
  );
  await page.route('https://studio.example.test/**', (r) =>
    r.fulfill({ contentType: 'text/html', body: '<h1>Central sign in</h1>' }),
  );
  await page.route('**/api/auth/central/poll', (r) =>
    r.fulfill({ status: 202, json: { pending: true } }),
  );
  await page.goto('/');
  await expect(page).toHaveURL(
    'https://studio.example.test/?node_login=123456ABCDEF&node_flow=redirect',
  );
  await expect(page.getByRole('heading', { name: 'Central sign in' })).toBeVisible();
  await expect(page.locator('input[type=password]')).toHaveCount(0);
  await expect(page.getByText('123456ABCDEF', { exact: true })).toHaveCount(0);
});
test('central login returns automatically to the local Studio in the same tab', async ({
  page,
  context,
}) => {
  await context.addCookies([
    {
      name: 'central-test',
      value: 'signed-in',
      url: 'http://127.0.0.1:3002',
      sameSite: 'Strict',
    },
  ]);
  let signedIn = false;
  await page.route('http://127.0.0.1:3002/api/auth/session', (r) =>
    r.fulfill({
      json: {
        email: signedIn ? 'browser-tests@example.test' : null,
        owner: signedIn,
        configured: true,
      },
    }),
  );
  await page.route('http://127.0.0.1:3002/api/auth/verify', (r) => {
    signedIn = true;
    return r.fulfill({
      json: { email: 'browser-tests@example.test', owner: true },
    });
  });
  await page.goto('http://127.0.0.1:3005/');
  await expect(page).toHaveURL(/127\.0\.0\.1:3002\/\?node_login=.*node_flow=redirect/);
  await page.getByLabel('Email address').fill('browser-tests@example.test');
  await page.getByLabel('Password', { exact: true }).fill('test-password-only');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.getByLabel('Security code').fill('123456');
  await expect(page).toHaveURL('http://127.0.0.1:3005/');
  await expect(page.getByText('Self-hosted workspace', { exact: true })).toBeVisible();
  expect(context.pages()).toHaveLength(1);
  expect(
    (await (await page.request.get('http://127.0.0.1:3005/api/auth/session')).json()).email,
  ).toBe('browser-tests@example.test');
});
test('Node stays locked while the central platform is not configured', async ({ page }) => {
  await page.route('**/api/auth/session', (r) =>
    r.fulfill({
      json: {
        email: null,
        owner: false,
        configured: false,
        central: true,
        platform: null,
      },
    }),
  );
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Waiting for your platform' })).toBeVisible();
  await expect(page.locator('input')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Connect with my Cavalry account' })).toHaveCount(
    0,
  );
});
