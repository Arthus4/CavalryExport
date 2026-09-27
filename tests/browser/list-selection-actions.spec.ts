import { test, expect } from '@playwright/test';

test('Cloud and Batch keep delete actions in the selection bar', async ({ page }) => {
  const projects = ['Alpha', 'Bravo', 'Charlie'].map((name, index) => ({
    id: (index + 1).toString().repeat(8) + '-1111-4111-8111-111111111111',
    name,
    revision: 'fixture',
    updatedAt: Date.now() - index * 1000,
    resolution: 'landscape',
    motionBlocks: [],
    overlayBlocks: [],
    audioBlocks: [],
    videoMediaBlocks: [],
    sources: [],
    compFields: {},
    trackNames: [],
  }));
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
  await page.setViewportSize({ width: 1200, height: 760 });
  await page.route('**/api/cloud/files', (route) =>
    route.fulfill({
      json: {
        files: [
          {
            id: 'one',
            name: 'Render.mp4',
            kind: 'render',
            size: 52000,
            sha256: 'fixture',
            url: '/video',
            trashedAt: null,
          },
        ],
        projects: [],
        limits: { maxFile: 250000000, maxBytes: 1000000000 },
        usage: { mediaBytes: 0, renderBytes: 52000 },
      },
    }),
  );
  await page.goto('/?app=1');
  const cloud = page.getByRole('region', { name: 'Recent cloud files' });
  const viewAll = await cloud.getByRole('button', { name: 'View all' }).boundingBox();
  const before = await cloud.locator('table').boundingBox();
  await expect(cloud.locator('tbody button')).toHaveCount(0);
  await expect(cloud.getByRole('group', { name: 'Cloud file actions' })).toHaveCount(0);
  await cloud.getByRole('checkbox', { name: 'Select Render.mp4', exact: true }).check();
  await expect(
    cloud
      .getByRole('group', { name: 'Recent cloud file actions' })
      .getByRole('button', { name: 'Move 1 to Trash' }),
  ).toBeVisible();
  const bar = await cloud.getByRole('group', { name: 'Recent cloud file actions' }).boundingBox();
  expect(bar!.height).toBe(viewAll!.height);
  expect(bar!.y).toBe(viewAll!.y);
  expect(bar!.x + bar!.width).toBe(viewAll!.x + viewAll!.width);
  expect(bar!.width).toBeLessThan(240);
  expect(await cloud.locator('table').boundingBox()).toEqual(before);
  await expect(page.getByRole('button', { name: 'Shortcuts', exact: true })).toHaveCount(0);
  await cloud.getByRole('button', { name: 'Clear file selection' }).click();
  await expect(
    cloud.getByRole('checkbox', { name: 'Select Render.mp4', exact: true }),
  ).not.toBeChecked();
  await page
    .getByRole('navigation', { name: 'Workspace' })
    .getByRole('button', { name: 'Render', exact: true })
    .click();
  await expect(page.getByRole('button', { name: 'Remove render 1', exact: true })).toHaveCount(0);
  await expect(page.getByRole('group', { name: 'Render actions' })).toHaveCount(0);
  await page.getByRole('checkbox', { name: 'Select render 1', exact: true }).check();
  await expect(
    page
      .getByRole('group', { name: 'Render actions' })
      .getByRole('button', { name: 'Remove 1 renders' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Clear render selection' }).click();
  await expect(
    page.getByRole('checkbox', { name: 'Select render 1', exact: true }),
  ).not.toBeChecked();
  await page.getByRole('checkbox', { name: 'Select renders to delete' }).check();
  await expect(page.getByRole('checkbox', { name: 'Select render 1', exact: true })).toBeChecked();
});
