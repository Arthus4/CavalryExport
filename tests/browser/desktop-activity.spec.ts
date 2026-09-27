import { test, expect } from '@playwright/test';

test('missing activity support reports that an update is required', async ({ page }) => {
  await page.route('**/api/auth/session', (r) =>
    r.fulfill({
      json: { email: 'fixture@example.test', owner: false, configured: true },
    }),
  );
  await page.route('**/api/deployment', (r) =>
    r.fulfill({ json: { mode: 'cloud', cloud: true, companion: true } }),
  );
  await page.route('**/api/desktop-shell/sync', (r) =>
    r.fulfill({ json: { folder: 'Fixture', status: 'synced', files: 0 } }),
  );
  await page.route('**/api/exports', (r) =>
    r.fulfill({ status: 404, json: { error: 'Route not found.' } }),
  );
  await page.goto('/?app=1');
  await expect(page.getByText('Server update required', { exact: true })).toBeVisible();
  await expect(
    page.getByText('Your completed downloads remain available in Studio.'),
  ).toBeVisible();
  await expect(page.getByText('Waiting for the server', { exact: true })).toHaveCount(0);
});

test('companion follows real export states, keeps settings in its menu and launch buttons above the account', async ({
  page,
}) => {
  await page.setViewportSize({ width: 420, height: 600 });
  const actions: string[] = [],
    job = {
      kind: 'export' as 'export' | 'import',
      id: '00000000-0000-4000-8000-000000000001',
      name: 'Summer campaign',
      format: 'portrait',
      status: 'rendering',
      progress: 0,
      receivedAt: new Date().toISOString(),
      file: null as string | null,
      error: null as string | null,
    };
  let unavailable = false;
  let listedJobs = [job];
  await page.route('**/api/auth/session', (r) =>
    r.fulfill({
      json: { email: 'fixture@example.test', owner: false, configured: true },
    }),
  );
  await page.route('**/api/deployment', (r) =>
    r.fulfill({ json: { mode: 'cloud', cloud: true, companion: true } }),
  );
  await page.route('**/api/desktop-shell/**', (r) => {
    if (r.request().method() === 'POST') actions.push(new URL(r.request().url()).pathname);
    return r.fulfill({ json: { folder: 'C:\\Cavalry\\Workspace', status: 'synced', files: 0 } });
  });
  await page.route('**/api/exports', (r) =>
    unavailable
      ? r.fulfill({ status: 503, json: { error: 'Offline' } })
      : r.fulfill({ json: { jobs: listedJobs } }),
  );
  await page.goto('/?app=1');
  await expect(page.getByText('Preparing render…')).toBeVisible();
  await expect(page.getByRole('progressbar')).toHaveAttribute('data-indeterminate', 'true');
  await expect(page.getByText('Synchronized folder', { exact: true })).toBeHidden();
  const layout = await page.locator('.desktop-home').evaluate((el) => {
    const main = el.getBoundingClientRect(),
      header = el.querySelector('header')!.getBoundingClientRect(),
      mark = el.querySelector('.cavalry-brand-mark')!.getBoundingClientRect(),
      launch = el.querySelector('.desktop-launch-actions')!.getBoundingClientRect(),
      footer = el.querySelector('footer')!.getBoundingClientRect();
    return {
      centered: Math.abs(mark.top + mark.height / 2 - header.top - header.height / 2),
      left: mark.left - main.left,
      right: main.right - header.right,
      launchBottom: launch.bottom,
      footerTop: footer.top,
      overflow: el.scrollWidth > el.clientWidth,
    };
  });
  expect(layout.centered).toBeLessThan(1);
  expect(layout.left).toBe(16);
  expect(layout.right).toBe(0);
  expect(layout.overflow).toBe(false);
  expect(layout.footerTop).toBeGreaterThan(layout.launchBottom);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.getByText('Synchronized folder', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Change folder' })).toBeVisible();
  await page.getByRole('button', { name: 'Back to activity', exact: true }).click();
  await expect(page.getByText('Synchronized folder', { exact: true })).toBeHidden();
  job.progress = 42;
  await expect(page.getByText('Rendering · 42%')).toBeVisible();
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '42');
  const ring = await page.getByRole('progressbar').boundingBox();
  const row = await page.locator('.desktop-export-row').first().boundingBox();
  expect(ring!.width).toBe(20);
  expect(row!.x + row!.width - ring!.x - ring!.width).toBeLessThanOrEqual(15);
  await page.screenshot({ path: '.cache/companion-progress-ring.png' });
  job.status = 'complete';
  job.file = 'C:\\Cavalry\\exports\\summer-campaign.mp4';
  await expect(page.getByText('Export complete', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Show file for Summer campaign' }).click();
  expect(actions).toEqual(['/api/desktop-shell/reveal-export/' + job.id]);
  await page.screenshot({ path: '.cache/desktop-activity.png' });
  unavailable = true;
  await expect(page.getByText(/Last known status shown/)).toBeVisible();
  const alert = await page.getByRole('alert').boundingBox();
  expect(alert!.y + alert!.height).toBe(580);
  expect(alert!.x).toBe(20);
  expect(alert!.width).toBe(380);
  await page.screenshot({ path: '.cache/companion-error-toast.png' });
  await expect(page.getByText('Export complete', { exact: true })).toBeVisible();
  unavailable = false;
  job.status = 'failed';
  job.file = null;
  job.error = 'Rendering failed.';
  await expect(page.getByText('Render failed', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Show file for Summer campaign' })).toHaveCount(0);
  listedJobs = Array.from({ length: 25 }, (_, i) => ({
    ...job,
    id: '00000000-0000-4000-8000-' + String(i + 10).padStart(12, '0'),
    name: 'Project ' + i,
    status: 'complete',
    file: 'C:\\exports\\fixture.mp4',
    error: null,
  }));
  listedJobs.push({ ...job, id: 'active', name: 'Still rendering', status: 'rendering' });
  listedJobs[0].kind = 'import';
  listedJobs.push({
    ...job,
    id: 'expired',
    name: 'Old export',
    status: 'complete',
    receivedAt: new Date(Date.now() - 49 * 60 * 60 * 1000).toISOString(),
  });
  await expect(page.locator('.desktop-export')).toHaveCount(26);
  await expect(page.getByText('Import complete', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Show file for Project 0', exact: true }).click();
  expect(actions.at(-1)).toBe('/api/desktop-shell/reveal-export/' + listedJobs[0].id);
  await page.screenshot({ path: '.cache/companion-import-export.png' });
  await expect(page.getByText('Old export')).toHaveCount(0);
  const heading = page.locator('.desktop-activity > .desktop-section-heading');
  const position = await heading.boundingBox();
  expect((await page.locator('.desktop-export-row').first().boundingBox())!.height).toBe(44);
  const list = page.locator('.desktop-activity-list');
  expect(await list.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  await list.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  expect(await heading.boundingBox()).toEqual(position);
  await page.getByRole('button', { name: 'Clear all', exact: true }).click();
  await expect(page.locator('.desktop-export')).toHaveCount(1);
  await expect(page.getByText('Still rendering')).toBeVisible();
  await page.reload();
  await expect(page.locator('.desktop-export')).toHaveCount(1);
  await expect(page.getByText('Still rendering')).toBeVisible();
});

test('empty activity remains compact in a small window', async ({ page }) => {
  let hides = 0;
  await page.setViewportSize({ width: 320, height: 480 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/api/auth/session', (r) =>
    r.fulfill({
      json: { email: 'fixture@example.test', owner: false, configured: true },
    }),
  );
  await page.route('**/api/deployment', (r) =>
    r.fulfill({ json: { mode: 'cloud', cloud: true, companion: true } }),
  );
  await page.route('**/api/desktop-shell/sync', (r) =>
    r.fulfill({ json: { folder: 'Fixture folder', status: 'synced', files: 0 } }),
  );
  await page.route('**/api/desktop-shell/hide', (r) => {
    hides++;
    return r.fulfill({ json: { ok: true } });
  });
  await page.route('**/api/exports', (r) => r.fulfill({ json: { jobs: [] } }));
  await page.goto('/?app=1');
  await expect(page.getByText('Ready for your next export')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open Studio', exact: true })).toBeInViewport();
  await expect(page.getByRole('button', { name: 'Quit', exact: true })).toBeInViewport();
  expect(await page.locator('body').evaluate((el) => el.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await page.screenshot({ path: '.cache/desktop-activity-empty.png' });
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Synchronized folder' })).toBeVisible();
  expect(hides).toBe(0);
  await page.getByRole('button', { name: 'Hide CavalryExport Desktop', exact: true }).click();
  await expect.poll(() => hides).toBe(1);
});
