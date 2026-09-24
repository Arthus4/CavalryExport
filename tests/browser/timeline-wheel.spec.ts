import { test, expect } from '@playwright/test';
import { openProject } from './helpers';

test('timeline keeps all tracks visible and wheel zooms without scrolling the page', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openProject(page);
  const panel = page.locator('.desktop-timeline-panel');
  const audio = panel.locator('[data-drop-track="audio"]').last();
  const bounds = await panel.boundingBox(),
    track = await audio.boundingBox();
  expect(track!.height).toBeGreaterThanOrEqual(50);
  expect(track!.y + track!.height).toBeLessThanOrEqual(bounds!.y + bounds!.height);
  const video = panel.locator('[data-drop-track="video"]').first();
  const tickSpacing = () =>
    page
      .locator('.universal-ruler-scale span')
      .evaluateAll(
        (ticks) => ticks[1].getBoundingClientRect().left - ticks[0].getBoundingClientRect().left,
      );
  const before = await tickSpacing(),
    pageTop = await page.evaluate(() => scrollY);
  await video.hover();
  await page.mouse.wheel(0, -150);
  await expect.poll(tickSpacing).toBeGreaterThan(before);
  await page.mouse.wheel(0, 150);
  await expect.poll(tickSpacing).toBeCloseTo(before, 0);
  expect(await page.evaluate(() => scrollY)).toBe(pageTop);
});
