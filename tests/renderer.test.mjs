import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import ffmpeg from 'ffmpeg-static';
import { Renderer } from '../server/renderer.mjs';
const exec = promisify(execFile);
test(
  'official Cavalry engine renders animation into MP4 and alpha MOV',
  { timeout: 120000 },
  async () => {
    const dir = await mkdtemp(join(tmpdir(), 'cavalry-render-'));
    try {
      const source = (
        await readFile(new URL('./fixtures/text-animation.cv', import.meta.url))
      ).toString('base64');
      const scene = {
        source,
        inputs: [{ id: 'title', node: 'textShape#1', default: 'Bonjour Cavalry' }],
        values: { title: 'Bonjour Cavalry' },
      };
      const renderer = new Renderer({ outputDir: dir });
      const metadata = await renderer.inspect(scene);
      assert.equal(metadata.fps, 25);
      assert.equal(metadata.duration, 1);
      for (const [format, width, height] of [
        ['landscape', 1920, 1080],
        ['portrait', 1080, 1920],
        ['square', 1080, 1080],
      ]) {
        const m = await renderer.inspect({ ...scene, format });
        assert.equal(m.width, width);
        assert.equal(m.height, height);
      }
      await assert.rejects(renderer.inspect({ ...scene, format: 'invalid' }));
      const thumbnail = await renderer.thumbnail(scene);
      assert.equal(thumbnail.subarray(1, 4).toString(), 'PNG');
      assert.ok(thumbnail.readUInt32BE(16) <= 320);
      assert.ok(thumbnail.readUInt32BE(20) <= 180);
      scene.format = 'portrait';
      const progress = [];
      const file = await renderer.export([{ ...scene, ...metadata }], 'test', (p) =>
        progress.push(p),
      );
      const bytes = await readFile(file);
      assert.equal(bytes.toString('ascii', 4, 8), 'ftyp');
      assert.ok(bytes.length > 10000);
      const { stdout } = await exec(ffmpeg, ['-v', 'error', '-i', file, '-f', 'framemd5', '-'], {
        maxBuffer: 5_000_000,
      });
      assert.match(stdout, /1080x1920/);
      const frames = stdout.split('\n').filter((line) => line.startsWith('0,'));
      assert.equal(frames.length, 25);
      assert.ok(
        new Set(frames.map((line) => line.split(',').at(-1))).size > 1,
        'Animation frames must change',
      );
      assert.equal(progress.at(-1), 100);
      scene.format = 'square';
      const mov = await renderer.export([{ ...scene, ...metadata }], 'alpha', () => {}, {
        alpha: true,
        mov: true,
      });
      assert.ok(mov.endsWith('.mov'));
      assert.ok((await readFile(mov)).length > 10000);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  },
);
