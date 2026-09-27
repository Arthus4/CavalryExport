import { test, expect } from '@playwright/test';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import ffmpeg from 'ffmpeg-static';
import { openProject } from './helpers';
test('imported video is linked, plays and pauses in the viewport', async ({ page }) => {
  const { stdout } = await promisify(execFile)(
    ffmpeg!,
    [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'testsrc=size=160x90:rate=25',
      '-t',
      '3',
      '-c:v',
      'libvpx',
      '-deadline',
      'realtime',
      '-an',
      '-f',
      'webm',
      'pipe:1',
    ],
    { encoding: 'buffer', maxBuffer: 1000000, windowsHide: true },
  );
  await page.setViewportSize({ width: 1280, height: 900 });
  await openProject(page);
  await page.locator('.library-sidebar input[type=file]').setInputFiles({
    name: 'lecture.webm',
    mimeType: 'video/webm',
    buffer: stdout,
  });
  await page.getByRole('button', { name: 'Preview lecture.webm' }).click();
  const preview = page.locator('.library-canvas-preview').getByLabel('Video : lecture.webm');
  await expect(preview).toBeVisible();
  await expect
    .poll(() => preview.evaluate((el: HTMLVideoElement) => el.currentTime))
    .toBeGreaterThan(0.2);
  await page.getByRole('button', { name: 'Add lecture.webm', exact: true }).click();
  const video = page.getByLabel('Video : lecture.webm');
  await expect(video).toBeVisible();
  await expect
    .poll(() => video.evaluate((el: HTMLVideoElement) => el.readyState))
    .toBeGreaterThanOrEqual(2);
  await page.getByRole('button', { name: 'Lire', exact: true }).click();
  await expect
    .poll(() => video.evaluate((el: HTMLVideoElement) => el.currentTime))
    .toBeGreaterThan(0.2);
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect.poll(() => video.evaluate((el: HTMLVideoElement) => el.paused)).toBe(true);
  await page.getByRole('button', { name: 'Go to start', exact: true }).click();
  await expect
    .poll(() => video.evaluate((el: HTMLVideoElement) => el.currentTime))
    .toBeLessThan(0.05);
});

test('project asset groups organize compositions and imported media', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openProject(page);
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a6QAAAABJRU5ErkJggg==',
    'base64',
  );
  await page
    .locator('.library-sidebar input[type=file]')
    .setInputFiles({ name: 'group.png', mimeType: 'image/png', buffer: png });
  await page.getByRole('button', { name: 'New group' }).click();
  await expect(page.getByRole('textbox', { name: 'Group name', exact: true })).toHaveCount(0);
  await expect(page.locator('.library-asset-group > summary')).toContainText('Group 1');
  const group = page.locator('.library-asset-group');
  await page.locator('.library-composition-row').first().dragTo(group.locator('summary'));
  await page.locator('.library-source-card').dragTo(group.locator('summary'));
  await expect(group.getByRole('button', { name: 'Composition 1' })).toBeVisible();
  await expect(group.getByRole('button', { name: 'Add group.png' })).toBeVisible();
  await group.locator('summary').hover();
  await group.locator('summary').dblclick();
  await group.getByRole('textbox', { name: 'Rename group', exact: true }).fill('Launch campaign');
  await group.getByRole('button', { name: 'Save group name' }).click();
  await expect(group.locator('summary')).toContainText('Launch campaign');
  await group.locator('summary').click();
  await expect(group.getByRole('button', { name: 'Composition 1' })).toBeHidden();
  await group.locator('summary').click();
  await expect(group.getByRole('button', { name: 'Composition 1' })).toBeVisible();
  await page.evaluate(() => (document.documentElement.dataset.theme = 'dark'));
  await page.locator('.library-sidebar').screenshot({ path: '.cache/library-modern-dark.png' });
  await page.evaluate(() => (document.documentElement.dataset.theme = 'light'));
  await page.locator('.library-sidebar').screenshot({ path: '.cache/library-modern-light.png' });
  await group.locator('summary').hover();
  await group.getByRole('button', { name: 'Composition 1', exact: true }).dblclick();
  await page.getByRole('textbox', { name: 'Rename composition', exact: true }).fill('Main scene');
  await page.getByRole('textbox', { name: 'Rename composition', exact: true }).press('Enter');
  await expect(group.getByRole('button', { name: 'Main scene', exact: true })).toBeVisible();
  await group.locator('summary').click();
  await page.getByRole('button', { name: 'Delete selected assets · Drop to delete' }).click();
  await expect(page.locator('.library-asset-group')).toHaveCount(0);
  await expect(
    page.locator('.library-sidebar').getByRole('button', { name: 'Main scene', exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'New group' }).click();
  await page
    .locator('.library-asset-group > summary')
    .dragTo(page.getByRole('button', { name: 'Delete selected assets · Drop to delete' }));
  await expect(page.locator('.library-asset-group')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Add group.png', exact: true })).toBeVisible();
});

test('Export keeps the Studio panels and hides the player and timeline', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openProject(page);
  await page.locator('.library-sidebar input[type=file]').setInputFiles({
    name: 'shared.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a6QAAAABJRU5ErkJggg==',
      'base64',
    ),
  });
  await page.getByRole('button', { name: 'Add shared.png', exact: true }).click();
  await expect(page.locator('.studio-dock-right')).toBeVisible();
  await page.getByRole('separator', { name: 'Library width' }).press('ArrowRight');
  const library = await page.locator('.library-sidebar').elementHandle();
  const properties = await page.locator('.studio-dock-right').elementHandle();
  const width = (await page.locator('.studio-dock-left').boundingBox())!.width;
  await page.getByRole('searchbox', { name: 'Search the library' }).fill('shared');
  const nav = page.getByRole('navigation', { name: 'Workspace' });
  await nav.getByRole('button', { name: 'Export', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Render queue' })).toBeVisible();
  await expect(page.locator('.studio-timeline-card')).toBeHidden();
  await expect(page.locator('.studio-center-panel > .viewport-drop-host')).toBeHidden();
  await expect(page.locator('.desktop-format-bar')).toBeHidden();
  expect(
    await library!.evaluate((node) => node === document.querySelector('.library-sidebar')),
  ).toBe(true);
  expect(
    await properties!.evaluate((node) => node === document.querySelector('.studio-dock-right')),
  ).toBe(true);
  expect((await page.locator('.studio-dock-left').boundingBox())!.width).toBe(width);
  await expect(page.getByRole('searchbox', { name: 'Search the library' })).toHaveValue('shared');
  await nav.getByRole('button', { name: 'Studio', exact: true }).click();
  await expect(page.locator('.studio-timeline-card')).toBeVisible();
  await expect(page.locator('.studio-center-panel > .viewport-drop-host')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'shared.png', exact: true })).toHaveText(
    'shared.png',
  );
});
