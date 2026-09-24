import { streamMedia } from './media-file.mjs';
import { mediaType } from './local-files.mjs';
if (process.platform === 'win32' && !process.env.PLAYWRIGHT_BROWSERS_PATH)
  process.env.PLAYWRIGHT_BROWSERS_PATH = resolve('.cache/playwright');
const { chromium } = await import('playwright');
import ffmpegPath from './ffmpeg.mjs';
import { createServer } from 'node:http';
import { readFile, mkdir, unlink } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { resolve, extname, sep, join } from 'node:path';

export class Renderer {
  constructor({ publicDir = resolve('public'), outputDir, legacyOutputDir }) {
    this.publicDir = publicDir;
    this.outputDir = outputDir;
    this.legacyOutputDir = legacyOutputDir;
    this.pending = Promise.resolve();
  }
  // ponytail: one render at a time; add workers only if throughput requires it.
  run(task) {
    const job = this.pending.then(task);
    this.pending = job.catch(() => {});
    return job;
  }
  async withPage(task) {
    const root = resolve(this.publicDir);
    const server = createServer(async (req, res) => {
      const pathname = new URL(req.url, 'http://localhost').pathname;
      if (pathname.startsWith('/api/projects/motion-assets/') && this.localFiles) {
        try {
          const path = await this.localFiles.motionFile(
            decodeURIComponent(pathname.slice('/api/projects/motion-assets/'.length)),
          );
          await streamMedia(req, res, path, { type: mediaType(path) });
        } catch {
          res.writeHead(404).end();
        }
        return;
      }
      const file = resolve(root, '.' + new URL(req.url, 'http://localhost').pathname);
      if (!file.startsWith(root + sep)) {
        res.writeHead(404).end();
        return;
      }
      try {
        res.setHeader(
          'Content-Type',
          {
            '.wasm': 'application/wasm',
            '.js': 'text/javascript',
            '.html': 'text/html',
          }[extname(file)] || 'application/octet-stream',
        );
        res.end(await readFile(file));
      } catch {
        res.writeHead(404).end();
      }
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    let browser, timeout;
    try {
      browser = await chromium.launch({
        executablePath: chromium.executablePath(),
        headless: true,
        // Playwright's Chromium crashes at newPage when forced into its sandbox on Windows.
        chromiumSandbox: process.platform !== 'win32',
        args: ['--enable-unsafe-swiftshader'],
      });
      timeout = setTimeout(() => void browser.close(), 15 * 60 * 1000);
      const page = await browser.newPage();
      const origin = `http://127.0.0.1:${server.address().port}`;
      await page.route('**/*', (route) =>
        route
          .request()
          .url()
          .startsWith(origin + '/')
          ? route.continue()
          : route.abort(),
      );
      await page.goto(origin + '/cavalry/engine.html');
      await page.waitForFunction(() => !!window.engine);
      return await task(page);
    } finally {
      clearTimeout(timeout);
      await browser?.close();
      server.closeAllConnections();
      await new Promise((r) => server.close(r));
    }
  }
  inspect(scene) {
    return this.run(() =>
      this.withPage((page) =>
        page.evaluate((scene) => window.engine.open({ ...scene, inspection: true }), scene),
      ),
    );
  }
  thumbnail(scene) {
    return this.run(() =>
      this.withPage(async (page) => {
        const metadata = await page.evaluate((scene) => window.engine.open(scene), scene);
        const image = await page.evaluate(
          async (frame) => {
            const image = new Image();
            image.src = 'data:image/png;base64,' + (await window.engine.frame(frame));
            await image.decode();
            const canvas = document.createElement('canvas'),
              scale = Math.min(320 / image.width, 180 / image.height, 1);
            canvas.width = Math.max(1, Math.round(image.width * scale));
            canvas.height = Math.max(1, Math.round(image.height * scale));
            canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
            return canvas.toDataURL('image/png').split(',')[1];
          },
          Math.round((metadata.start + metadata.end) / 2),
        );
        return Buffer.from(image, 'base64');
      }),
    );
  }
  export(blocks, id, progress, { alpha = false } = {}) {
    return this.run(() =>
      this.withPage(async (page) => {
        await mkdir(this.outputDir, { recursive: true });
        const file = join(this.outputDir, id + (alpha ? '.mkv' : '.mp4'));
        let encoder,
          stderr = '',
          encoderError,
          completion;
        try {
          const total = blocks.reduce((sum, b) => sum + b.duration, 0);
          let elapsed = 0,
            fps,
            width,
            height;
          for (const block of blocks) {
            const meta = await page.evaluate((scene) => window.engine.open(scene), block);
            if (!encoder) {
              fps = meta.fps;
              width = meta.width;
              height = meta.height;
              const filter = `format=rgba,scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=${
                alpha ? 'black@0' : 'black'
              },scale=trunc(iw/2)*2:trunc(ih/2)*2`;
              const codec = alpha
                ? ['-c:v', 'ffv1', '-pix_fmt', 'bgra']
                : [
                    '-c:v',
                    'libx264',
                    '-preset',
                    'veryfast',
                    '-crf',
                    '20',
                    '-pix_fmt',
                    'yuv420p',
                    '-movflags',
                    '+faststart',
                  ];
              encoder = spawn(
                ffmpegPath,
                [
                  '-hide_banner',
                  '-loglevel',
                  'error',
                  '-y',
                  '-f',
                  'image2pipe',
                  '-framerate',
                  String(fps),
                  '-i',
                  'pipe:0',
                  '-vf',
                  filter,
                  '-an',
                  ...codec,
                  file,
                ],
                { windowsHide: true },
              );
              encoder.stderr.on('data', (d) => {
                stderr = (stderr + d).slice(-4000);
              });
              encoder.stdin.on('error', (e) => {
                encoderError = e;
              });
              completion = new Promise((resolve, reject) => {
                encoder.on('error', reject);
                encoder.on('close', (code) =>
                  code === 0
                    ? resolve()
                    : reject(new Error(stderr || 'Encodage vidéo interrompu.')),
                );
              });
              completion.catch((e) => {
                encoderError = e;
              });
            }
            const count = Math.ceil(meta.duration * fps);
            for (let frame = 0; frame < count; frame++) {
              if (encoderError) throw encoderError;
              const png = await page.evaluate(
                (frame) => window.engine.frame(frame),
                meta.start + Math.min(meta.end - meta.start, Math.floor((frame * meta.fps) / fps)),
              );
              await new Promise((resolve, reject) =>
                encoder.stdin.write(Buffer.from(png, 'base64'), (e) => (e ? reject(e) : resolve())),
              );
              progress(Math.min(99, Math.round(((elapsed + frame / fps) / total) * 100)));
            }
            elapsed += meta.duration;
          }
          encoder.stdin.end();
          await completion;
          progress(100);
          return file;
        } catch (e) {
          if (encoder && encoder.exitCode === null) encoder.kill();
          await completion?.catch(() => {});
          await unlink(file).catch(() => {});
          throw e;
        }
      }),
    );
  }
}
