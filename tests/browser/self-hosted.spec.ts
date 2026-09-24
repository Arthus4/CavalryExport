import { test, expect } from '@playwright/test';
test('self-hosted stays optional and does not upload local projects', async ({ page }) => {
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
  await page.route('**/api/deployment', (r) =>
    r.fulfill({ json: { mode: 'standalone', projectStorage: 'local' } }),
  );
  await page.goto('/');
  await expect(page.getByText('Browser workspace', { exact: true })).toBeVisible();
  await page.getByLabel('Settings', { exact: true }).click();
  await expect(page.getByRole('menuitem', { name: 'Self-hosted' })).toHaveCount(0);
  await page.getByRole('menuitem', { name: 'My account' }).click();
  await page
    .getByRole('navigation', { name: 'Account sections' })
    .getByRole('button', { name: 'Self-hosted', exact: true })
    .click();
  await expect(page.getByRole('heading', { name: 'Self-hosted', exact: true })).toBeVisible();
  await expect(
    page.getByRole('heading', {
      name: 'Cavalry Export · Windows',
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
  await expect(page.getByText('Browser workspace', { exact: true })).toBeVisible();
  expect(projectRequests).toEqual([]);
});
