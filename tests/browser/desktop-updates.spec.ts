import { test, expect } from '@playwright/test';

test('companion announces an update and requires separate download and install clicks', async ({
  page,
}) => {
  const actions: string[] = [];
  const update = {
    current: '1.1.14',
    status: 'available',
    version: '1.2.0',
    bytes: 1024,
    downloaded: 0,
    error: '',
  };
  await page.setViewportSize({ width: 420, height: 600 });
  await page.route('**/api/auth/session', (r) =>
    r.fulfill({
      json: { email: 'fixture@example.test', owner: false, configured: true },
    }),
  );
  await page.route('**/api/deployment', (r) =>
    r.fulfill({ json: { mode: 'node', companion: true } }),
  );
  await page.route('**/api/desktop-shell/workspace', (r) =>
    r.fulfill({ json: { folder: 'Fixture folder', update } }),
  );
  await page.route('**/api/desktop-shell/check-updates', (r) => {
    actions.push('check-updates');
    return r.fulfill({ json: update });
  });
  await page.route('**/api/desktop-shell/*-update', (r) => {
    const action = new URL(r.request().url()).pathname.split('/').at(-1)!;
    actions.push(action);
    update.status = action === 'download-update' ? 'downloading' : 'installing';
    if (action === 'download-update') update.downloaded = 512;
    return r.fulfill({ json: update });
  });
  await page.goto('/?app=1');
  await expect(page.getByText('Update 1.2.0', { exact: true })).toBeVisible();
  expect(actions).toEqual([]);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.locator('.desktop-preferences > :last-child')).toHaveText('Check for updates');
  await expect(page.locator('.desktop-account-menu .desktop-check-update')).toHaveCount(0);
  await page.getByRole('button', { name: 'Check for updates', exact: true }).click();
  expect(actions).toEqual(['check-updates']);
  await page.screenshot({ path: '.cache/companion-update-menu.png' });
  await page.getByRole('button', { name: 'Download', exact: true }).click();
  await expect(page.getByRole('progressbar', { name: 'Update download' })).toHaveAttribute(
    'aria-valuenow',
    '50',
  );
  await expect(page.locator('.desktop-update progress')).toHaveCount(0);
  update.status = 'ready';
  await expect(page.getByText('Update ready', { exact: true })).toBeVisible();
  expect(actions).toEqual(['check-updates', 'download-update']);
  await page.getByRole('button', { name: 'Install update', exact: true }).click();
  await expect(page.getByText('Opening installer…', { exact: true })).toBeVisible();
  expect(actions).toEqual(['check-updates', 'download-update', 'install-update']);
});
