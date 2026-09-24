import { readFile, writeFile, rename, unlink, lstat, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { mediaSignature } from './byoc/upload.mjs';

const digest = (data) => createHash('sha256').update(data).digest('hex');
const safeName = (name) =>
  typeof name === 'string' &&
  name.length <= 200 &&
  /^[^\\/:]+\.(cv|cav|png|jpe?g|webp|svg|csv|ttf|otf|woff2?|mp4|mov|webm)$/i.test(name) &&
  ![...name].some((c) => c.charCodeAt(0) < 32);

// The manifest tracks only admin-managed files. Manually placed motion footage
// is never deleted when the administrator replaces a client's library.
export async function syncTemplateFiles(root, templates, resources) {
  root = await realpath(root);
  const index = join(root, '.cavalry-sync.json');
  let previous = {};
  try {
    previous = JSON.parse(await readFile(index, 'utf8'));
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
  const next = {},
    planned = new Map();
  const add = (name, data) => {
    if (!safeName(name)) throw Error('Invalid template resource name.');
    if (planned.has(name) && digest(planned.get(name)) !== digest(data))
      throw Error('Conflicting template resource: ' + name);
    planned.set(name, data);
  };
  for (const template of templates) {
    if (
      !/^[a-f0-9-]{36}(?:-c[0-9]+)?$/.test(template.id) ||
      typeof template.source !== 'string' ||
      template.source.length > 28_000_000
    )
      throw Error('Invalid template source.');
    add(template.id + '.cv', Buffer.from(template.source, 'base64'));
    for (const asset of template.assets || [])
      add(asset.filename, Buffer.from(asset.source, 'base64'));
  }
  if (resources) {
    const { assets, download } = await resources();
    if (!Array.isArray(assets) || assets.length > 50) throw Error('Invalid template resources.');
    for (const asset of assets) {
      if (
        !safeName(asset.name) ||
        !/^[a-f0-9-]{36}$/.test(asset.id) ||
        asset.size < 1 ||
        asset.size > 100_000_000
      )
        throw Error('Invalid template resource.');
      const token = asset.id + ':' + asset.size;
      if (previous[asset.name]?.token === token) {
        try {
          const path = join(root, asset.name);
          const info = await lstat(path);
          if (!info.isFile() || info.isSymbolicLink())
            throw Error('Template resource must be a regular file.');
          const current = await readFile(path);
          if (digest(current) === previous[asset.name].sha256) {
            next[asset.name] = previous[asset.name];
            continue;
          }
        } catch (e) {
          if (e.code !== 'ENOENT') throw e;
        }
      }
      const response = await download(asset.id);
      if (!response.ok || !response.body) throw Error('Template resource download failed.');
      const chunks = [];
      let size = 0;
      for await (const chunk of response.body) {
        size += chunk.length;
        if (size > asset.size) throw Error('Template resource size mismatch.');
        chunks.push(chunk);
      }
      const data = Buffer.concat(chunks);
      if (size !== asset.size || (asset.sha256 && digest(data) !== asset.sha256))
        throw Error('Template resource checksum mismatch.');
      mediaSignature(data.subarray(0, 32), 'video');
      add(asset.name, data);
      next[asset.name] = { sha256: digest(data), token };
    }
  }
  for (const [name, data] of planned) {
    const sha256 = digest(data),
      destination = join(root, name);
    next[name] ||= { sha256 };
    try {
      const info = await lstat(destination);
      if (!info.isFile() || info.isSymbolicLink())
        throw Error('Template resource must be a regular file.');
      if (digest(await readFile(destination)) === sha256) continue;
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
    }
    const pending = join(root, '.sync-' + randomUUID());
    try {
      await writeFile(pending, data, { flag: 'wx', mode: 0o600 });
      await rename(pending, destination);
    } finally {
      await unlink(pending).catch(() => {});
    }
  }
  for (const [name, entry] of Object.entries(previous)) {
    if (!safeName(name) || next[name]) continue;
    const path = join(root, name);
    try {
      if ((await lstat(path)).isFile() && digest(await readFile(path)) === entry.sha256)
        await unlink(path);
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
    }
  }
  const pending = join(root, '.sync-' + randomUUID());
  try {
    await writeFile(pending, JSON.stringify(next), { flag: 'wx', mode: 0o600 });
    await rename(pending, index);
  } finally {
    await unlink(pending).catch(() => {});
  }
}
