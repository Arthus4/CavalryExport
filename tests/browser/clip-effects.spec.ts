import { test, expect } from '@playwright/test';
import { openProject } from './helpers';

test('media adjustments and timeline fades survive reopening', async ({ page }) => {
  test.setTimeout(60000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await openProject(page);
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a6QAAAABJRU5ErkJggg==',
    'base64',
  );
  await page
    .locator('.library-sidebar input[type=file]')
    .setInputFiles({ name: 'effects.png', mimeType: 'image/png', buffer: png });
  await page.getByRole('button', { name: 'Add effects.png', exact: true }).click();
  const clip = page.locator('.timeline-clip').filter({ hasText: 'effects.png' });
  await clip.click();
  await page.getByLabel('Saturation', { exact: true }).fill('0.5');
  await page.locator('.clip-effect-card').filter({ hasText: 'Fade from black' }).click();
  await expect(clip.locator('.timeline-fade-in')).toBeAttached();

  await page.getByLabel('New project', { exact: true }).click();
  await page.locator('.montage-tab').first().click();
  await expect(clip.locator('.timeline-fade-in')).toBeAttached();
  await clip.click();
  await expect(page.getByLabel('Saturation', { exact: true })).toHaveValue('0.5');

  await page.getByRole('separator', { name: 'Properties width' }).press('ArrowLeft');
  await expect(page.getByRole('separator', { name: 'Properties width' })).toHaveAttribute(
    'aria-valuenow',
    '280',
  );
  await page.locator('.montage-tab').last().click();
  await page.locator('.montage-tab').first().click();
  await clip.click();
  await expect(page.getByRole('separator', { name: 'Properties width' })).toHaveAttribute(
    'aria-valuenow',
    '280',
  );
});
