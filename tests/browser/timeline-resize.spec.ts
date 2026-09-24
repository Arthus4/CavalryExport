import { test, expect } from '@playwright/test';
import { openProject } from './helpers';
test('timeline height can grow and reset', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openProject(page);
  const handle = page.getByRole('separator', { name: 'Timeline height' });
  const initial = Number(await handle.getAttribute('aria-valuenow'));
  await handle.focus();
  await handle.press('ArrowUp');
  await expect(handle).toHaveAttribute('aria-valuenow', String(initial + 24));
  await expect(page.locator('.desktop-timeline-panel')).toHaveCSS('height', initial + 24 + 'px');
  await handle.dblclick();
  await expect(handle).toHaveAttribute('aria-valuenow', '0');
  await handle.dblclick();
  await expect(handle).toHaveAttribute('aria-valuenow', String(initial));
});
