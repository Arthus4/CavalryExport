import { test, expect, type Page } from '@playwright/test';

async function fixture(page: Page) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/api/auth/session', (r) =>
    r.fulfill({
      json: { email: 'ui@example.test', owner: true, configured: true },
    }),
  );
  await page.route('**/api/deployment', (r) => r.fulfill({ json: { mode: 'cloud', cloud: true } }));
  await page.route('**/api/templates', (r) => r.fulfill({ json: [] }));
  await page.route('**/api/auth/profile', (r) =>
    r.fulfill({
      json: {
        email: 'ui@example.test',
        name: 'Design fixture',
        company: 'Cavalry',
        provider: '',
        model: '',
      },
    }),
  );
  await page.route('**/api/auth/accounts', (r) =>
    r.fulfill({
      json: {
        accounts: [
          {
            email: 'client@example.test',
            owner: false,
            status: 'active',
            sessions: 1,
          },
          {
            email: 'ui@example.test',
            owner: true,
            status: 'active',
            sessions: 1,
          },
        ],
      },
    }),
  );
}

test('shared headers, keyboard menu and account/admin layouts work in both themes and narrow screens', async ({
  page,
}) => {
  await fixture(page);
  await page.setViewportSize({ width: 1200, height: 800 });
  await page.goto('/?app=1');
  const trigger = page.getByLabel('Settings', { exact: true });
  await trigger.focus();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitem', { name: 'Light mode' })).toBeFocused();
  await page.keyboard.press('End');
  await expect(page.getByRole('menuitem', { name: 'Sign out' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await expect(page.getByRole('menu')).toBeHidden();
  await trigger.click();
  await page.getByRole('heading', { name: 'Start creating' }).click();
  await expect(page.getByRole('menu')).toBeHidden();
  for (const theme of ['dark', 'light']) {
    if (theme === 'light') {
      await page.getByLabel('Settings', { exact: true }).click();
      await page.getByRole('menuitem', { name: 'Light mode' }).click();
    }
    const homeHeader = await page.locator('.ui-header').boundingBox();
    await trigger.click();
    await page.getByRole('menuitem', { name: 'My account' }).click();
    await page
      .locator('.account-profile-row')
      .filter({ has: page.getByText('Name', { exact: true }) })
      .getByRole('button', { name: 'Edit', exact: true })
      .click();
    await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Design fixture');
    expect(await page.locator('.ui-header').boundingBox()).toEqual(homeHeader);
    await page.screenshot({
      path: '.cache/ui-account-' + theme + '.png',
      fullPage: true,
    });
    for (const width of [320, 768, 1920]) {
      await page.setViewportSize({ width, height: 800 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
      if (width === 320)
        await expect(page.getByLabel('Name', { exact: true })).toHaveCSS('font-size', '16px');
      await page.screenshot({
        path: '.cache/ui-account-' + width + '-' + theme + '.png',
        fullPage: true,
      });
    }
    await page.getByRole('button', { name: 'Back to workspace' }).click();
    await page.setViewportSize({ width: 1200, height: 800 });
    await trigger.click();
    await page.getByRole('menuitem', { name: 'Administration' }).click();
    await expect(page.getByRole('heading', { name: 'Clients', exact: true })).toBeVisible();
    expect(await page.locator('.ui-header').boundingBox()).toEqual(homeHeader);
    await page.screenshot({
      path: '.cache/ui-admin-' + theme + '.png',
      fullPage: true,
    });
    await page.getByRole('button', { name: 'Manage client@example.test' }).click();
    await expect(
      page.getByRole('navigation', { name: 'Client sections' }).getByRole('button'),
    ).toHaveText(['Templates', 'Assistants', 'Access']);
    await expect(page.getByRole('region', { name: 'Templates' })).toContainText(
      'Internal backgrounds',
    );
    await expect(page.getByText('Teams & requests', { exact: true })).toHaveCount(0);
    await page
      .getByRole('navigation', { name: 'Administration navigation' })
      .getByRole('button', { name: 'Clients' })
      .click();
    await page.getByRole('button', { name: 'Invite client', exact: true }).click();
    await expect(page.getByLabel('Client email', { exact: true })).toBeFocused();
    await page.setViewportSize({ width: 320, height: 650 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.screenshot({
      path: '.cache/ui-admin-mobile-' + theme + '.png',
      fullPage: true,
    });
    await page.getByRole('button', { name: 'Home', exact: true }).click();
    await page.setViewportSize({ width: 1200, height: 800 });
  }
});

test('minimal credentials retain accessible names and round gaps; notifications float above the page without moving fields', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/api/auth/session', (r) =>
    r.fulfill({ json: { email: null, configured: true } }),
  );
  await page.setViewportSize({ width: 520, height: 620 });
  await page.goto('/?app=1');
  const email = page.getByLabel('Email address'),
    password = page.getByLabel('Password', { exact: true });
  await expect(email).toBeVisible();
  await expect(password).toBeVisible();
  const e = await email.boundingBox(),
    p = await password.boundingBox();
  expect(p!.y - e!.y - e!.height).toBe(10);
  const before = await page.locator('.login-card').boundingBox();
  await page.evaluate(() => window.dispatchEvent(new Event('auth-expired')));
  const notice = page.getByRole('alert');
  await expect(notice).toContainText('Your session expired');
  expect(await page.locator('.login-card').boundingBox()).toEqual(before);
  for (const theme of ['dark', 'light']) {
    await page.evaluate((theme) => (document.documentElement.dataset.theme = theme), theme);
    const box = await notice.boundingBox();
    expect(Math.abs(box!.x - (520 - box!.width) / 2)).toBeLessThan(1);
    expect(620 - box!.y - box!.height).toBe(20);
    await page.screenshot({ path: '.cache/ui-login-alert-' + theme + '.png' });
  }
  await page.getByRole('button', { name: 'Dismiss notification' }).click();
  await expect(notice).toHaveCount(0);
});

test('dialog errors remain dismissible above a modal', async ({ page }) => {
  await fixture(page);
  await page.goto('/?app=1');
  await page.getByRole('button', { name: 'New project', exact: true }).click();
  await page.locator('.library-sidebar input[type="file"]').setInputFiles({
    name: 'invalid.cv',
    mimeType: 'application/json',
    buffer: Buffer.from('{}'),
  });
  await expect(page.getByRole('dialog', { name: 'Import template' })).toBeVisible();
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('Invalid Cavalry');
  const box = await alert.boundingBox();
  expect(page.viewportSize()!.height - box!.y - box!.height).toBe(20);
  await page.getByRole('button', { name: 'Dismiss notification' }).click({ timeout: 5000 });
  await expect(alert).toHaveCount(0);
});

test('project export is named and fits narrow screens', async ({ page }) => {
  await fixture(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/?app=1');
  await page.getByRole('button', { name: 'New project', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Editing studio' })).toBeVisible();
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const dialog = page.getByRole('region', { name: 'Project export', exact: true });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Export project' })).toBeVisible();
  await dialog.getByLabel('File format 1').selectOption('mov');
  await dialog.getByRole('button', { name: 'Format settings 1' }).click();
  await expect(dialog.getByText('ProRes 4444 · alpha')).toBeVisible();
  await expect(dialog.getByLabel('Aspect ratio 1')).toHaveValue('landscape');
  await dialog.getByRole('button', { name: 'Add export configuration' }).click();
  await expect(dialog.getByLabel('File format 2')).toBeVisible();
  for (const width of [1280, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(dialog).toBeVisible();
    const box = await dialog.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.width + box!.x).toBeLessThanOrEqual(width);
    expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.screenshot({ path: '.cache/ui-export-' + width + '.png' });
  }
  await page.locator('.editor-topbar .projects-back').click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Start creating' })).toBeVisible();
});
