import { open } from 'node:fs/promises';
import { mediaSignature } from './byoc/upload.mjs';

// Authentication and path ownership are checked by the caller. The same
// range response is used for timeline media, motion assets and local rendering.
export async function streamMedia(req, res, path, { type, name } = {}) {
  const file = await open(path, 'r');
  try {
    const size = (await file.stat()).size,
      head = Buffer.alloc(32);
    await file.read(head, 0, 32, 0);
    const mime = type ? mediaSignature(head, type) : 'application/octet-stream';
    let start = 0,
      end = size - 1;
    const range = req.headers.range;
    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (match && (match[1] || match[2])) {
        if (!match[1]) start = Math.max(0, size - Number(match[2]));
        else {
          start = Number(match[1]);
          end = match[2] ? Math.min(Number(match[2]), end) : end;
        }
      } else start = -1;
      if (
        !Number.isSafeInteger(start) ||
        !Number.isSafeInteger(end) ||
        start < 0 ||
        start > end ||
        start >= size
      ) {
        res.writeHead(416, { 'Content-Range': 'bytes */' + size }).end();
        await file.close();
        return;
      }
    }
    res.writeHead(range ? 206 : 200, {
      'Content-Type': mime,
      'Content-Length': end - start + 1,
      'Accept-Ranges': 'bytes',
      ...(range ? { 'Content-Range': 'bytes ' + start + '-' + end + '/' + size } : {}),
      ...(name
        ? { 'Content-Disposition': "inline; filename*=UTF-8''" + encodeURIComponent(name) }
        : {}),
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    if (req.method === 'HEAD') {
      await file.close();
      res.end();
      return;
    }
    const stream = file.createReadStream({ start, end, autoClose: true });
    stream.on('error', () => res.destroy());
    res.on('close', () => stream.destroy());
    stream.pipe(res);
  } catch (error) {
    await file.close().catch(() => {});
    throw error;
  }
}
