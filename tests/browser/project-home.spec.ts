import { test, expect } from '@playwright/test';

test('project list supports search, sorting, themes, narrow screens and keyboard opening', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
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
  const projects = [
    {
      ...blank,
      id: '11111111-1111-4111-8111-111111111111',
      name: 'Studio launch',
      updatedAt: Date.now(),
    },
    {
      ...blank,
      id: '22222222-2222-4222-8222-222222222222',
      name: 'Brand campaign',
      updatedAt: Date.now() - 86400000,
      outputFormat: 'portrait',
      motionBlocks: [{ startTime: 10, duration: 62 }],
    },
    {
      ...blank,
      id: '33333333-3333-4333-8333-333333333333',
      name: 'Interview — a very long project name that should remain readable without widening the workspace',
      updatedAt: Date.now() - 172800000,
      resolution: 'square',
    },
  ];
  await page.route('http://127.0.0.1:47831/**', (r) => r.abort());
  await page.route('**/api/auth/session', (r) =>
    r.fulfill({
      json: { email: 'fixture@example.test', owner: false, configured: true },
    }),
  );
  await page.route('**/api/deployment', (r) =>
    r.fulfill({ json: { mode: 'standalone', projectStorage: 'central' } }),
  );
  await page.route('**/api/templates', (r) => r.fulfill({ json: [] }));
  await page.route('**/api/account/projects', (r) => r.fulfill({ json: { projects } }));
  await page.route('**/api/account/projects/*', (r) => r.fulfill({ json: projects[0] }));
  await page.route('**/api/desktop-links', (r) =>
    r.fulfill({ json: { devices: [], iceServers: [] } }),
  );
  await page.setViewportSize({ width: 1200, height: 760 });
  await page.goto('/');
  const rows = page.locator('.project-card'),
    search = page.getByRole('searchbox', { name: 'Search projects' });
  await expect(rows).toHaveCount(3);
  await expect(rows.first()).toHaveAccessibleName('Open Studio launch');
  await expect(rows.nth(1)).toContainText('9:16');
  await expect(rows.nth(1)).toContainText('1:12');
  await page.getByLabel('Sort projects').selectOption('name');
  await expect(rows.first()).toHaveAccessibleName('Open Brand campaign');
  await search.fill(' STUDIO ');
  await expect(rows).toHaveCount(1);
  await search.fill('no such project');
  await expect(page.getByRole('heading', { name: 'No matching projects' })).toBeVisible();
  await page.getByRole('button', { name: 'Clear search' }).click();
  await expect(rows).toHaveCount(3);
  await page.getByLabel('Sort projects').selectOption('recent');
  for (const theme of ['dark', 'light']) {
    if (theme === 'light')
      await page.getByRole('button', { name: 'Switch to light theme' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await expect(page.locator('body')).toHaveCSS('color-scheme', theme);
    await page.screenshot({ path: '.cache/projects-' + theme + '.png' });
  }
  await page.setViewportSize({ width: 375, height: 812 });
  expect(
    await page.locator('.projects-home').evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true);
  for (const row of await rows.all())
    expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await page.screenshot({ path: '.cache/projects-mobile.png', fullPage: true });
  await page.getByRole('button', { name: 'Continue editing Studio launch' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.workspace-page > .projects-home')).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: 'Project name', exact: true })).toHaveValue(
    'Studio launch',
  );
});
