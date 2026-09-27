import { test, expect } from '@playwright/test';
import { openProject } from './helpers';
test('media adjustments survive reopening and pricing fits narrow screens', async ({ page }) => {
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
  await page.locator('.timeline-clip').filter({ hasText: 'effects.png' }).click();
  await page.getByLabel('Fade in (s)', { exact: true }).fill('1');
  await page.getByLabel('Saturation', { exact: true }).fill('0.5');
  await expect(page.locator('.timeline-fade-in')).toBeAttached();
  await page.getByLabel('New project', { exact: true }).click();
  await page.locator('.montage-tab').first().click();
  await page.locator('.timeline-clip').filter({ hasText: 'effects.png' }).click();
  await expect(page.getByLabel('Fade in (s)', { exact: true })).toHaveValue('1');
  await expect(page.getByLabel('Saturation', { exact: true })).toHaveValue('0.5');
  await page.screenshot({ path: '.cache/studio-effects.png' });
  await page.getByRole('separator', { name: 'Properties width' }).press('ArrowLeft');
  await expect(page.getByRole('separator', { name: 'Properties width' })).toHaveAttribute(
    'aria-valuenow',
    '280',
  );
  await page.locator('.montage-tab').last().click();
  await page.locator('.montage-tab').first().click();
  await page.locator('.timeline-clip').filter({ hasText: 'effects.png' }).click();
  await expect(page.getByRole('separator', { name: 'Properties width' })).toHaveAttribute(
    'aria-valuenow',
    '280',
  );
  await page.goto('/');
  await expect(page.locator('#pricing')).toContainText('€20');
  await page.locator('#pricing').screenshot({ path: '.cache/pricing-desktop.png' });
  await page.evaluate(() => {
    document.documentElement.dataset.theme = 'light';
  });
  await page.locator('#pricing').screenshot({ path: '.cache/pricing-light.png' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('#pricing').screenshot({ path: '.cache/pricing-mobile.png' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
