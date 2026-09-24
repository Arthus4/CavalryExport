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
