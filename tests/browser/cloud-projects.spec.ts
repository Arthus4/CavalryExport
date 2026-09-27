import { test, expect } from '@playwright/test';
test('Cloud media survive reload and offline Hermes changes appear in Studio', async ({
  page,
  request,
  baseURL,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/?app=1');
  await expect(page.getByRole('heading', { name: 'Start creating', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'New project', exact: true }).click();
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a6QAAAABJRU5ErkJggg==',
    'base64',
  );
  await page
    .locator('.library-sidebar input[type=file]')
    .setInputFiles({ name: 'local.png', mimeType: 'image/png', buffer: png });
  await page.getByRole('button', { name: 'Add local.png', exact: true }).click();
  await expect
    .poll(
      async () =>
        (await (await request.get('/api/projects')).json()).projects[0]?.sources?.[0]?.assetId,
    )
    .toBeTruthy();
  const saved = (await (await request.get('/api/projects')).json()).projects[0];
  expect(saved.sources[0].assetId).toBeTruthy();
  expect(saved.sources[0].file).toBeUndefined();
  const activity = await (await request.get('/api/exports')).json();
  expect(
    activity.jobs.find((job: { id: string }) => job.id === saved.sources[0].assetId),
  ).toMatchObject({
    kind: 'import',
    name: saved.name,
    fileName: 'local.png',
    status: 'complete',
  });
  await page.getByRole('button', { name: 'New composition', exact: true }).click();
  await expect(page.locator('.montage-tab-item')).toHaveCount(1);
  await expect(page.locator('[data-block-id]')).toHaveCount(0);
  await page
    .getByRole('navigation', { name: 'Project compositions' })
    .getByRole('button', { name: 'Composition 1', exact: true })
    .click();
  await expect(page.locator('[data-block-id]')).toHaveCount(1);
  await expect
    .poll(
      async () =>
        (await (await request.get('/api/projects/' + saved.id)).json()).compositions?.length,
    )
    .toBe(2);
  await page.reload();
  await page.locator('.project-card').filter({ hasText: saved.name }).click();
  await expect(
    page
      .getByRole('navigation', { name: 'Project compositions' })
      .getByRole('button', { name: 'Composition 2', exact: true }),
  ).toBeVisible();
  const image = page.locator('.media-preview img');
  await expect.poll(() => image.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(1);

  const bot = await (
    await request.post('/api/admin/bots', {
      headers: { Origin: baseURL! },
      data: {
        action: 'create',
        name: 'Node integration test',
        owner: 'browser-tests@example.test',
        permission: 'edit',
      },
    })
  ).json();
  expect(bot.error).toBeUndefined();
  expect(typeof bot.token).toBe('string');
  const current = await (await request.get('/api/projects/' + saved.id)).json();
  const result = await (
    await request.post('/api/hermes/mcp', {
      headers: { Authorization: 'Bearer ' + bot.token },
      data: {
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: {
          name: 'edit_project',
          arguments: {
            projectId: saved.id,
            revision: current.revision,
            action: 'rename',
            name: 'Edited by Hermes',
          },
        },
      },
    })
  ).json();
  expect(result.error).toBeUndefined();
  expect(result.result).toBeDefined();
  expect(result.result.isError).not.toBe(true);
  await expect(page.locator('.montage-tab[aria-pressed=true]')).toHaveText('Edited by Hermes', {
    timeout: 10000,
  });
  await expect.poll(() => image.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(1);
});
