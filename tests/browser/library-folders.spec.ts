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
  await expect(page.getByRole('region', { name: 'Media', exact: true })).toBeVisible();
  await page.getByText('Media', { exact: true }).click();
  await expect(page.getByRole('region', { name: 'Media', exact: true })).not.toBeVisible();
  await page.getByText('Media', { exact: true }).click();
  await expect(
    page.getByRole('region', { name: 'Cavalry compositions', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('region', { name: 'Media', exact: true })).toBeVisible();
  await expect(page.getByText('No media found.', { exact: true })).toBeVisible();
  await page.getByLabel('Clear search').click();
  await expect(page.getByRole('button', { name: 'Import media', exact: true })).toBeVisible();
});
