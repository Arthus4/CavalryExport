import { test, expect } from '@playwright/test';

test('render rows add, edit independently and submit mixed sources', async ({ page }) => {
  test.setTimeout(90000);
  const projectId = '11111111-1111-4111-8111-111111111111';
  const firstId = '22222222-2222-4222-8222-222222222222';
  const secondId = '33333333-3333-4333-8333-333333333333';
  const blockId = '44444444-4444-4444-8444-444444444444';
  const timeline = {
    motionBlocks: [],
    overlayBlocks: [],
    audioBlocks: [],
    videoMediaBlocks: [],
    compFields: {},
    resolution: 'landscape',
    trackNames: ['Track 1'],
  };
  const first = {
    ...timeline,
    id: firstId,
    name: 'Launch film',
    videoMediaBlocks: [
      {
        id: 'video',
        track: 'video-media',
        startTime: 0,
        duration: 5,
        lane: 0,
        source: { id: 'asset', name: 'Film', type: 'video', url: '/fixture.mp4' },
      },
    ],
  };
  const second = {
    ...timeline,
    id: secondId,
    name: 'Lower thirds',
    motionBlocks: [{ id: blockId, compId: 'lower', startTime: 0, duration: 2, lane: 0 }],
    compFields: { [blockId]: [{ id: 'person', label: 'Name', type: 'text', value: 'Alex' }] },
  };
  const project = {
    ...first,
    id: projectId,
    name: 'Brand campaign',
    updatedAt: Date.now(),
    sources: [],
    activeCompositionId: firstId,
    compositions: [first, second],
    revision: '55555555-5555-4555-8555-555555555555',
  };
  await page.route('**/api/auth/session', (route) =>
    route.fulfill({ json: { email: 'queue@example.test', configured: true } }),
  );
  await page.route('**/api/deployment', (route) =>
    route.fulfill({ json: { mode: 'cloud', cloud: true } }),
  );
  await page.route('**/api/templates', (route) =>
    route.fulfill({
      json: [
        {
          id: 'lower',
          name: 'Speaker',
          duration: 2,
          fields: [{ id: 'person', label: 'Name', type: 'text', value: 'Alex' }],
        },
      ],
    }),
  );
  await page.route('**/api/projects', (route) => route.fulfill({ json: { projects: [project] } }));
  await page.route('**/api/projects/*', (route) => route.fulfill({ json: project }));
  await page.route('**/api/projects/*/local-media', (route) =>
    route.fulfill({ json: { sources: [], errors: [] } }),
  );
  await page.route('**/api/hermes/studio', (route) => route.fulfill({ json: {} }));
  let submitted:
    | {
        renders: Array<{
          name: string;
          format: string;
          compositionId: string;
          values: Record<string, string>;
        }>;
      }
    | undefined;
  await page.route('**/api/exports/batch', async (route) => {
    submitted = route.request().postDataJSON();
    await route.fulfill({
      json: {
        jobs: submitted!.renders.map((render, i) => ({
          id: 'job-' + i,
          name: render.name,
          format: render.format,
          status: 'rendering',
          progress: 0,
        })),
      },
    });
  });
  await page.route('**/api/exports/job-*', (route) =>
    route.fulfill({
      json: { id: route.request().url().split('/').at(-1), status: 'complete', progress: 100 },
    }),
  );
  await page.setViewportSize({ width: 2200, height: 750 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/?app=1');
  const homeWidth = (await page.locator('.project-list-table').boundingBox())!.width;
  await page.getByRole('button', { name: 'Open Brand campaign' }).click();
  const studioLibraryBackground = await page
    .locator('.studio-dock-content')
    .first()
    .evaluate((element) => getComputedStyle(element).backgroundColor);
  const editor = await page.locator('.studio-workspace').elementHandle();
  await page
    .getByRole('navigation', { name: 'Workspace' })
    .getByRole('button', { name: 'Export' })
    .click();
  const queue = page.getByRole('region', { name: 'Render queue' });
  const removeRender = async (index: number) => {
    const actions = page.getByRole('group', { name: 'Render actions' });
    if (await actions.count())
      await actions.getByRole('button', { name: 'Clear render selection' }).click();
    await queue.getByRole('checkbox', { name: 'Select render ' + index }).check();
    await actions.getByRole('button', { name: 'Remove 1 renders' }).click();
  };
  await expect(queue.locator('tbody tr')).toHaveCount(1);
  expect((await queue.boundingBox())!.width).toBeLessThanOrEqual(homeWidth);
  await expect(page.locator('.studio-timeline-card')).toBeHidden();
  await expect(page.locator('.studio-center-panel > .viewport-drop-host')).toBeHidden();
  expect(
    await editor!.evaluate((element) => element === document.querySelector('.studio-workspace')),
  ).toBe(true);
  await page.setViewportSize({ width: 1260, height: 750 });
  await expect(page.locator('.batch-content')).toHaveCSS('animation-name', 'none');
  const library = page.getByRole('complementary', { name: 'Library' });
  await expect(library).toBeVisible();
  await expect(page.locator('.studio-dock-left .studio-dock-content')).toHaveCSS(
    'background-color',
    studioLibraryBackground,
  );
  await library.getByRole('button', { name: 'Launch film', exact: true }).click();
  await library
    .getByRole('button', { name: 'Lower thirds', exact: true })
    .click({ modifiers: ['Control'] });
  await expect(library.locator('.library-composition-row[data-selected="true"]')).toHaveCount(2);
  await library.locator('.library-composition-row').last().dragTo(queue);
  await expect(queue.locator('tbody tr')).toHaveCount(3);
  await expect(page.getByLabel('Source 2', { exact: true })).toHaveValue('project:' + firstId);
  await expect(page.getByLabel('Source 3', { exact: true })).toHaveValue('project:' + secondId);
  await removeRender(3);
  await removeRender(2);
  await library.getByRole('button', { name: 'Lower thirds', exact: true }).click();
  const libraryBox = (await library.boundingBox())!;
  expect(Math.abs(libraryBox.y + libraryBox.height - 750)).toBeLessThan(2);
  await library
    .locator('.library-composition-row')
    .filter({ has: page.getByRole('button', { name: 'Lower thirds', exact: true }) })
    .dragTo(queue);
  await expect(queue.locator('tbody tr')).toHaveCount(2);
  await expect(page.getByLabel('Source 2', { exact: true })).toHaveValue('project:' + secondId);
  await removeRender(2);
  await library
    .locator('summary')
    .filter({ hasText: /^Compositions/ })
    .click();
  await library
    .locator('[data-comp-id="lower"]')
    .dragTo(page.locator('.batch-page:visible'), { targetPosition: { x: 400, y: 500 } });
  await expect(queue.locator('tbody tr')).toHaveCount(2);
  await expect(page.getByLabel('Source 2', { exact: true })).toHaveValue('lower');
  await removeRender(2);
  const animation = await page
    .getByRole('navigation', { name: 'Workspace' })
    .getByRole('button', { name: 'Studio' })
    .evaluate(async (button) => {
      button.click();
      // A busy page must not consume the slide before the browser can paint it.
      const blockedUntil = performance.now() + 300;
      while (performance.now() < blockedUntil) {
        /* Simulate a costly page commit. */
      }
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      const nav = document.querySelector('.workspace-studio .workspace-navigation')!;
      const marker = nav.querySelector<HTMLElement>('.workspace-navigation-indicator')!;
      const motion = marker
        .getAnimations()
        .find((animation) =>
          (animation.effect as KeyframeEffect).getKeyframes().some((frame) => frame.transform),
        );
      if (!motion) return null;
      motion.pause();
      motion.currentTime = Number(motion.effect!.getTiming().duration) / 2;
      const middle = marker.getBoundingClientRect().x;
      motion.currentTime = 250;
      const end = marker.getBoundingClientRect().x;
      motion.finish();
      return { duration: motion.effect!.getTiming().duration, middle, end };
    });
  expect(Number(animation?.duration)).toBeGreaterThan(0);
  expect(Number(animation?.duration)).toBeLessThanOrEqual(250);
  expect(animation!.middle).toBeGreaterThan(animation!.end + 1);
  expect(
    await editor!.evaluate((element) => element === document.querySelector('.studio-workspace')),
  ).toBe(true);
  await expect(page.locator('.workspace-studio')).toHaveCSS('animation-name', 'none');
  await expect(page.getByText('Opening studio…', { exact: true })).toHaveCount(0);
  await expect(page.locator('.project-format-bar > button')).toHaveText(['16:9', '9:16', '1:1']);
  await page.getByRole('button', { name: 'Landscape 16:9', exact: true }).hover();
  await page.getByRole('button', { name: 'Portrait 9:16', exact: true }).hover();
  await expect
    .poll(() =>
      page
        .locator('.project-format-bar .selection-hover')
        .evaluate((marker) => Math.round(marker.getBoundingClientRect().x)),
    )
    .toBe(
      Math.round(
        (await page.getByRole('button', { name: 'Portrait 9:16', exact: true }).boundingBox())!.x,
      ),
    );
  await expect(page.locator('.project-format-bar .selection-hover')).toHaveCSS('opacity', '1');
  const studioMotion = await page
    .getByRole('button', { name: 'Portrait 9:16', exact: true })
    .evaluate(async (button) => {
      button.click();
      await new Promise(requestAnimationFrame);
      const marker = button.parentElement!.querySelectorAll('.selection-highlight')[1];
      const motion = marker
        .getAnimations()
        .find((animation) =>
          (animation.effect as KeyframeEffect)
            .getKeyframes()
            .some((frame) => frame.opacity !== undefined),
        );
      return motion
        ? {
            duration: motion.effect!.getTiming().duration,
            frames: (motion.effect as KeyframeEffect).getKeyframes(),
          }
        : null;
    });
  expect(studioMotion?.duration).toBe(200);
  expect(studioMotion?.frames.map((frame) => frame.opacity)).toEqual(['0', '1']);
  expect(studioMotion?.frames.every((frame) => !frame.transform)).toBe(true);
  await page.getByRole('button', { name: 'Landscape 16:9', exact: true }).click();
  await page
    .getByRole('navigation', { name: 'Workspace' })
    .getByRole('button', { name: 'Export' })
    .click();
  await expect
    .poll(() =>
      page
        .locator('.workspace-navigation-indicator:visible')
        .evaluate(
          (marker) =>
            marker.getAnimations().filter((animation) => animation.playState === 'running').length,
        ),
    )
    .toBe(0);
  await expect
    .poll(async () => {
      const nav = page.getByRole('navigation', { name: 'Workspace' });
      const marker = await nav.locator('.workspace-navigation-indicator').boundingBox();
      const button = await nav.getByRole('button', { name: 'Export' }).boundingBox();
      return Math.abs(Math.round((marker?.x ?? 0) - (button?.x ?? 0)));
    })
    .toBe(0);
  // Observe real frames without pausing or seeking the animation.
  for (const destination of ['Studio', 'Export']) {
    const samples = await page
      .getByRole('navigation', { name: 'Workspace' })
      .getByRole('button', { name: destination })
      .evaluate(async (button) => {
        button.click();
        const frames: { x: number; color: string; opacity: string }[] = [];
        const start = performance.now();
        while (performance.now() - start < 400) {
          await new Promise(requestAnimationFrame);
          const nav = [...document.querySelectorAll('.workspace-navigation')].find(
            (node) => node.getClientRects().length && !node.closest('[hidden]'),
          )!;
          const marker = nav.querySelector('.workspace-navigation-indicator')!;
          frames.push({
            x: marker.getBoundingClientRect().x,
            color: getComputedStyle(nav.querySelector('button[aria-current="page"]')!).color,
            opacity: getComputedStyle(marker).opacity,
          });
        }
        return frames;
      });
    expect(
      new Set(samples.map((sample) => Math.round(sample.x))).size,
      destination + ' slide ' + JSON.stringify(samples),
    ).toBeGreaterThan(3);
    expect(
      new Set(samples.map((sample) => sample.color)).size,
      destination + ' colors ' + JSON.stringify(samples),
    ).toBeGreaterThan(3);
  }
  await page.getByRole('button', { name: 'Add render', exact: true }).click();
  await expect(page.getByLabel('Source 2', { exact: true })).toBeFocused();
  await page.getByLabel('Source 2', { exact: true }).selectOption('project:' + secondId);
  await page.getByLabel('File format 2').selectOption('mov');
  const ratio = (name: string, index: number) =>
    page.getByRole('button', { name: name + ' for render ' + index, exact: true });
  await expect(ratio('Landscape 16:9', 2)).toHaveAttribute('aria-pressed', 'true');
  await expect(queue.locator('tbody tr').nth(1).locator('.batch-ratios > button')).toHaveText([
    '16:9',
    '9:16',
    '1:1',
  ]);
  await ratio('Landscape 16:9', 2).hover();
  await ratio('Portrait 9:16', 2).hover();
  await expect
    .poll(() =>
      queue
        .locator('tbody tr')
        .nth(1)
        .locator('.selection-hover')
        .evaluate((marker) => Math.round(marker.getBoundingClientRect().x)),
    )
    .toBe(Math.round((await ratio('Portrait 9:16', 2).boundingBox())!.x));
  await expect(queue.locator('tbody tr').nth(1).locator('.selection-hover')).toHaveCSS(
    'opacity',
    '1',
  );
  const batchMotion = await ratio('Portrait 9:16', 2).evaluate(async (button) => {
    button.click();
    await new Promise(requestAnimationFrame);
    const marker = button.parentElement!.querySelectorAll('.selection-highlight')[1];
    const motion = marker
      .getAnimations()
      .find((animation) =>
        (animation.effect as KeyframeEffect)
          .getKeyframes()
          .some((frame) => frame.opacity !== undefined),
      );
    const positions = [];
    for (let i = 0; i < 3; i++) {
      positions.push(
        Math.round(marker.getBoundingClientRect().x - button.getBoundingClientRect().x),
      );
      await new Promise(requestAnimationFrame);
    }
    return motion
      ? {
          duration: motion.effect!.getTiming().duration,
          frames: (motion.effect as KeyframeEffect).getKeyframes(),
          positions,
        }
      : null;
  });
  expect(batchMotion?.duration).toBe(200);
  expect(batchMotion?.frames.map((frame) => frame.opacity)).toEqual(['0', '1']);
  expect(batchMotion?.frames.every((frame) => !frame.transform)).toBe(true);
  expect(batchMotion?.positions).toEqual([0, 0, 0]);
  await ratio('Square 1:1', 2).click();
  await expect(page.getByRole('button', { name: 'Render 4 files' })).toBeEnabled();
  await page.getByRole('button', { name: 'Add render', exact: true }).click();
  await expect(queue.locator('tbody tr')).toHaveCount(3);
  await expect(page.getByLabel('File format 3')).toHaveValue('mov');
  await expect(ratio('Square 1:1', 3)).toHaveAttribute('aria-pressed', 'true');
  await ratio('Landscape 16:9', 3).click();
  await ratio('Square 1:1', 3).click();
  await expect(ratio('Portrait 9:16', 3)).toHaveAttribute('aria-pressed', 'true');
  await queue.getByRole('button', { name: 'Render settings 3' }).click();
  await queue
    .getByRole('region', { name: 'Exposed properties for Lower thirds 03' })
    .getByLabel('Name', { exact: true })
    .fill('Sam');
  await queue.locator('.batch-row-status').nth(2).click();
  const beforeOrder = await queue
    .locator('tbody tr')
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-row-id')));
  await queue
    .locator('tbody tr')
    .nth(2)
    .locator('td')
    .nth(5)
    .dragTo(queue.locator('tbody tr').first(), { targetPosition: { x: 40, y: 2 } });
  await expect
    .poll(() =>
      queue
        .locator('tbody tr')
        .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-row-id'))),
    )
    .toEqual([beforeOrder[2], beforeOrder[0], beforeOrder[1]]);
  await expect(queue.getByLabel('File format 1')).toHaveValue('mov');
  await expect(ratio('Portrait 9:16', 1)).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Move render 1', exact: true }).press('ArrowDown');
  await page.getByRole('button', { name: 'Move render 2', exact: true }).press('ArrowDown');
  await expect
    .poll(() =>
      queue
        .locator('tbody tr')
        .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-row-id'))),
    )
    .toEqual(beforeOrder);

  await page.getByRole('button', { name: 'Add render', exact: true }).click();
  await page.getByRole('button', { name: 'Add render', exact: true }).click();
  const selectRenders = page.getByRole('checkbox', { name: 'Select renders to delete' });
  await selectRenders.check();
  await expect(page.getByRole('checkbox', { name: 'Select render 1', exact: true })).toBeChecked();
  await expect(page.getByRole('group', { name: 'Render actions' })).toContainText('5 selected');
  await selectRenders.uncheck();
  await page.getByRole('checkbox', { name: 'Select render 4', exact: true }).check();
  await page.getByRole('checkbox', { name: 'Select render 5', exact: true }).check();
  const headerCheck = (await selectRenders.boundingBox())!;
  const rowCheck = (await page
    .getByRole('checkbox', { name: 'Select render 4', exact: true })
    .boundingBox())!;
  expect(Math.abs(headerCheck.x - rowCheck.x)).toBeLessThan(1);
  expect(Math.abs(rowCheck.x - (await queue.boundingBox())!.x - 16)).toBeLessThanOrEqual(1);
  await page.screenshot({ path: '.cache/batch-selection.png' });
  await page.getByRole('button', { name: 'Remove 2 renders', exact: true }).click();
  await expect(queue.locator('tbody tr')).toHaveCount(3);
  await expect(selectRenders).not.toBeChecked();
  await page.getByRole('button', { name: 'Render settings 2' }).click();
  await expect(
    queue
      .getByRole('region', { name: /Exposed properties for Lower thirds/ })
      .getByLabel('Name', { exact: true }),
  ).toHaveValue('Alex');
  await queue.locator('.batch-row-status').nth(1).click();
  await queue.locator('tbody tr').nth(1).hover();
  await page.screenshot({ path: '.cache/batch-queue-dark.png' });
  await page.evaluate(() => (document.documentElement.dataset.theme = 'light'));
  await expect(library.getByRole('button', { name: 'Launch film', exact: true })).toHaveCSS(
    'color',
    'rgb(32, 32, 32)',
  );
  await expect(
    page.getByRole('navigation', { name: 'Workspace' }).getByRole('button', { name: 'Home' }),
  ).toHaveCSS('color', 'rgb(82, 82, 82)');
  await page.screenshot({ path: '.cache/batch-queue-light.png' });
  await page.setViewportSize({ width: 375, height: 812 });
  expect(
    await page
      .locator('.batch-page')
      .evaluate((element) => element.scrollWidth <= element.clientWidth),
  ).toBe(true);
  await page.getByRole('button', { name: 'Add render', exact: true }).click();
  await expect(queue.locator('tbody tr')).toHaveCount(4);
  await removeRender(4);
  await page.setViewportSize({ width: 1260, height: 750 });
  await page.getByRole('button', { name: 'Render 5 files' }).click();
  await expect.poll(() => submitted?.renders.length).toBe(5);
  expect(submitted!.renders.map((render) => render.format)).toEqual([
    'landscape',
    'landscape-alpha',
    'portrait-alpha',
    'square-alpha',
    'portrait-alpha',
  ]);
  expect(submitted!.renders.map((render) => render.compositionId)).toEqual([
    firstId,
    secondId,
    secondId,
    secondId,
    secondId,
  ]);
  expect(submitted!.renders[1].values.person).toBe('Alex');
  expect(submitted!.renders[4].values.person).toBe('Sam');
  await expect(page.getByRole('button', { name: 'Download all' })).toBeVisible();
  await page.setViewportSize({ width: 375, height: 812 });
  await page
    .getByRole('navigation', { name: 'Workspace' })
    .getByRole('button', { name: 'Studio' })
    .click();
  await expect(page.locator('.mobile-format-bar > button')).toHaveText(['16:9', '9:16', '1:1']);
  await page.locator('.mobile-format-bar').getByRole('button', { name: 'Portrait 9:16' }).click();
  await expect(
    page.locator('.mobile-format-bar').getByRole('button', { name: 'Portrait 9:16' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.mobile-format-bar .selection-highlight').nth(1)).toHaveCSS(
    'opacity',
    '1',
  );
  await expect(page.locator('.mobile-format-bar .selection-highlight').nth(0)).toHaveCSS(
    'opacity',
    '0',
  );
  await page.screenshot({ path: '.cache/studio-mobile-ratios.png' });
});
