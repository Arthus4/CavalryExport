import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { openProject } from './helpers';
test('phone: import a real Cavalry scene, edit live and download MP4', async ({ page }) => {
  test.setTimeout(240000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/api/deployment', (r) => r.fulfill({ json: { mode: 'cloud', cloud: true } }));
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await openProject(page);
  await page.getByLabel('Settings', { exact: true }).click();
  await page.getByRole('menuitem', { name: 'Import Motion template', exact: true }).click();
  const scene = JSON.parse(await readFile('tests/fixtures/text-animation.cv', 'utf8'));
  scene.controlCenter = {
    [scene.activeComp]: { attributes: [{ path: 'textShape#1.text' }] },
  };
  scene.nodes.find(
    (n: { nodeId: string }) => n.nodeId === 'textShape#1',
  ).attributes.niceName.value = 'Titre';
  await page.getByLabel('Cavalry file (.cv)').setInputFiles({
    name: 'test.cv',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(scene)),
  });
  await page.getByLabel('Template name').fill('Test mobile');
  await expect(page.getByLabel('Clé auteur')).toHaveCount(0);
  await expect(page.getByRole('checkbox')).toHaveCount(0);
  await page.getByRole('button', { name: 'Import template' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 30000 });
  await expect(page.locator('.mobile-stage canvas')).toHaveAttribute('width', /^[1-9]/, {
    timeout: 30000,
  });
  const canvas = page.getByLabel('Animation Cavalry');
  const before = await canvas.screenshot();
  await page.locator('.layer-block').click();
  const title = page.getByLabel('Titre', { exact: true });
  await title.fill('Bonjour mobile');
  await expect(title).toHaveValue('Bonjour mobile');
  await page.getByLabel('Close').click();
  await page.waitForTimeout(150);
  const after = await canvas.screenshot();
  expect(after.equals(before)).toBe(false);
  let sceneReloads = 0;
  const countScene = (request: { url: () => string }) => {
    if (/\/api\/templates\/[^/]+\/scene(?:\?|$)/.test(request.url())) sceneReloads++;
  };
  page.on('request', countScene);
  await page.getByRole('button', { name: 'Play video', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pause video', exact: true })).toBeVisible();
  await page.waitForTimeout(200);
  await page.getByRole('button', { name: 'Pause video', exact: true }).click();
  await expect(canvas).toBeVisible();
  expect(sceneReloads).toBe(0);
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(canvas).toBeVisible();
  await page
    .locator('[data-drop-track="video"]')
    .first()
    .click({ position: { x: 5, y: 1 } });
  await expect(canvas).toBeVisible();
  await expect(page.getByText('Add media or a composition to the timeline')).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  page.off('request', countScene);

  await page.getByRole('button', { name: 'Add a clip', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Dynamic Text' }).last().click();
  await page.locator('.layer-block').last().click();
  await expect(page.getByLabel('Titre', { exact: true })).toHaveValue('Enter Your Text');
  await page.getByLabel('Close').click();
  await page.locator('.layer-block').first().click();
  await expect(page.getByLabel('Titre', { exact: true })).toHaveValue('Bonjour mobile');
  await page.getByLabel('Close').click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await page.screenshot({
    path: 'test-results/mobile-live.png',
    fullPage: true,
  });
  const exportedProjectName = await page
    .getByRole('textbox', { name: 'Project name', exact: true })
    .inputValue();
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const outputs = page.getByRole('region', { name: 'Outputs' });
  await outputs.getByRole('button', { name: 'Add export configuration' }).click();
  await outputs.getByRole('button', { name: 'Add export configuration' }).click();
  await expect(outputs.getByLabel('File format 1')).toHaveValue('mp4');
  await expect(outputs.getByLabel('Aspect ratio 3')).toHaveValue('square');
  const downloading = page.waitForEvent('download', { timeout: 90000 });
  await page.getByRole('button', { name: 'Export project' }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe('cavalry-formats.zip');
  const zip = await readFile((await download.path())!);
  expect(zip.readUInt32LE(0)).toBe(0x04034b50);
  expect(zip.readUInt16LE(zip.length - 12)).toBe(3);
  for (const format of ['landscape', 'portrait', 'square'])
    expect(zip.includes(Buffer.from('cavalry-' + format + '.mp4'))).toBe(true);
  await expect(page.getByRole('progressbar')).toHaveCount(1);
  const activity = await page.evaluate(async () => (await fetch('/api/exports')).json());
  const exports = activity.jobs.filter(
    (job: { name: string; kind: string; status: string }) =>
      job.name === exportedProjectName && job.kind === 'export' && job.status === 'complete',
  );
  expect(exports).toHaveLength(3);
  expect(errors).toEqual([]);
});
test('320px and desktop render without overflow', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await openProject(page);
  await expect(page.getByRole('button', { name: 'Add a clip', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.getByRole('button', { name: 'Export', exact: true })).toBeVisible();
});
