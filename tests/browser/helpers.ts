import { expect, type Page } from '@playwright/test';

export async function openProject(page: Page) {
  await page.goto('/?app=1');
  await page
    .getByRole('button', { name: /New project|Create my first project/ })
    .first()
    .click();
  await expect(page.getByRole('region', { name: 'Editing studio' })).toBeVisible({
    timeout: 15000,
  });
}
