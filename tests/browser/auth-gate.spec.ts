import { test, expect } from '@playwright/test';

test('unavailable companion uses the shared header and separated recovery actions', async ({
  page,
}) => {
  await page.addInitScript(() => sessionStorage.setItem('cavalry-local-workspace', 'true'));
  await page.route('http://127.0.0.1:47831/**', (r) => r.abort());
  await page.setViewportSize({ width: 680, height: 480 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Companion unavailable' })).toBeVisible();
  expect(await page.locator('.cavalry-brand-mark').boundingBox()).toMatchObject({
    x: 16,
    y: 16,
    width: 32,
    height: 32,
  });
  const message = await page.locator('.login-heading').boundingBox(),
    actions = await page.locator('.login-actions').boundingBox();
  expect(actions!.y - message!.y - message!.height).toBe(20);
  await page.screenshot({ path: '.cache/desktop-unavailable.png' });
});

test('minimal login keeps equal margins and supports credential edits and activation', async ({
  page,
}) => {
  await page.route('**/api/auth/session', (r) =>
    r.fulfill({ json: { email: null, owner: false, configured: true } }),
  );
  await page.setViewportSize({ width: 1100, height: 760 });
  await page.goto('/');
  const email = page.getByLabel('Email address'),
    password = page.getByLabel('Password', { exact: true });
  await expect(email).toBeVisible();
  await expect(password).toBeVisible();
  for (const theme of ['dark', 'light']) {
    await page.evaluate((theme) => {
      localStorage.setItem('cavalry.theme', theme);
    }, theme);
    await page.reload();
    const geometry = await page.locator('.login-card').evaluate((el) => {
      const card = el.getBoundingClientRect(),
        brand = document.querySelector('.login-wordmark')!.getBoundingClientRect();
      return {
        left: card.left,
        right: innerWidth - card.right,
        brandLeft: brand.left,
      };
    });
    expect(geometry.left).toBe(geometry.right);
    expect(geometry.brandLeft).toBe(16);
    await page.screenshot({ path: '.cache/login-' + theme + '.png' });
  }
  await page.setViewportSize({ width: 320, height: 568 });
  await page.screenshot({ path: '.cache/login-mobile.png' });
  expect(await page.locator('body').evaluate((el) => el.scrollWidth <= innerWidth)).toBe(true);
  await email.fill('member@example.test');
  await password.fill('a-test-passphrase');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByLabel('Security code')).toBeFocused();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(email).toHaveValue('member@example.test');
  await expect(password).toHaveValue('a-test-passphrase');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.screenshot({ path: '.cache/login-security.png' });
  await page.route('**/api/auth/setup', (r) =>
    r.fulfill({
      json: {
        email: 'new@example.test',
        secret: 'TEST-ONLY',
        qr: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"/>',
      },
    }),
  );
  await page.goto('/?activation-test#activate=fixture');
  await expect(email).toHaveValue('new@example.test');
  await expect(email).toHaveAttribute('readonly', '');
  await password.fill('new-test-passphrase');
  await page.getByLabel('Confirm password').fill('different-password');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Passwords do not match');
  await page.getByLabel('Confirm password').fill('new-test-passphrase');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByAltText('Scan with your authenticator app')).toBeVisible();
  await page.route('**/api/auth/activate', (r) =>
    r.fulfill({ status: 400, json: { error: 'Test activation rejected' } }),
  );
  const request = page.waitForRequest('**/api/auth/activate');
  await page.getByLabel('Security code').fill('123456');
  expect((await request).postDataJSON()).toMatchObject({
    email: 'new@example.test',
    password: 'new-test-passphrase',
    token: 'fixture',
    code: '123456',
  });
});

test('signed-out visitors stay on login without loading the workspace', async ({ page }) => {
  const catalogRequests: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/api/templates') catalogRequests.push(request.url());
  });
  await page.route('**/api/auth/session', (route) =>
    route.fulfill({ json: { email: null, owner: false, configured: true } }),
  );
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible();
  await expect(page.locator('.workspace-page')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /without an account/i })).toHaveCount(0);
  expect(catalogRequests).toEqual([]);
});

test('a failed session check never opens local guest editing', async ({ page }) => {
  await page.route('**/api/auth/session', (route) =>
    route.fulfill({ status: 503, json: { error: 'Unavailable' } }),
  );
  await page.goto('/');
  await expect(page.getByRole('alert')).toContainText('server is unavailable');
  await expect(page.getByLabel('Email address')).toBeVisible();
  await expect(page.locator('.workspace-page')).toHaveCount(0);
});

test('login groups credentials before security and expiry clears the password', async ({
  page,
}) => {
  await page.route('**/api/auth/session', (route) =>
    route.fulfill({ json: { email: null, owner: false, configured: true } }),
  );
  await page.route('**/api/templates', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/auth/verify', (route) =>
    route.fulfill({ json: { email: 'member@example.test', owner: false } }),
  );
  await page.goto('/');
  await page.getByLabel('Email address').fill('member@example.test');
  const password = page.getByLabel('Password', { exact: true });
  await password.fill('a-test-passphrase');
  await page.getByRole('button', { name: 'Show password', exact: true }).click();
  await expect(password).toHaveAttribute('type', 'text');
  await page.getByRole('button', { name: 'Hide password', exact: true }).click();
  await expect(password).toHaveAttribute('type', 'password');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.locator('.workspace-page')).toHaveCount(0);
  const verification = page.waitForRequest('**/api/auth/verify');
  await page.getByLabel('Security code', { exact: true }).fill('123456');
  expect((await verification).postDataJSON()).toMatchObject({
    email: 'member@example.test',
    password: 'a-test-passphrase',
    code: '123456',
  });
  await expect(page.locator('.workspace-page')).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event('auth-expired')));
  await expect(page.getByLabel('Email address')).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('session expired');
  await expect(page.getByLabel('Password', { exact: true })).toHaveValue('');
  await expect(page.locator('.workspace-page')).toHaveCount(0);
});

test('complete codes submit once; failures allow correction and formatted paste', async ({
  page,
}) => {
  const codes: string[] = [];
  let finishVerification: (() => void) | undefined;
  await page.route('**/api/auth/session', (route) =>
    route.fulfill({ json: { email: null, owner: false, configured: true } }),
  );
  await page.route('**/api/auth/verify', async (route) => {
    codes.push(route.request().postDataJSON().code);
    if (codes.length === 1)
      await new Promise<void>((resolve) => {
        finishVerification = resolve;
      });
    await route.fulfill({
      status: 400,
      json: { error: 'Invalid code. Try again.' },
    });
  });
  await page.goto('/');
  await page.getByLabel('Email address').fill('member@example.test');
  await page.getByLabel('Password', { exact: true }).fill('a-test-passphrase');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  const code = page.getByLabel('Security code', { exact: true });
  await expect(page.locator('.security-code-slots>span')).toHaveCount(6);
  await expect(page.getByText('Your code is verified automatically when complete.')).toHaveCount(0);
  await code.pressSequentially('12345');
  expect(codes).toEqual([]);
  await expect(page.locator('.security-code-slots')).toHaveText('12345');
  await code.press('6');
  await expect(code).toBeDisabled();
  await expect(code).toHaveCSS('opacity', '0');
  await expect(page.locator('.security-code-slots')).toHaveText('123456');
  await expect.poll(() => !!finishVerification).toBe(true);
  finishVerification!();
  await expect(page.getByRole('alert')).toContainText('Invalid code');
  await expect(code).toBeEnabled();
  await code.press('Tab');
  expect(codes).toEqual(['123456']);
  await code.evaluate((input) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text', '654 321');
    input.dispatchEvent(
      new ClipboardEvent('paste', {
        clipboardData,
        bubbles: true,
        cancelable: true,
      }),
    );
  });
  await expect.poll(() => codes).toEqual(['123456', '654321']);
  await expect(code).toBeEnabled();
  // A failed automatic attempt never loops, but explicit retries remain possible.
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect.poll(() => codes).toEqual(['123456', '654321', '654321']);
});
