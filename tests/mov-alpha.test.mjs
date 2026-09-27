import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import ffmpeg from 'ffmpeg-static';
import { renderMontage } from '../server/montage-export.mjs';

const run = promisify(execFile);

test('MOV ProRes 4444 preserves a transparent background', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cavalry-alpha-'));
  try {
    const image = join(dir, 'transparent.png');
    const outputDir = join(dir, 'exports');
    await mkdir(outputDir);
    await run(ffmpeg, [
      '-hide_banner',
      '-loglevel',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=c=red@0:s=2x2:d=0.04,format=rgba',
      '-frames:v',
      '1',
      image,
    ]);
    const file = await renderMontage(
      { outputDir, run: (action) => action() },
      {
        dir,
        paths: [image],
        clips: [{ kind: 'image', fileIndex: 0, startTime: 0, duration: 0.04, lane: 0 }],
      },
      'square-alpha',
      'alpha-test',
      () => {},
    );
    assert.ok(file.endsWith('.mov'));
    const { stdout } = await run(
      ffmpeg,
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-i',
        file,
        '-vf',
        'crop=1:1:0:0',
        '-frames:v',
        '1',
        '-pix_fmt',
        'rgba',
        '-f',
        'rawvideo',
        'pipe:1',
      ],
      { encoding: 'buffer' },
    );
    assert.equal(stdout.length, 4);
    assert.equal(stdout[3], 0);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
