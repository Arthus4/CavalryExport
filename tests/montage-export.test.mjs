import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import ffmpeg from 'ffmpeg-static';
import { validateMontage, renderMontage } from '../server/montage-export.mjs';
const run = promisify(execFile);
test('simple export rejects same-track overlaps and keeps audio offsets', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cavalry-montage-test-'));
  try {
    const source = join(dir, 'source.mp4'),
      image = join(dir, 'image.png');
    await run(
      ffmpeg,
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-f',
        'lavfi',
        '-i',
        'color=red:s=64x64:r=25:d=1',
        '-f',
        'lavfi',
        '-i',
        'sine=frequency=440:duration=1',
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-shortest',
        source,
      ],
      { windowsHide: true },
    );
    await run(
      ffmpeg,
      ['-hide_banner', '-loglevel', 'error', '-i', source, '-frames:v', '1', image],
      { windowsHide: true },
    );
    const video = {
      fileIndex: 0,
      kind: 'video',
      startTime: 0,
      duration: 0.4,
      sourceOffset: 0.2,
      fadeIn: 0.1,
      fadeOut: 0.1,
      volume: 0.5,
      brightness: 1.1,
      contrast: 0.9,
      saturation: 0.5,
    };
    assert.throws(
      () =>
        validateMontage(
          { clips: [video, { ...video, startTime: 0.2 }], formats: ['square'] },
          new Map(),
          [{}],
        ),
      /suite/,
    );
    assert.throws(
      () =>
        validateMontage({ clips: [{ ...video, fileIndex: 9 }], formats: ['square'] }, new Map(), [
          {},
        ]),
      /manquant/,
    );
    const montage = validateMontage(
      {
        clips: [
          video,
          { fileIndex: 1, kind: 'image', startTime: 0.4, duration: 0.4 },
          { ...video, kind: 'music', startTime: 0.1 },
        ],
        formats: ['square'],
      },
      new Map(),
      [{}, {}],
    );
    assert.equal(montage.clips[2].sourceOffset, 0.2);
    const file = await renderMontage(
      { outputDir: dir, run: (fn) => fn() },
      { ...montage, dir, paths: [source, image] },
      'square',
      'result',
      () => {},
    );
    assert.ok((await stat(file)).size > 1000);
    const sample = async (time) => {
      const { stdout } = await run(
        ffmpeg,
        [
          '-hide_banner',
          '-loglevel',
          'error',
          '-ss',
          String(time),
          '-i',
          file,
          '-frames:v',
          '1',
          '-vf',
          'scale=1:1',
          '-f',
          'rawvideo',
          '-pix_fmt',
          'rgb24',
          'pipe:1',
        ],
        { windowsHide: true, encoding: 'buffer' },
      );
      return [...stdout].reduce((sum, value) => sum + value, 0);
    };
    assert.ok(
      (await sample(0)) < (await sample(0.2)),
      'fade-in must darken the opening exported frame',
    );
    const { stderr } = await run(ffmpeg, ['-hide_banner', '-i', file, '-f', 'null', '-'], {
      windowsHide: true,
    });
    assert.match(stderr, /1080x1080/);
    assert.match(stderr, /Audio: aac/);
    assert.match(stderr, /Duration: 00:00:00\.8/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('overlays retain alpha, track order, transparent padding and timing', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cavalry-overlay-test-'));
  try {
    const source = join(dir, 'base.mp4'),
      raw = join(dir, 'overlay.rgba'),
      image = join(dir, 'overlay.png'),
      webm = join(dir, 'overlay.webm');
    await run(
      ffmpeg,
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-f',
        'lavfi',
        '-i',
        'color=red:s=64x64:r=25:d=0.8',
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        source,
      ],
      { windowsHide: true },
    );
    const pixels = Buffer.alloc(32 * 64 * 4);
    for (let y = 0; y < 64; y++)
      for (let x = 0; x < 32; x++) {
        const i = (y * 32 + x) * 4;
        if (x < 16 && y < 16) {
          pixels[i + 2] = 255;
          pixels[i + 3] = 128;
        }
        if (x >= 20 && y >= 40) pixels[i + 3] = 255; // Opaque black must stay black.
      }
    await writeFile(raw, pixels);
    await run(
      ffmpeg,
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-f',
        'rawvideo',
        '-pixel_format',
        'rgba',
        '-video_size',
        '32x64',
        '-i',
        raw,
        '-frames:v',
        '1',
        image,
      ],
      { windowsHide: true },
    );
    await run(
      ffmpeg,
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-loop',
        '1',
        '-i',
        image,
        '-t',
        '0.6',
        '-c:v',
        'libvpx-vp9',
        '-lossless',
        '1',
        '-pix_fmt',
        'yuva420p',
        webm,
      ],
      { windowsHide: true },
    );
    // Send the top track first to prove order comes from lane, not request order.
    const overlay = {
      fileIndex: 1,
      kind: 'image',
      lane: 1,
      startTime: 0.2,
      duration: 0.4,
    };
    const base = {
      fileIndex: 0,
      kind: 'video',
      lane: 0,
      startTime: 0,
      duration: 0.8,
    };
    const montage = validateMontage({ clips: [overlay, base], formats: ['square'] }, new Map(), [
      {},
      {},
    ]);
    assert.equal(montage.clips[0].lane, 1);
    for (const lane of [-1, 1.5, 100, '1'])
      assert.throws(
        () => validateMontage({ clips: [{ ...base, lane }], formats: ['square'] }, new Map(), [{}]),
        /Piste/,
      );
    const sample = (data, x, y) =>
      Array.from(data.subarray((y * 64 + x) * 3, (y * 64 + x) * 3 + 3));
    const near = (actual, expected) =>
      actual.forEach((value, i) =>
        assert.ok(Math.abs(value - expected[i]) < 30, `${actual} differs from ${expected}`),
      );
    for (const [kind, path] of [
      ['image', image],
      ['video', webm],
    ]) {
      const layered = validateMontage(
        {
          clips: [{ ...overlay, kind, sourceOffset: kind === 'video' ? 0.08 : 0 }, base],
          formats: ['square'],
        },
        new Map(),
        [{}, {}],
      );
      const file = await renderMontage(
        { outputDir: dir, run: (fn) => fn() },
        { ...layered, dir, paths: [source, path] },
        'square',
        'layers-' + kind,
        () => {},
      );
      const frame = async (time) => {
        const { stdout } = await run(
          ffmpeg,
          [
            '-hide_banner',
            '-loglevel',
            'error',
            '-ss',
            String(time),
            '-i',
            file,
            '-frames:v',
            '1',
            '-vf',
            'scale=64:64',
            '-f',
            'rawvideo',
            '-pix_fmt',
            'rgb24',
            'pipe:1',
          ],
          { windowsHide: true, encoding: 'buffer' },
        );
        assert.equal(stdout.length, 64 * 64 * 3);
        return stdout;
      };
      const during = await frame(0.32);
      near(sample(during, 24, 8), [127, 0, 128]); // Half-transparent blue over red.
      near(sample(during, 32, 32), [255, 0, 0]); // Fully transparent source area.
      near(sample(during, 8, 32), [255, 0, 0]); // Letterbox area around the narrow overlay.
      near(sample(during, 40, 52), [0, 0, 0]);
      near(sample(await frame(0.08), 24, 8), [255, 0, 0]);
      near(sample(await frame(0.72), 24, 8), [255, 0, 0]);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
