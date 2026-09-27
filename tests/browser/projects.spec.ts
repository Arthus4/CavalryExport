import { test, expect } from '@playwright/test';
import { openProject } from './helpers';

test('project tabs keep the resized Studio layout', async ({ page }) => {
  await page.route('**/api/deployment', (route) =>
    route.fulfill({ json: { mode: 'cloud', cloud: true } }),
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  await openProject(page);
  const libraryWidth = page.getByRole('separator', { name: 'Library width' });
  const timelineHeight = page.getByRole('separator', { name: 'Timeline height' });
  await libraryWidth.press('ArrowRight');
  await timelineHeight.press('ArrowUp');
  await expect(libraryWidth).toHaveAttribute('aria-valuenow', '280');
  await expect(timelineHeight).toHaveAttribute('aria-valuenow', '312');
  await page.getByLabel('New project', { exact: true }).click();
  await expect(page.locator('.montage-tab-item')).toHaveCount(2);
  await expect(libraryWidth).toHaveAttribute('aria-valuenow', '280');
  await expect(timelineHeight).toHaveAttribute('aria-valuenow', '312');
});

test('creating a project from Export keeps Export open', async ({ page }) => {
  await page.route('**/api/deployment', (route) =>
    route.fulfill({ json: { mode: 'cloud', cloud: true } }),
  );
  await openProject(page);
  await page
    .getByRole('navigation', { name: 'Workspace' })
    .getByRole('button', { name: 'Export' })
    .click();
  const tabCount = await page.locator('.montage-tab-item').count();
  await page.getByLabel('New project', { exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Export' })).toBeVisible();
  await expect(page.locator('.montage-tab-item')).toHaveCount(tabCount + 1);
  await expect(page.locator('.montage-tab[aria-pressed="true"]')).toContainText('Untitled');
});

test('project tabs and per-project compositions keep independent timelines and shared media after reloading', async ({
  page,
}) => {
  await page.route('**/api/deployment', (r) => r.fulfill({ json: { mode: 'cloud', cloud: true } }));
  await page.setViewportSize({ width: 1440, height: 900 });
  await openProject(page);
  const compositions = page.getByRole('navigation', { name: 'Project compositions' });
  const rename = async (value: string) => {
    await page.locator('.montage-tab[aria-pressed="true"]').dblclick();
    const input = page.getByRole('textbox', {
      name: 'Project name',
      exact: true,
    });
    await input.fill(value);
    await input.press('Enter');
  };
  await rename('Projet A');
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a6QAAAABJRU5ErkJggg==',
    'base64',
  );
  await page
    .locator('.library-sidebar input[type=file]')
    .setInputFiles({ name: 'image.png', mimeType: 'image/png', buffer: png });
  await page.getByRole('button', { name: 'Add image.png', exact: true }).click();
  await page.getByRole('button', { name: 'New composition', exact: true }).click();
  await expect(page.locator('.montage-tab-item')).toHaveCount(1);
  await expect(page.locator('[data-block-id]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Add image.png', exact: true })).toBeVisible();
  await compositions.getByRole('button', { name: 'Composition 1', exact: true }).click();
  await expect(page.locator('[data-block-id]')).toHaveCount(1);
  await page.getByLabel('New project', { exact: true }).click();
  await expect(page.locator('.montage-tab-item')).toHaveCount(2);
  await expect(page.locator('[data-block-id]')).toHaveCount(0);
  await rename('Projet B');
  await expect(page.locator('[data-block-id]')).toHaveCount(0);
  await expect(page.locator('.montage-tab-item')).toHaveCount(2);
  await expect(
    compositions.getByRole('button', { name: 'Composition 2', exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole('navigation', { name: 'Workspace' })
    .getByRole('button', { name: 'Export' })
    .click();
  await expect(page.getByRole('heading', { name: 'Export' })).toBeVisible();
  await page.locator('.montage-tab').filter({ hasText: 'Projet A' }).click();
  await expect(page.getByRole('heading', { name: 'Export' })).toBeVisible();
  await expect(page.locator('.batch-page')).toContainText('Projet A');
  await page.locator('.montage-tab').filter({ hasText: 'Projet B' }).click();
  await expect(page.locator('.batch-page')).toContainText('Projet B');
  await page
    .getByRole('navigation', { name: 'Workspace' })
    .getByRole('button', { name: 'Studio' })
    .click();
  await expect(page.locator('.studio-workspace')).toBeVisible();
  await page.locator('.montage-tab').filter({ hasText: 'Projet A' }).click();
  await expect(page.locator('[data-block-id]')).toHaveCount(1);
  await page.reload();
  await page.locator('.project-card').filter({ hasText: 'Projet A' }).first().click();
  await expect(page.locator('[data-block-id]')).toHaveCount(1);
  await expect(
    compositions.getByRole('button', { name: 'Composition 2', exact: true }),
  ).toBeVisible();
  const img = page.locator('.media-preview img');
  await expect(img).toBeVisible();
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(1);
  await expect(
    page.locator('.library-compositions > summary').filter({ hasText: 'Source' }),
  ).toBeVisible();
  page.once('dialog', (dialog) => dialog.dismiss());
  await compositions.getByRole('button', { name: 'Composition 2', exact: true }).click();
  await page
    .getByRole('complementary', { name: 'Library' })
    .getByRole('button', { name: 'Delete selected assets · Drop to delete' })
    .click();
  await expect(
    compositions.getByRole('button', { name: 'Composition 2', exact: true }),
  ).toBeVisible();
  page.once('dialog', (dialog) => dialog.accept());
  await compositions.getByRole('button', { name: 'Composition 1', exact: true }).click();
  await page
    .getByRole('complementary', { name: 'Library' })
    .getByRole('button', { name: 'Delete selected assets · Drop to delete' })
    .click();
  await expect(
    compositions.getByRole('button', { name: 'Composition 1', exact: true }),
  ).toHaveCount(0);
  await expect(page.locator('[data-block-id]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Add image.png', exact: true })).toBeVisible();
  await expect(page.locator('.montage-tab-item')).toHaveCount(1);
  await page.reload();
  await page.locator('.project-card').filter({ hasText: 'Projet A' }).first().click();
  await expect(
    compositions.getByRole('button', { name: 'Composition 1', exact: true }),
  ).toHaveCount(0);
  page.once('dialog', (dialog) => dialog.accept());
  await compositions.getByRole('button', { name: 'Composition 2', exact: true }).click();
  await page
    .getByRole('complementary', { name: 'Library' })
    .getByRole('button', { name: 'Delete selected assets · Drop to delete' })
    .click();
  await expect(
    compositions.getByRole('button', { name: 'Composition 1', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add image.png', exact: true })).toBeVisible();
});
test('a composition can be dropped and moved to any track', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.route('**/api/templates', (route) =>
    route.fulfill({
      json: [
        {
          id: 'test',
          name: 'Test',
          folder: 'Dossier',
          duration: 10,
          fields: [],
        },
      ],
    }),
  );
  await openProject(page);
  await page.locator('.library-folder summary').filter({ hasText: 'Dossier' }).click();
  await page.getByRole('button', { name: 'Add track', exact: true }).click();
  await page.getByRole('button', { name: 'Add video track', exact: true }).click();
  const card = page.locator('[data-comp-id="test"]'),
    lane = page.locator('[data-drop-lane="2"][data-drop-track="video"]');
  await card.dragTo(lane, { targetPosition: { x: 10, y: 24 } });
  await expect(lane.locator('[data-block-id]')).toHaveCount(1);
  await lane.locator('[data-block-id]').focus();
  await page.keyboard.press('Alt+ArrowDown');
  await expect(
    page.locator('[data-drop-lane="1"][data-drop-track="video"] [data-block-id]'),
  ).toHaveCount(1);
});

test('Hermes connects automatically and the single add menu shares timeline track actions', async ({
  page,
}) => {
  let polls = 0;
  await page.route('**/api/hermes/studio', async (route) => {
    if (route.request().postDataJSON()?.action === 'disconnect') return route.fulfill({ json: {} });
    polls++;
    await route.fulfill(
      polls === 1
        ? { status: 503, json: { error: 'Temporary connection failure' } }
        : { json: { command: null } },
    );
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await openProject(page);
  await expect.poll(() => polls, { timeout: 10000 }).toBeGreaterThan(1);
  await expect(page.getByRole('button', { name: /Enable Hermes|Disable Hermes/ })).toHaveCount(0);
  const add = page.getByRole('button', { name: 'Add track', exact: true });
  await expect(add).toHaveCount(1);
  await add.click();
  const menu = page.locator('.timeline-context-menu:popover-open');
  await expect(menu.getByRole('button')).toHaveCount(2);
  await expect(menu.getByRole('button').first()).toHaveCSS('justify-content', 'flex-start');
  await expect
    .poll(async () => {
      const anchor = await add.boundingBox();
      const panel = await menu.boundingBox();
      return !!anchor && !!panel && Math.abs(panel.x - anchor.x) < 2 && panel.y > anchor.y;
    })
    .toBe(true);
  await page.screenshot({ path: '.cache/timeline-add-menu.png' });
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  const audio = page.locator('.universal-track[data-media-group="audio"]');
  const count = await audio.count();
  await add.click();
  await menu.getByRole('button', { name: 'Add audio track' }).click();
  await expect(audio).toHaveCount(count + 1);
  await expect(add).toBeFocused();
  await page.locator('.universal-ruler').click({ button: 'right' });
  await expect(menu.getByRole('button', { name: 'Add video track' })).toBeVisible();
  await page.keyboard.press('Escape');
});
