import { test, expect } from '@playwright/test';

const blank = {
  revision: 'fixture',
  resolution: 'landscape',
  motionBlocks: [],
  overlayBlocks: [],
  audioBlocks: [],
  videoMediaBlocks: [],
  sources: [],
  compFields: {},
  trackNames: [],
};

async function fixture(
  page: import('@playwright/test').Page,
  projects: object[],
  files: object[] = [],
) {
  await page.route('http://127.0.0.1:47831/**', (route) => route.abort());
  await page.route('**/api/auth/session', (route) =>
    route.fulfill({ json: { email: 'fixture@example.test', owner: false, configured: true } }),
  );
  await page.route('**/api/deployment', (route) =>
    route.fulfill({ json: { mode: 'cloud', cloud: true } }),
  );
  await page.route('**/api/templates', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/projects', (route) => route.fulfill({ json: { projects } }));
  await page.route('**/api/projects/*', (route) => route.fulfill({ json: projects[0] }));
  await page.route('**/api/projects/trash', (route) => route.fulfill({ json: { projects: [] } }));
  await page.route('**/api/desktop-links', (route) =>
    route.fulfill({ json: { devices: [], iceServers: [] } }),
  );
  await page.route('**/api/cloud/files', (route) =>
    route.fulfill({
      json: {
        files,
        projects: [],
        limits: { maxFile: 1000, maxBytes: 10000 },
        usage: { mediaBytes: 0, renderBytes: 0 },
      },
    }),
  );
}

test('home keeps project navigation, search and checkbox selection coherent', async ({ page }) => {
  const projects = ['Studio launch', 'Brand campaign', 'Interview'].map((name, index) => ({
    ...blank,
    id: `${index + 1}1111111-1111-4111-8111-111111111111`,
    name,
    updatedAt: Date.now() - index * 86400000,
  }));
  await fixture(page, projects);
  await page.goto('/?app=1');
  await expect(page.getByRole('heading', { name: 'Start creating' })).toBeVisible();
  const navigation = page.getByRole('navigation', { name: 'Workspace' });
  await expect(navigation.getByRole('button')).toHaveText(['', 'Files', 'Studio', 'Export']);
  const rows = page.locator('.project-row');
  await expect(rows).toHaveCount(3);

  const search = page.getByRole('searchbox', { name: 'Search projects' });
  await search.fill('brand');
  await expect(rows).toHaveCount(1);
  await search.fill('');
  await rows.first().hover();
  await page.getByRole('checkbox', { name: 'Select Studio launch' }).check();
  const actions = page.getByRole('group', { name: 'Project actions' });
  await expect(actions).toContainText('1 selected');
  await actions.getByRole('button', { name: 'Clear selection (Esc)' }).click();
  await expect(page.getByRole('checkbox', { name: 'Select Studio launch' })).not.toBeChecked();

  await navigation.getByRole('button', { name: 'Files' }).click();
  await expect(page.getByRole('heading', { name: 'Files', exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Cloud files' })).toBeVisible();
  await navigation.getByRole('button', { name: 'Home' }).click();
  await page.setViewportSize({ width: 375, height: 812 });
  expect(
    await page.locator('.workspace-home').evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true);
  await page.setViewportSize({ width: 1200, height: 760 });
  await page.getByRole('button', { name: 'Open Studio launch' }).click();
  await expect(page.getByRole('region', { name: 'Editing studio' })).toBeVisible();
});

test('recent files use checkbox actions and can be restored from Trash', async ({ page }) => {
  const file = {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'media.png',
    kind: 'media',
    size: 100,
    sha256: 'a'.repeat(64),
    url: '/api/projects/33333333-3333-4333-8333-333333333333/assets/1',
    trashedAt: null as number | null,
    createdAt: Date.now(),
  };
  await fixture(page, [], [file]);
  await page.route('**/api/cloud/files/media/*', (route) => {
    file.trashedAt = route.request().method() === 'DELETE' ? Date.now() : null;
    return route.fulfill({ json: { ok: true } });
  });
  await page.goto('/?app=1');
  const recent = page.getByRole('region', { name: 'Recent files' });
  await expect(recent.locator('tbody button')).toHaveCount(0);
  await recent.getByRole('checkbox', { name: 'Select media.png' }).check();
  const actions = recent.getByRole('group', { name: 'Recent cloud file actions' });
  await expect(actions).toContainText('1 selected');
  page.once('dialog', (dialog) => dialog.accept());
  await actions.getByRole('button', { name: 'Move 1 to Trash' }).click();
  await expect(recent.getByRole('row', { name: /media.png/ })).toHaveCount(0);
  await page
    .getByRole('navigation', { name: 'Workspace' })
    .getByRole('button', { name: 'Files' })
    .click();
  await expect(page.locator('.workspace-header').getByRole('button', { name: 'Trash' })).toHaveCount(
    0,
  );
  await page
    .getByRole('region', { name: 'Cloud files' })
    .getByRole('button', { name: 'Trash' })
    .click();
  const trash = page.getByRole('region', { name: 'Trash' });
  await expect(trash.getByRole('row', { name: /media.png/ })).toBeVisible();
  await trash.getByRole('checkbox', { name: 'Select media.png' }).check();
  await expect(trash.getByRole('group', { name: 'Trash actions' })).toContainText('1 selected');
  await trash.getByRole('button', { name: 'Restore selected' }).click();
  await expect(trash.getByText('Trash is empty')).toBeVisible();
  await trash.getByRole('button', { name: 'Back to All files' }).click();
  await expect(page.getByRole('heading', { name: 'Files', exact: true })).toBeVisible();
});
