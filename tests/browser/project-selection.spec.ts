import { test, expect } from '@playwright/test';

test('projects support Drive-style selection and scoped keyboard actions', async ({ page }) => {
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
  await page.goto('/?app=1');
  const homeButton = await page
    .getByRole('navigation', { name: 'Workspace' })
    .getByRole('button', { name: 'Home' })
    .boundingBox();
  expect(homeButton!.width).toBe(homeButton!.height);
  await expect(
    page.locator('.editor-topbar').getByRole('button', { name: 'Export', exact: true }),
  ).toHaveCount(0);
  const shell = page.locator('.home-project-list-shell');
  const table = shell.locator('.home-project-table');
  await expect(table.locator('.home-project-columns')).not.toContainText('Format');
  const projectHeaderX = await table
    .locator('.home-project-columns > span')
    .nth(1)
    .evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return range.getBoundingClientRect().x;
    });
  const folder = await table.locator('.home-project-icon svg').first().boundingBox();
  expect(Math.abs(projectHeaderX - folder!.x)).toBeLessThan(2);
  const actions = page.getByRole('group', { name: 'Project actions' });
  await expect(actions).toHaveCount(0);
  const alpha = table.getByRole('button', { name: 'Select Alpha', exact: true });
  const bravo = table.getByRole('button', { name: 'Select Bravo', exact: true });
  const charlie = table.getByRole('button', { name: 'Select Charlie', exact: true });
  const alphaCheckbox = table.getByRole('checkbox', { name: 'Select Alpha', exact: true });
  await expect(alphaCheckbox).toHaveCSS('opacity', '0');
  await expect(table.getByRole('checkbox', { name: 'Select all visible projects' })).toHaveCSS(
    'opacity',
    '1',
  );
  const spacing = await table
    .locator('.home-project-list > li')
    .first()
    .evaluate((row) => {
      const label = row.querySelector('.home-project-select')!.getBoundingClientRect();
      const input = row.querySelector('input')!.getBoundingClientRect();
      return [input.left - label.left, label.right - input.right];
    });
  expect(Math.abs(spacing[0] - spacing[1])).toBeLessThan(1);
  await alpha.hover();
  await expect(alphaCheckbox).toHaveCSS('opacity', '1');
  await alpha.click();
  await expect(actions).toHaveCSS(
    'border-radius',
    '8px',
  );
  await expect(alpha).toHaveAttribute('aria-pressed', 'true');
  await expect(actions.getByText('1 selected', { exact: true })).toBeVisible();
  await charlie.click({ modifiers: ['Shift'] });
  await expect(actions.getByText('3 selected', { exact: true })).toBeVisible();
  await bravo.click({ modifiers: ['Control'] });
  await expect(bravo).toHaveAttribute('aria-pressed', 'false');
  await expect(actions.getByText('2 selected', { exact: true })).toBeVisible();
  await bravo.press('Escape');
  await expect(table.locator('[aria-pressed="true"]')).toHaveCount(0);
  await alpha.click();
  await alpha.press('Shift+ArrowDown');
  await expect(bravo).toBeFocused();
  await expect(actions.getByText('2 selected', { exact: true })).toBeVisible();
  await bravo.press('Control+a');
  await expect(table.getByRole('checkbox', { name: 'Select all visible projects' })).toBeChecked();
  await table.screenshot({ path: '.cache/project-drive-selection.png' });
  await bravo.press('Delete');
  const confirmation = page.getByRole('dialog', { name: 'Move to Trash?' });
  await expect(confirmation).toContainText('3 projects selected');
  await confirmation.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.setViewportSize({ width: 375, height: 812 });
  await table.screenshot({ path: '.cache/project-drive-mobile.png' });
  expect(await table.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await actions.getByRole('button', { name: 'Clear selection (Esc)' }).click();
  await page
    .getByRole('region', { name: 'Projects' })
    .getByRole('button', { name: 'View all', exact: true })
    .click();
  await expect(page.getByRole('heading', { name: 'All projects' })).toBeVisible();
  await expect(page.getByRole('searchbox', { name: 'Search projects' })).toHaveCount(0);
  await expect(table.getByRole('button', { name: 'Select Alpha', exact: true })).toBeVisible();
});
