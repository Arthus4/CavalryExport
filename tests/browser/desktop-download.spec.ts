import { test, expect } from '@playwright/test';
test('desktop download stays optional and does not modify cloud projects', async ({ page }) => {
  const projectRequests: string[] = [];
  page.on('request', (r) => {
    if (new URL(r.url()).pathname.startsWith('/api/projects')) projectRequests.push(r.method());
  });
  await page.route('**/api/auth/session', (route) =>
    route.fulfill({
      json: { email: 'client@example.test', owner: false, configured: true },
    }),
  );
  await page.route('**/api/auth/profile', (route) =>
    route.fulfill({
      json: {
        email: 'browser-tests@example.test',
        name: '',
        company: '',
        provider: '',
        model: '',
      },
    }),
  );
  await page.route('**/api/deployment', (r) => r.fulfill({ json: { mode: 'cloud', cloud: true } }));
  await page.goto('/?app=1');
  await expect(page.getByRole('heading', { name: 'Start creating', exact: true })).toBeVisible();
  await page.getByLabel('Settings', { exact: true }).click();
  await expect(page.getByRole('menuitem', { name: 'Self-hosted' })).toHaveCount(0);
  await page.getByRole('menuitem', { name: 'My account' }).click();
  await page
    .getByRole('navigation', { name: 'Account sections' })
    .getByRole('button', { name: 'Desktop app', exact: true })
    .click();
  await expect(page.getByRole('heading', { name: 'Desktop app', exact: true })).toBeVisible();
  await expect(
    page.getByRole('heading', {
      name: 'CavalryExport Desktop',
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add a server', exact: true })).toHaveCount(0);
  await expect(
    page.getByText('Advanced · Cloud servers and managed updates', {
      exact: true,
    }),
  ).toHaveCount(0);
  await expect(page.getByText('Platform setup', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Clients & releases' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Back to workspace' }).click();
  await expect(page.getByRole('heading', { name: 'Start creating', exact: true })).toBeVisible();
  expect(projectRequests.length).toBeGreaterThan(0);
  expect(projectRequests.every((method) => method === 'GET')).toBe(true);
});
