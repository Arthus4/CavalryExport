import { test, expect } from '@playwright/test';
import { openProject } from './helpers';
test('split a media and duplicate it at the end of its lane', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openProject(page);
  await page.locator('.library-sidebar input[type=file]').setInputFiles({
    name: 'image.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect width="16" height="16" fill="red"/></svg>',
    ),
  });
  await page.getByRole('button', { name: 'Add image.svg', exact: true }).click();
  await page.locator('.universal-ruler-scale').click({ position: { x: 20, y: 10 } });
  await page.getByRole('button', { name: 'Split media', exact: true }).click();
  await expect(page.locator('[data-block-id]')).toHaveCount(2);
  await page.getByRole('button', { name: 'Duplicate selection', exact: true }).click();
  await expect(page.locator('[data-block-id]')).toHaveCount(3);
});
