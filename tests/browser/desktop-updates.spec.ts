import { test, expect } from '@playwright/test';
test('Desktop downloads and installs an update only after separate explicit clicks', async ({
  page,
}) => {
  const actions: string[] = [];
  const update = { current: '1.1.14', status: 'available', version: '1.2.0', error: '' };
  await page.setViewportSize({ width: 420, height: 700 });
  await page.route('**/api/auth/session', (r) =>
    r.fulfill({ json: { email: 'fixture@example.test', owner: false, configured: true } }),
  );
  await page.route('**/api/deployment', (r) =>
    r.fulfill({ json: { mode: 'cloud', cloud: true, companion: true } }),
  );
  await page.route('**/api/exports', (r) => r.fulfill({ json: { jobs: [] } }));
  await page.route('**/api/desktop-shell/sync', (r) =>
    r.fulfill({ json: { folder: 'Fixture', status: 'synced', files: 0, update } }),
  );
  await page.route('**/api/desktop-shell/check-updates', (r) => {
    actions.push('check-updates');
    return r.fulfill({ json: update });
  });
  await page.route('**/api/desktop-shell/*-update', (r) => {
    const action = new URL(r.request().url()).pathname.split('/').at(-1)!;
    actions.push(action);
    update.status = action === 'download-update' ? 'downloading' : 'installing';
    return r.fulfill({ json: update });
  });
  await page.goto('/?app=1');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Download update', exact: true })).toBeVisible();
  expect(actions).toEqual([]);
  await page.getByRole('button', { name: 'Check for updates', exact: true }).click();
  expect(actions).toEqual(['check-updates']);
  await page.getByRole('button', { name: 'Download update', exact: true }).click();
  expect(actions).toEqual(['check-updates', 'download-update']);
  update.status = 'ready';
  await page.getByRole('button', { name: 'Install update', exact: true }).click();
  expect(actions).toEqual(['check-updates', 'download-update', 'install-update']);
});
