import { test, expect } from '@playwright/test';

test('projects open by row and select only by checkbox', async ({ page }) => {
  const projects = ['Alpha', 'Bravo', 'Charlie'].map((name, index) => ({
    id: `${index + 1}1111111-1111-4111-8111-111111111111`,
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
  await page.setViewportSize({ width: 1200, height: 760 });
  await page.goto('/?app=1');

  const table = page.locator('.home-project-table');
  const actions = page.getByRole('group', { name: 'Project actions' });
  await expect(table.locator('.project-card')).toHaveCount(3);
  await expect(actions).toHaveCount(0);
  await table.getByRole('button', { name: 'Open Alpha' }).hover();
  await table.getByRole('checkbox', { name: 'Select Alpha' }).check();
  await expect(actions).toContainText('1 selected');
  await expect(table.getByRole('button', { name: 'Open Alpha' })).toBeVisible();
  await table.getByRole('button', { name: 'Open Bravo' }).hover();
  await table.getByRole('checkbox', { name: 'Select Bravo' }).check();
  await expect(actions).toContainText('2 selected');
  await table.getByRole('checkbox', { name: 'Select Bravo' }).press('Escape');
  await expect(actions).toHaveCount(0);

  await table.getByRole('checkbox', { name: 'Select all visible projects' }).check();
  await expect(actions).toContainText('3 selected');
  await table.getByRole('button', { name: 'Open Alpha' }).focus();
  await page.keyboard.press('Delete');
  const confirmation = page.getByRole('dialog', { name: 'Move to Trash?' });
  await expect(confirmation).toContainText('3 projects selected');
  await confirmation.getByRole('button', { name: 'Cancel' }).click();
  await actions.getByRole('button', { name: 'Clear selection (Esc)' }).click();
  await expect(actions).toHaveCount(0);
  await page
    .getByRole('region', { name: 'Projects' })
    .getByRole('button', { name: 'View all' })
    .click();
  await expect(page.getByRole('heading', { name: 'All projects' })).toBeVisible();
  await expect(table.locator('.project-card')).toHaveCount(3);
});
