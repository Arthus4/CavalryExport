import { test, expect } from '@playwright/test';
import { openProject } from './helpers';
test('library folders expand and collapse on click', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.route('**/api/templates', (route) =>
    route.fulfill({
      json: [
        {
          id: 'test',
          name: 'Titre',
          folder: 'Titres',
          duration: 10,
          fields: [],
        },
      ],
    }),
  );
  await openProject(page);
  const folder = page.locator('.library-folder').filter({ hasText: 'Titres' }),
    card = folder.locator('.library-drag-card');
  await expect(card).not.toBeVisible();
  await folder.locator('summary').click();
  await expect(card).toBeVisible();
  await folder.locator('summary').click();
  await expect(card).not.toBeVisible();
  await page.getByLabel('Search the library').fill('Titres');
  await expect(page.locator('.library-results .library-drag-card')).toHaveCount(1);
  await expect(
    page.getByRole('region', { name: 'Cavalry compositions', exact: true }),
  ).toBeVisible();
  const motion = page.getByRole('region', { name: 'Cavalry compositions', exact: true });
  await page.locator('.library-root > summary').filter({ hasText: 'Motion' }).click();
  await expect(motion).not.toBeVisible();
  await page.locator('.library-root > summary').filter({ hasText: 'Motion' }).click();
  await expect(motion).toBeVisible();
  await expect(page.getByRole('region', { name: 'Imported media', exact: true })).toHaveCount(0);
  await page.getByLabel('Clear search').click();
  await expect(page.getByRole('button', { name: 'Import', exact: true })).toBeVisible();
});

test('composition tabs close without deleting and reopen from the library', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openProject(page);
  const tabs = page.getByRole('navigation', { name: 'Project compositions' });
  await tabs.getByRole('button', { name: 'New composition', exact: true }).click();
  await expect(tabs.getByRole('button', { name: 'Composition 2', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await tabs.locator('.composition-tab-item').last().hover();
  await tabs.getByRole('button', { name: 'Close Composition 2', exact: true }).click();
  await expect(tabs.getByRole('button', { name: 'Composition 2', exact: true })).toHaveCount(0);
  await expect(tabs.getByRole('button', { name: 'Composition 1', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page
    .locator('.library-sidebar')
    .getByRole('button', { name: 'Composition 2', exact: true })
    .click();
  await expect(tabs.getByRole('button', { name: 'Composition 2', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.locator('.library-composition-row')).toHaveCount(2);
});

test('Export file names rename on double click and Escape cancels', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openProject(page);
  await page
    .getByRole('navigation', { name: 'Workspace' })
    .getByRole('button', { name: 'Export', exact: true })
    .click();
  const name = page
    .getByRole('region', { name: 'Render queue' })
    .getByLabel('File name 1', { exact: true });
  const original = await name.inputValue();
  await expect(name).toHaveAttribute('readonly', '');
  await name.dblclick();
  await name.fill('Cancelled');
  await name.press('Escape');
  await expect(name).toHaveValue(original);
  await name.dblclick();
  await name.fill('Final render');
  await name.press('Enter');
  await expect(name).toHaveValue('Final render');
  await expect(name).toHaveAttribute('readonly', '');
  await expect(page.getByRole('button', { name: 'Close render settings' })).toHaveCount(0);
});

test('Export exposes editable fields beneath its row', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.route('**/api/templates', (route) =>
    route.fulfill({
      json: [
        {
          id: 'title',
          name: 'Title',
          duration: 2,
          fields: [
            { id: 'headline', label: 'Headline', type: 'text', value: 'Hello' },
            { id: 'subtitle', label: 'Subtitle', type: 'text', value: 'Motion designer' },
          ],
        },
      ],
    }),
  );
  await openProject(page);
  await page
    .getByRole('navigation', { name: 'Workspace' })
    .getByRole('button', { name: 'Export', exact: true })
    .click();
  const queue = page.getByRole('region', { name: 'Render queue' });
  await queue.getByLabel('Source 1', { exact: true }).selectOption('title');
  await queue.locator('.batch-row-status').click();
  const detail = queue.locator('.batch-detail-row');
  await expect(detail.getByLabel('Headline')).toHaveValue('Hello');
  await detail.getByLabel('Headline').fill('Updated');
  await queue.locator('.batch-row-status').click();
  await expect(detail).toHaveCount(0);
  await queue.locator('.batch-row-status').click();
  await expect(detail.getByLabel('Headline')).toHaveValue('Updated');
  await expect(detail.getByLabel('Subtitle')).toHaveValue('Motion designer');
  await queue.screenshot({ path: '.cache/batch-inline-compact.png' });
  await queue.locator('.batch-row-status').click();
  await expect(detail).toHaveCount(0);
});
