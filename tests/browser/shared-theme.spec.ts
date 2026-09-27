import { test, expect, type Page } from '@playwright/test';
import { loginPage } from '../../desktop/login-page.mjs';

test('offline companion sign-in uses the shared neutral palette and Cavalry Export name', async ({
  page,
}) => {
  await page.setViewportSize({ width: 420, height: 600 });
  await page.goto(loginPage('http://127.0.0.1:5173'));
  await expect(page.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible();
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(17, 17, 17)');
  const signIn = page.getByRole('link', { name: 'Sign in', exact: true });
  await expect(signIn).toHaveCSS('background-color', 'rgb(167, 241, 117)');
  await expect(signIn).toHaveCSS('color', 'rgb(24, 35, 17)');
  await page.screenshot({ path: '.cache/companion-sign-in.png' });
  for (const options of [
    {},
    { loading: true },
    { code: 'ABC123' },
    { error: 'Your session expired. Sign in again to reconnect.' },
  ]) {
    await page.goto(loginPage('http://127.0.0.1:5173', options));
    const mark = await page.locator('.cavalry-brand-mark').boundingBox();
    expect(mark).toMatchObject({ x: 16, y: 16, width: 32, height: 32 });
    await expect(page.locator('.cavalry-brand-name')).toHaveCount(0);
    if ('error' in options) {
      await expect(page.getByRole('alert')).toBeVisible();
      const alert = await page.getByRole('alert').boundingBox();
      expect(alert!.y + alert!.height).toBe(580);
      expect(alert!.x).toBe(20);
      expect(alert!.width).toBe(380);
      await page.screenshot({ path: '.cache/companion-session-expired.png' });
    }
  }
});

test('companion React startup keeps the same top-left logo position', async ({ browser }) => {
  const context = await browser.newContext({
      userAgent: 'Electron/fixture',
      viewport: { width: 420, height: 600 },
    }),
    page = await context.newPage();
  await page.route('**/api/auth/session', (r) =>
    r.fulfill({
      json: { email: 'fixture@example.test', owner: false, configured: true },
    }),
  );
  await page.route('**/api/deployment', (r) =>
    r.fulfill({ json: { error: 'Fixture startup not ready' }, status: 503 }),
  );
  await page.goto('/?app=1');
  const mark = page.locator('.desktop-loading .cavalry-brand-mark');
  await expect(mark).toBeVisible();
  expect(await mark.boundingBox()).toMatchObject({
    x: 16,
    y: 16,
    width: 32,
    height: 32,
  });
  await expect(page.locator('.desktop-loading .cavalry-brand-name')).toHaveCount(0);
  const spinnerElement = page.locator('.desktop-spinner');
  await expect(spinnerElement).toHaveCSS('width', '128px');
  await expect(spinnerElement).toHaveCSS('height', '128px');
  const spinner = await spinnerElement.boundingBox();
  expect(spinner!.x + spinner!.width / 2).toBeCloseTo(210, 3);
  await expect(page.locator('.desktop-loading')).toHaveCSS('text-align', 'center');
  await page.screenshot({ path: '.cache/companion-startup.png' });
  await context.close();
});

test('web app and companion share theme tokens and the companion remembers its theme', async ({
  page,
  context,
}) => {
  async function setup(target: Page, companion: boolean) {
    await target.emulateMedia({ reducedMotion: 'reduce' });
    await target.route('http://127.0.0.1:47831/**', (r) => r.abort());
    await target.route('**/api/auth/session', (r) =>
      r.fulfill({
        json: { email: 'fixture@example.test', owner: false, configured: true },
      }),
    );
    await target.route('**/api/deployment', (r) =>
      r.fulfill({
        json: companion
          ? { mode: 'cloud', cloud: true, companion: true }
          : { mode: 'cloud', cloud: true },
      }),
    );
    await target.route('**/api/templates', (r) => r.fulfill({ json: [] }));
    await target.route('**/api/projects', (r) => r.fulfill({ json: { projects: [] } }));
    await target.route('**/api/desktop-links', (r) =>
      r.fulfill({ json: { devices: [], iceServers: [] } }),
    );
    await target.route('**/api/desktop-shell/sync', (r) =>
      r.fulfill({ json: { folder: 'Fixture folder', status: 'synced', files: 0 } }),
    );
    await target.route('**/api/exports', (r) =>
      r.fulfill({ json: { jobs: [], deliveryUnavailable: false } }),
    );
  }
  await setup(page, false);
  await page.setViewportSize({ width: 1100, height: 720 });
  await page.goto('/?app=1');
  await expect(page.getByRole('heading', { name: 'Start creating' })).toBeVisible();
  const companion = await context.newPage();
  await setup(companion, true);
  await companion.setViewportSize({ width: 420, height: 600 });
  await companion.goto('/?app=1');
  await companion.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(companion.getByRole('button', { name: 'Open Studio' })).toBeVisible();
  await expect(companion.locator('html')).toHaveAttribute('data-theme', 'dark');
  const palette = () => {
    const style = getComputedStyle(document.documentElement);
    return [
      '--color-background',
      '--color-text',
      '--color-surface',
      '--page-padding',
      '--section-gap',
      '--radius-panel',
    ].map((key) => style.getPropertyValue(key));
  };
  expect(await companion.evaluate(palette)).toEqual(await page.evaluate(palette));
  await companion.getByRole('button', { name: 'Switch to light theme' }).click();
  await expect(companion.locator('html')).toHaveAttribute('data-theme', 'light');
  await companion.reload();
  await expect(companion.locator('html')).toHaveAttribute('data-theme', 'light');
  await companion.close();
});
