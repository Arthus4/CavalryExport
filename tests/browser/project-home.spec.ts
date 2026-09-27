import { test, expect } from '@playwright/test';

test('project list supports search, themes, narrow screens and keyboard opening', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const blank = {
    revision: 'fixture',
    resolution: 'landscape',
    motionBlocks: [],
    overlayBlocks: [],
    audioBlocks: [],
    videoMediaBlocks: [],
    sources: [],
    compFields: {},
    trackNames: [],
  };
  const projects = [
    {
      ...blank,
      id: '11111111-1111-4111-8111-111111111111',
      name: 'Studio launch',
      updatedAt: Date.now(),
    },
    {
      ...blank,
      id: '22222222-2222-4222-8222-222222222222',
      name: 'Brand campaign',
      updatedAt: Date.now() - 86400000,
      outputFormat: 'portrait',
      motionBlocks: [{ startTime: 10, duration: 62 }],
    },
    {
      ...blank,
      id: '33333333-3333-4333-8333-333333333333',
      name: 'Interview — a very long project name that should remain readable without widening the workspace',
      updatedAt: Date.now() - 172800000,
      resolution: 'square',
    },
  ];
  await page.route('http://127.0.0.1:47831/**', (r) => r.abort());
  await page.route('**/api/auth/session', (r) =>
    r.fulfill({
      json: { email: 'fixture@example.test', owner: false, configured: true },
    }),
  );
  await page.route('**/api/deployment', (r) => r.fulfill({ json: { mode: 'cloud', cloud: true } }));
  await page.route('**/api/templates', (r) => r.fulfill({ json: [] }));
  await page.route('**/api/projects', (r) => r.fulfill({ json: { projects } }));
  await page.route('**/api/projects/*', (r) => r.fulfill({ json: projects[0] }));
  await page.route('**/api/desktop-links', (r) =>
    r.fulfill({ json: { devices: [], iceServers: [] } }),
  );
  await page.setViewportSize({ width: 1200, height: 760 });
  await page.goto('/?app=1');
  const rows = page.locator('.project-card'),
    search = page.getByRole('searchbox', { name: 'Search projects' });
  await expect(rows).toHaveCount(3);
  const navigation = page.getByRole('navigation', { name: 'Workspace' });
  await expect(navigation.getByRole('button')).toHaveText(['', 'Studio', 'Batch']);
  const indicator = navigation.locator('.home-navigation-indicator');
  const topbar = page.locator('.editor-topbar');
  await expect(topbar.getByRole('navigation', { name: 'Workspace' })).toHaveCount(1);
  await expect(topbar.locator('.save-state')).toHaveCount(0);
  await expect(topbar.getByRole('button', { name: 'Export', exact: true })).toHaveCount(0);
  const topbarTrash = topbar.getByRole('button', { name: 'Trash' });
  const topbarTrashBox = (await topbarTrash.boundingBox())!;
  const settingsBox = (await topbar.getByLabel('Settings', { exact: true }).boundingBox())!;
  expect(topbarTrashBox.x + topbarTrashBox.width).toBeLessThan(settingsBox.x);
  const navigationBox = (await navigation.boundingBox())!;
  const projectTabsBox = (await topbar.locator('.project-navigation').boundingBox())!;
  expect(projectTabsBox.x - navigationBox.x - navigationBox.width).toBe(12);
  const studioTab = navigation.getByRole('button', { name: 'Studio' });
  const homeTab = navigation.getByRole('button', { name: 'Home' });
  const homeBox = (await homeTab.boundingBox())!;
  const navBox = (await navigation.boundingBox())!;
  expect(Math.abs(homeBox.y + homeBox.height / 2 - navBox.y - navBox.height / 2)).toBeLessThan(2);
  expect(navBox.height).toBeLessThanOrEqual(36);
  await expect(homeTab).toHaveAttribute('aria-current', 'page');
  await expect(indicator).toHaveCSS('opacity', '1');
  await expect(indicator).toHaveCSS('transition-duration', '0s');
  await page.waitForTimeout(300);
  await studioTab.hover();
  await navigation.getByRole('button', { name: 'Batch' }).hover();
  await expect
    .poll(async () =>
      Math.abs((await indicator.boundingBox())!.x - (await homeTab.boundingBox())!.x),
    )
    .toBeLessThan(2);
  expect(await indicator.evaluate((element) => element.getAnimations().length)).toBe(0);
  await page.mouse.move(0, 0);
  await expect(indicator).toHaveCSS('opacity', '1');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(indicator).toHaveCSS('transition-duration', '0.15s');
  await studioTab.hover();
  expect(await indicator.evaluate((element) => element.getAnimations().length)).toBe(0);
  await page.mouse.move(0, 0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await studioTab.hover();
  await page.waitForTimeout(220);
  await expect(homeTab).toHaveAttribute('aria-current', 'page');
  await topbarTrash.click();
  await expect(topbarTrash).toHaveAttribute('aria-current', 'page');
  await homeTab.click();
  await expect(page.getByRole('region', { name: 'Recent cloud files' })).toBeVisible();
  await page.getByRole('button', { name: 'Open Cloud' }).click();
  await expect(page.getByRole('heading', { name: 'Cloud', exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Cloud files' })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await homeTab.click();
  await navigation.getByRole('button', { name: 'Batch' }).click();
  await expect(page.getByRole('heading', { name: 'Batch variants' })).toBeVisible();
  await page.getByLabel('File format 1').selectOption('mov');
  await expect(page.getByLabel('File format 1')).toHaveValue('mov');
  await page.getByRole('button', { name: 'Render settings 1' }).click();
  await expect(page.getByRole('button', { name: 'Landscape 16:9 for render 1' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.locator('.batch-detail-row')).toBeVisible();
  await page.locator('.batch-row-status').click();
  await page.getByRole('button', { name: 'Add render', exact: true }).click();
  await expect(page.getByLabel('File format 2')).toBeVisible();
  await page.setViewportSize({ width: 375, height: 812 });
  expect(
    await page
      .locator('.batch-page')
      .evaluate((element) => element.scrollWidth <= element.clientWidth),
  ).toBe(true);
  await page.setViewportSize({ width: 1200, height: 760 });
  await expect(page.getByRole('region', { name: 'Project export' })).toBeHidden();
  await expect(page.getByRole('navigation', { name: 'Export mode' })).toHaveCount(0);
  await expect(page.getByRole('navigation', { name: 'Workspace' }).getByRole('button')).toHaveText([
    '',
    'Studio',
    'Batch',
  ]);
  await expect(
    page.getByRole('navigation', { name: 'Workspace' }).getByRole('button', { name: 'Batch' }),
  ).toHaveAttribute('aria-current', 'page');
  const batchNavigation = page.getByRole('navigation', { name: 'Workspace' });
  await expect(batchNavigation).toHaveAttribute('data-ready', 'true');
  await expect(batchNavigation).toHaveAttribute('data-armed', 'true');
  const batchTrack = (await batchNavigation.locator('.home-navigation-track').boundingBox())!;
  const movingIndicator = (await batchNavigation
    .locator('.home-navigation-indicator')
    .boundingBox())!;
  expect(movingIndicator.x).toBeGreaterThanOrEqual(batchTrack.x - 2);
  expect(movingIndicator.x + movingIndicator.width).toBeLessThanOrEqual(
    batchTrack.x + batchTrack.width + 2,
  );
  await expect
    .poll(async () =>
      Math.abs(
        (await batchNavigation.locator('.home-navigation-indicator').boundingBox())!.x -
          (await batchNavigation.getByRole('button', { name: 'Batch' }).boundingBox())!.x,
      ),
    )
    .toBeLessThan(2);
  await page.locator('.editor-topbar .projects-back').click();
  await expect(page.getByRole('region', { name: 'Recent cloud files' })).toBeVisible();
  await topbarTrash.click();
  await expect(page.getByRole('region', { name: 'Recent cloud files' })).toHaveCount(0);
  await topbar.locator('.projects-back').click();
  await expect(page.getByRole('region', { name: 'Recent cloud files' })).toBeVisible();
  await expect(rows.first()).toHaveAccessibleName('Select Studio launch');
  await expect(rows.nth(1)).toContainText('1:12');
  await expect(page.locator('.home-project-columns')).not.toContainText('Format');
  await expect(
    page.getByRole('region', { name: 'Projects' }).getByRole('button', { name: 'View all' }),
  ).toBeVisible();
  await search.fill(' STUDIO ');
  await expect(rows).toHaveCount(1);
  await search.fill('no such project');
  await expect(page.getByRole('heading', { name: 'No matching projects' })).toBeVisible();
  await page.getByRole('button', { name: 'Clear search' }).click();
  await expect(rows).toHaveCount(3);
  for (const theme of ['dark', 'light']) {
    if (theme === 'light') {
      await page.getByLabel('Settings', { exact: true }).click();
      await page.getByRole('menuitem', { name: 'Light mode' }).click();
    }
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await expect(page.locator('body')).toHaveCSS('color-scheme', theme);
    await page.screenshot({ path: '.cache/projects-' + theme + '.png' });
  }
  await page.setViewportSize({ width: 375, height: 812 });
  expect(
    await page.locator('.projects-home').evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true);
  for (const row of await rows.all())
    expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await page.screenshot({ path: '.cache/projects-mobile.png', fullPage: true });
  await page.setViewportSize({ width: 1200, height: 760 });
  const projectColumns = page.locator('.home-project-columns > span');
  await expect(projectColumns).toHaveCount(4);
  const headerBox = (await page
    .getByRole('checkbox', { name: 'Select all visible projects' })
    .boundingBox())!;
  const nameColumn = (await projectColumns.nth(1).boundingBox())!;
  expect(headerBox.x + headerBox.width).toBeLessThan(nameColumn.x);
  await page.getByRole('checkbox', { name: 'Select all visible projects' }).check();
  await expect(page.getByRole('button', { name: 'Move 3 to Trash' })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'Select Studio launch' })).toBeChecked();
  const projectHeaderBox = (await page
    .getByRole('checkbox', { name: 'Select all visible projects' })
    .boundingBox())!;
  const projectRowBox = (await page
    .getByRole('checkbox', { name: 'Select Studio launch' })
    .boundingBox())!;
  expect(Math.abs(projectHeaderBox.x - projectRowBox.x)).toBeLessThan(2);
  const projectTableBox = (await page.locator('.home-project-table').boundingBox())!;
  expect(projectRowBox.x - projectTableBox.x).toBeLessThan(32);
  await page.getByRole('checkbox', { name: 'Select all visible projects' }).uncheck();
  await page.getByRole('checkbox', { name: 'Select Brand campaign' }).check();
  await page.getByRole('checkbox', { name: /Select Interview/ }).check();
  await page.getByRole('button', { name: 'Move 2 to Trash' }).click();
  await expect(page.getByRole('dialog', { name: 'Move to Trash?' })).toContainText(
    '2 projects selected',
  );
  await page
    .getByRole('dialog', { name: 'Move to Trash?' })
    .getByRole('button', { name: 'Cancel' })
    .click();
  await expect(rows).toHaveCount(3);
  await page.getByRole('button', { name: 'Move 2 to Trash' }).click();
  await page
    .getByRole('dialog', { name: 'Move to Trash?' })
    .getByRole('button', { name: 'Move to Trash' })
    .click();
  await expect(rows).toHaveCount(1);
  await page.getByRole('button', { name: 'Select Studio launch' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.workspace-page > .projects-home')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Editing studio' })).toBeVisible();
  const motionSpacing = await page
    .getByRole('complementary', { name: 'Library' })
    .locator('.library-root > summary')
    .evaluate((summary) => {
      const top = summary
        .closest('.library-sidebar')!
        .querySelector('.library-project-assets')!
        .getBoundingClientRect().bottom;
      const label = summary.querySelector('span')!.getBoundingClientRect();
      return {
        top: (label.top + label.bottom) / 2 - top,
        bottom: summary.getBoundingClientRect().bottom - (label.top + label.bottom) / 2,
        border: getComputedStyle(summary).borderBottomWidth,
      };
    });
  expect(motionSpacing.border).toBe('1px');
  expect(Math.abs(motionSpacing.top - motionSpacing.bottom)).toBeLessThan(3);
  await expect(page.getByRole('button', { name: 'Studio launch', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.locator('.editor-topbar .export-primary').click();
  await expect(page.getByRole('region', { name: 'Project export' })).toBeVisible();
  await page
    .getByRole('navigation', { name: 'Workspace' })
    .getByRole('button', { name: 'Batch' })
    .click();
  await expect(page.getByRole('heading', { name: 'Batch variants' })).toBeVisible();
  await expect(page.getByLabel('Source 1', { exact: true })).toContainText('Composition 1');
  await expect(page.getByRole('button', { name: 'Export', exact: true })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Project export' })).toBeHidden();
  const studioNavigation = page.getByRole('navigation', { name: 'Workspace' });
  await expect(studioNavigation.getByRole('button')).toHaveText(['', 'Studio', 'Batch']);
  await studioNavigation.getByRole('button', { name: 'Home' }).click();
  await expect(page.getByRole('region', { name: 'Recent cloud files' })).toBeVisible();
});

test('cloud media selection uses the shared Trash view', async ({ page }) => {
  const files = [1, 2].map((n) => ({
    id: `${n}1111111-1111-4111-8111-111111111111`,
    projectId: '33333333-3333-4333-8333-333333333333',
    name: `media-${n}.png`,
    kind: 'media',
    size: 100,
    sha256: 'a'.repeat(64),
    url: `/api/projects/33333333-3333-4333-8333-333333333333/assets/${n}`,
    trashedAt: null as number | null,
    createdAt: Date.now() - n,
  }));
  await page.route('**/api/auth/session', (route) =>
    route.fulfill({ json: { email: 'fixture@example.test', configured: true } }),
  );
  await page.route('**/api/deployment', (route) =>
    route.fulfill({ json: { mode: 'cloud', cloud: true } }),
  );
  await page.route('**/api/templates', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/projects', (route) => route.fulfill({ json: { projects: [] } }));
  await page.route('**/api/projects/trash', (route) => route.fulfill({ json: { projects: [] } }));
  await page.route('**/api/desktop-links', (route) =>
    route.fulfill({ json: { devices: [], iceServers: [] } }),
  );
  await page.route('**/api/cloud/files', (route) =>
    route.fulfill({
      json: {
        files,
        projects: [{ id: files[0].projectId, name: 'Example' }],
        limits: { maxFile: 1000, maxBytes: 10000 },
        usage: { mediaBytes: 200, renderBytes: 0 },
      },
    }),
  );
  await page.route('**/api/cloud/files/media/*', (route) => {
    const file = files.find((item) => route.request().url().endsWith(item.id))!;
    file.trashedAt = route.request().method() === 'DELETE' ? Date.now() : null;
    return route.fulfill({ json: { ok: true } });
  });
  await page.goto('/?app=1');
  const recent = page.getByRole('region', { name: 'Recent cloud files' });
  const cloudColumns = recent.locator('.cloud-file-table th');
  const projectColumn = (await cloudColumns.nth(2).boundingBox())!;
  const sizeColumn = (await cloudColumns.nth(3).boundingBox())!;
  expect(sizeColumn.x - projectColumn.x).toBeLessThan(100);
  const cloudHeader = (await recent
    .getByRole('checkbox', { name: 'Select cloud files to delete' })
    .boundingBox())!;
  const nameColumn = (await cloudColumns.nth(1).boundingBox())!;
  expect(cloudHeader.x + cloudHeader.width).toBeLessThan(nameColumn.x);
  const cloudTrash = recent.getByRole('button', { name: 'Move media-1.png to Trash' });
  await recent.getByRole('row', { name: /media-1.png/ }).hover();
  await expect(cloudTrash).toHaveCSS('opacity', '1');
  const cloudTrashBox = (await cloudTrash.boundingBox())!;
  expect(
    Math.abs(cloudHeader.x + cloudHeader.width / 2 - cloudTrashBox.x - cloudTrashBox.width / 2),
  ).toBeLessThan(2);
  await expect(recent.getByRole('link', { name: 'Download media-1.png' })).toBeVisible();
  await recent.getByRole('checkbox', { name: 'Select cloud files to delete' }).check();
  await expect(recent.getByRole('button', { name: 'Move media-1.png to Trash' })).toHaveCount(0);
  await expect(recent.getByRole('button', { name: 'Move 2 to Trash' })).toHaveCount(0);
  const cloudHeaderBox = (await recent
    .getByRole('checkbox', { name: 'Select cloud files to delete' })
    .boundingBox())!;
  const cloudRowBox = (await recent
    .getByRole('checkbox', { name: 'Select media-1.png' })
    .boundingBox())!;
  expect(Math.abs(cloudHeaderBox.x - cloudRowBox.x)).toBeLessThan(2);
  const cloudTableBox = (await recent.locator('.cloud-file-table').boundingBox())!;
  expect(cloudRowBox.x - cloudTableBox.x).toBeLessThan(32);
  await recent.getByRole('checkbox', { name: 'Select media-1.png' }).check();
  await recent.getByRole('checkbox', { name: 'Select media-2.png' }).check();
  page.once('dialog', (dialog) => dialog.accept());
  await recent.getByRole('button', { name: 'Move 2 to Trash' }).click();
  await page.locator('.editor-topbar').getByRole('button', { name: 'Trash' }).click();
  await expect(page.getByRole('button', { name: 'Restore' })).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Delete all' })).toBeVisible();
  await page.getByRole('button', { name: 'Restore' }).first().click();
  await page.locator('.editor-topbar .projects-back').click();
  await page
    .getByRole('region', { name: 'Recent cloud files' })
    .getByRole('button', { name: 'View all' })
    .click();
  await page.getByRole('checkbox', { name: 'Select cloud files to delete' }).check();
  await expect(page.getByRole('checkbox', { name: 'Select media-1.png' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Move media-1.png to Trash' })).toHaveCount(0);
});
