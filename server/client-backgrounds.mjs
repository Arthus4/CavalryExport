import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile, rename, rm } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { join } from 'node:path';
import { InputError } from './templates.mjs';

// Admin-owned template footage. A signed-in client can download only its own resources.
export function clientBackgrounds({ dir, auth, ownerEmail }) {
  let queue = Promise.resolve(),
    uploads = 0;
  const serial = (fn) => {
    const task = queue.then(fn);
    queue = task.catch(() => {});
    return task;
  };
  return {
    async handle(req, res, path) {
      const accountRead = path === '/api/account/template-assets';
      if (path !== '/api/admin/backgrounds' && !accountRead) return false;
      const send = (status, data) => {
        res.writeHead(status, {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        });
        res.end(JSON.stringify(data));
      };
      const user = auth.user(req);
      if (
        accountRead
          ? !user || !auth.isActive(user) || req.method !== 'GET'
          : !ownerEmail || user !== ownerEmail
      ) {
        send(403, { error: 'Administrator access required.' });
        return true;
      }
      const url = new URL(req.url, 'http://localhost'),
        client = accountRead ? user : url.searchParams.get('client');
      if (!client || !auth.isActive(client)) {
        send(400, { error: 'Choose an active client.' });
        return true;
      }
      const base = join(dir, createHash('sha256').update(client).digest('hex')),
        index = join(base, 'index.json');
      const read = async () => {
        try {
          return JSON.parse(await readFile(index, 'utf8'));
        } catch (e) {
          if (e.code === 'ENOENT') return [];
          throw e;
        }
      };
      if (req.method === 'GET') {
        const items = await read(),
          id = url.searchParams.get('id');
        if (!id) {
          send(200, accountRead ? { account: user, assets: items } : { backgrounds: items });
          return true;
        }
        const item = items.find((v) => v.id === id);
        if (!item) {
          send(404, { error: 'Background not found.' });
          return true;
        }
        res.writeHead(200, {
          'Content-Type': 'application/octet-stream',
          'Content-Disposition': "attachment; filename*=UTF-8''" + encodeURIComponent(item.name),
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        });
        const stream = createReadStream(join(base, item.id));
        stream.on('error', () => res.destroy());
        res.on('close', () => stream.destroy());
        stream.pipe(res);
        return true;
      }
      let sameOrigin = false;
      try {
        const origin = new URL(req.headers.origin);
        sameOrigin =
          ['http:', 'https:'].includes(origin.protocol) && origin.host === req.headers.host;
      } catch {}
      if (req.method !== 'POST' || !sameOrigin) {
        send(403, { error: 'Action from the application required.' });
        return true;
      }
      if (uploads >= 2) {
        send(429, { error: 'Uploads are busy. Try again later.' });
        return true;
      }
      const name = url.searchParams.get('name');
      // Control characters are intentionally rejected at this input boundary.
      if (
        !name ||
        name.length > 200 ||
        [...name].some(
          (character) =>
            character === '/' ||
            character === '\\' ||
            character.charCodeAt(0) < 32 ||
            character.charCodeAt(0) === 127,
        ) ||
        !/^.+\.(mp4|mov|webm)$/i.test(name)
      )
        throw new InputError('Choose an MP4, MOV or WebM background.');
      uploads++;
      try {
        const chunks = [];
        let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > 100_000_000) throw new InputError('Maximum 100 MB per background.');
          chunks.push(chunk);
        }
        if (!size) throw new InputError('Empty background.');
        const content = Buffer.concat(chunks);
        (await import('./byoc/upload.mjs')).mediaSignature(content.subarray(0, 32), 'video');
        await serial(async () => {
          const previous = await read();
          const replaced = previous.filter((item) => item.name === name);
          const items = previous.filter((item) => item.name !== name);
          if (items.length >= 50 || items.reduce((n, v) => n + v.size, 0) + size > 2_000_000_000)
            throw new InputError('Client background quota reached (50 files / 2 GB).');
          if (!auth.isActive(client) || auth.user(req) !== ownerEmail)
            throw new InputError('Account unavailable.');
          await mkdir(base, { recursive: true });
          const item = {
              id: randomUUID(),
              name,
              size,
              createdAt: Date.now(),
              sha256: createHash('sha256').update(content).digest('hex'),
            },
            file = join(base, item.id);
          await writeFile(file, content, {
            flag: 'wx',
            mode: 0o600,
          });
          try {
            await writeFile(index + '.pending', JSON.stringify([...items, item]), { mode: 0o600 });
            await rename(index + '.pending', index);
          } catch (e) {
            await rm(file, { force: true });
            throw e;
          }
          for (const old of replaced) await rm(join(base, old.id), { force: true });
          send(201, item);
        });
      } finally {
        uploads--;
      }
      return true;
    },
  };
}
