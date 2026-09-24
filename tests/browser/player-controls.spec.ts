import { test, expect } from '@playwright/test';
import { openProject } from './helpers';
test('player seeks by frame, clamps bounds and exposes playback speed', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openProject(page);
  await expect(page.getByRole('button', { name: 'Lire', exact: true })).toHaveText('');
  await expect(page.getByRole('button', { name: 'Fit', exact: true })).toHaveCount(0);
  const timer = page.getByLabel('Playhead position');
  await timer.click();
  await timer.fill('00:00:02');
  await timer.press('Enter');
  await expect(timer).toHaveValue('00:00:02');
  await timer.dblclick();
  await expect(timer).toHaveValue('50');
  await timer.click();
  await timer.fill('0');
  await timer.press('Enter');
  await expect(page.getByLabel('Afficher le temps en images')).toHaveCount(0);
  await page.getByRole('button', { name: 'Next frame', exact: true }).click();
  await expect(page.locator('.player-timecode')).toHaveValue('1');
  await page.getByRole('button', { name: 'Previous frame', exact: true }).click();
  await page.getByRole('button', { name: 'Previous frame', exact: true }).click();
  await expect(page.locator('.player-timecode')).toHaveValue('0');
  const track = page.getByLabel('Nom de piste : Track 1', { exact: true }).first();
  await track.dblclick();
  await expect(track).toBeFocused();
  await expect(track).not.toHaveCSS('box-shadow', 'none');
  await track.fill('Titres');
  await track.press('Enter');
  await expect(page.getByLabel('Nom de piste : Titres', { exact: true }).first()).toHaveText(
    'Titres',
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByLabel('Nom de piste : Titres', { exact: true }).first()).toHaveText(
    'Titres',
  );
  await page.getByLabel('Vitesse de lecture').click();
  await expect(page.getByLabel('Vitesse de lecture')).toHaveText('x2');
  await page.getByLabel('Vitesse de lecture').click();
  await expect(page.getByLabel('Vitesse de lecture')).toHaveText('x1');
});

test('mobile zoom reset remains readable in both themes and has a touch target', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openProject(page);
  const reset = page.getByRole('button', { name: /Reset la vue/ });
  for (const theme of ['light', 'dark']) {
    await page.evaluate((value) => {
      document.documentElement.dataset.theme = value;
    }, theme);
    await expect(reset).toHaveText('100 %');
    const box = await reset.boundingBox();
    expect(box!.width).toBeGreaterThanOrEqual(44);
    expect(box!.height).toBeGreaterThanOrEqual(44);
    expect(
      await reset.evaluate((el) => {
        const s = getComputedStyle(el);
        return s.color !== s.backgroundColor && s.backgroundColor !== 'rgba(0, 0, 0, 0)';
      }),
    ).toBe(true);
    await reset.click();
    await expect(reset).toHaveText('100 %');
  }
});
