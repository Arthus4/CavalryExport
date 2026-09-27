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
  await expect(page.getByRole('heading', { name: 'Connect CavalryExport Desktop' })).toBeVisible();
  await expect(page.getByText('1234 56AB CDEF', { exact: true })).toBeVisible();
  expect(approvals).toBe(0);
  await page.getByRole('button', { name: 'Connect CavalryExport Desktop', exact: true }).click();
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
  await page.getByRole('button', { name: 'Connect CavalryExport Desktop', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Open Cavalry', exact: true })).toHaveAttribute(
    'href',
    /^cavalry-desktop:\/\/connect\?/,
  );
  await expect.poll(() => polls).toBeGreaterThan(0);
  await expect(page).toHaveURL(/node_login=123456ABCDEF/);
  connected = true;
  await expect(page).toHaveURL(new URL('/', page.url()).href);
});
