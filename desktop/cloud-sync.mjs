import {
  mkdir,
  readFile,
  writeFile,
  rename,
  lstat,
  readdir,
  realpath,
  open,
  unlink,
  stat,
  copyFile,
  link,
} from 'node:fs/promises';
import { createReadStream, constants } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { join, resolve, dirname, relative, sep, basename } from 'node:path';

const digest = async (path) => {
  const h = createHash('sha256');
  for await (const b of createReadStream(path)) h.update(b);
  return h.digest('hex');
};
export async function syncPath(root, name) {
  if (
    typeof name !== 'string' ||
    !name ||
    name.length > 220 ||
    [...name].some((c) => c.charCodeAt(0) < 32) ||
    name.includes('\\') ||
    name
      .split('/')
      .some(
        (p) =>
          !p ||
          p === '.' ||
          p === '..' ||
          /[<>:"|?*]/.test(p) ||
          /[. ]$/.test(p) ||
          /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(p),
      )
  )
    throw Error('Unsafe synchronized filename.');
  const path = resolve(root, ...name.split('/')),
    rel = relative(root, path);
  if (!rel || rel.startsWith('..' + sep) || rel === '..' || resolve(root) === path)
    throw Error('File is outside the synchronized folder.');
  let current = root;
  for (const part of ['', ...name.split('/')]) {
    if (part) current = join(current, part);
    try {
      if ((await lstat(current)).isSymbolicLink())
        throw Error('Linked folders are not synchronized.');
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
    }
  }
  return path;
}

// Deliberately preserve previous media versions: editing a synchronized medium
// imports a new immutable asset instead of silently changing a rendered project.
export async function desktopCloudSync({ root, stateDir, request }) {
  await mkdir(root, { recursive: true });
  root = await realpath(root);
  await mkdir(stateDir, { recursive: true, mode: 0o700 });
  const indexPath = join(stateDir, 'sync.json');
  let index = { files: {}, uploads: {}, paused: false };
  try {
    index = JSON.parse(await readFile(indexPath, 'utf8'));
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
  if (!index.files || !index.uploads) throw Error('Invalid synchronization index.');
  let task = null,
    closed = false,
    controller,
    timer;
  const hashes = new Map();
  async function localDigest(path) {
    const info = await lstat(path);
    if (
      !info.isFile() ||
      info.isSymbolicLink() ||
      (await realpath(path)).toLowerCase() !== resolve(path).toLowerCase()
    )
      throw Error('Only regular files in the selected folder can be synchronized.');
    const version = info.size + ':' + info.mtimeMs + ':' + info.ctimeMs,
      cached = hashes.get(path);
    if (cached?.version === version) return cached.sha256;
    const sha256 = await digest(path);
    hashes.set(path, { version, sha256 });
    return sha256;
  }
  const state = {
    status: index.paused ? 'paused' : 'checking',
    folder: root,
    current: '',
    transferred: 0,
    total: 0,
    files: 0,
    error: '',
    checkedAt: null,
  };
  const save = async () => {
    await writeFile(indexPath + '.pending', JSON.stringify(index), { mode: 0o600 });
    await rename(indexPath + '.pending', indexPath);
  };
  const check = () => {
    if (closed || index.paused) throw Error('Synchronization paused.');
    controller.signal.throwIfAborted();
  };
  const fetchFile = async (url, options = {}) => {
    check();
    if (
      !/^\/api\/(cloud\/|projects\/|exports\/)/.test(url) ||
      url.includes('..') ||
      url.includes('#')
    )
      throw Error('Invalid cloud file address.');
    const response = await request(url, {
      ...options,
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(60000)]),
      redirect: 'error',
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw Error(data.error || 'Cloud unavailable (' + response.status + ').');
    }
    return response;
  };
  const json = async (url, method, value) =>
    (
      await fetchFile(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(value),
      })
    ).json();
  async function upload(path, projectId, limit) {
    const info = await stat(path),
      sha256 = await localDigest(path);
    check();
    if (!info.size || info.size > limit)
      throw Error('Media must be between 1 byte and 250 MB: ' + basename(path));
    const identity = relative(root, path).replaceAll('\\', '/') + ':' + sha256;
    const entry = (index.uploads[identity] ||= { id: randomUUID(), complete: false });
    if (entry.complete) return entry.id;
    await save();
    const url = '/api/cloud/uploads/' + entry.id;
    const status = await json(url, 'POST', {
      projectId,
      name: basename(path),
      size: info.size,
      sha256,
    });
    let offset = status.offset;
    if (!Number.isSafeInteger(offset) || offset < 0 || offset > info.size)
      throw Error('Invalid upload offset.');
    state.current = basename(path);
    state.total = info.size;
    state.transferred = offset;
    if (!status.complete) {
      const handle = await open(path, 'r');
      try {
        while (offset < info.size) {
          check();
          const buffer = Buffer.alloc(Math.min(4 * 1024 * 1024, info.size - offset));
          const { bytesRead } = await handle.read(buffer, 0, buffer.length, offset);
          if (bytesRead !== buffer.length) throw Error('File changed during upload.');
          const response = await fetchFile(url, {
            method: 'PATCH',
            headers: {
              'Content-Type': 'application/octet-stream',
              'Content-Length': String(bytesRead),
              'Upload-Offset': String(offset),
            },
            body: buffer,
          });
          const progress = await response.json();
          if (progress.offset !== offset + bytesRead) throw Error('Invalid upload acknowledgment.');
          offset += bytesRead;
          state.transferred = offset;
        }
      } finally {
        await handle.close();
      }
      if ((await localDigest(path)) !== sha256)
        throw Error('File changed during upload. It will be retried.');
      await json(url, 'PUT', {});
    }
    entry.complete = true;
    index.files[entry.id] = { path: relative(root, path).replaceAll('\\', '/'), sha256 };
    await save();
    return entry.id;
  }
  async function download(file, path) {
    const partial = join(stateDir, file.id + '.part');
    let offset = (await stat(partial).catch(() => ({ size: 0 }))).size;
    if (offset > file.size) {
      await unlink(partial);
      offset = 0;
    }
    state.current = file.path;
    state.transferred = offset;
    state.total = file.size;
    if (offset < file.size) {
      const response = await fetchFile(file.url, {
        headers: offset ? { Range: 'bytes=' + offset + '-' } : {},
      });
      if (offset && response.status !== 206) {
        await response.body?.cancel();
        await unlink(partial).catch(() => {});
        throw Error('Download must restart: server did not resume the file.');
      }
      if (
        offset &&
        response.headers.get('content-range') !== `bytes ${offset}-${file.size - 1}/${file.size}`
      ) {
        await response.body?.cancel();
        throw Error('Invalid download range.');
      }
      const handle = await open(partial, offset ? 'a' : 'w', 0o600);
      try {
        for await (const chunk of response.body) {
          check();
          offset += chunk.length;
          if (offset > file.size) throw Error('Download exceeds expected size.');
          await handle.write(chunk);
          state.transferred = offset;
        }
        await handle.sync();
      } finally {
        await handle.close();
      }
    }
    if (offset !== file.size || (await digest(partial)) !== file.sha256) {
      await unlink(partial).catch(() => {});
      throw Error('Download integrity check failed.');
    }
    check();
    await mkdir(dirname(path), { recursive: true });
    await syncPath(root, file.path);
    // Never overwrite a file created or edited while the download was running.
    const staged = join(dirname(path), '.cavalry-' + randomUUID() + '.pending');
    try {
      await copyFile(partial, staged, constants.COPYFILE_EXCL);
      check();
      await syncPath(root, file.path);
      await link(staged, path); // Atomic publication on the target volume; EEXIST preserves concurrent edits.
    } finally {
      await unlink(staged).catch(() => {});
    }
    await unlink(partial);
  }
  async function run() {
    check();
    state.status = 'syncing';
    state.error = '';
    const manifest = await (await fetchFile('/api/cloud/manifest')).json();
    if (
      !Array.isArray(manifest.files) ||
      manifest.files.length > 5000 ||
      !Array.isArray(manifest.projects) ||
      !Number.isSafeInteger(manifest.limits?.maxFile) ||
      manifest.limits.maxFile < 1 ||
      manifest.limits.maxFile > 250_000_000
    )
      throw Error('Invalid cloud manifest.');
    const paths = new Set();
    let available = 0;
    for (const file of manifest.files) {
      if (
        !/^[a-f0-9-]{36}$/.test(file.id) ||
        !/^[a-f0-9]{64}$/.test(file.sha256) ||
        !Number.isSafeInteger(file.size) ||
        file.size < 1 ||
        file.size > 2_000_000_000 ||
        typeof file.path !== 'string' ||
        paths.has(file.path.toLowerCase())
      )
        throw Error('Invalid cloud file.');
      paths.add(file.path.toLowerCase());
      check();
      let path = await syncPath(root, file.path),
        previous = index.files[file.id];
      if (previous && previous.path !== file.path) {
        const old = await syncPath(root, previous.path);
        const info = await stat(old).catch(() => null);
        if (
          info?.isFile() &&
          (await localDigest(old)) === previous.sha256 &&
          !(await stat(path).catch(() => null))
        ) {
          await mkdir(dirname(path), { recursive: true });
          await syncPath(root, file.path);
          await link(old, path);
          await unlink(old);
        }
      }
      const existing = await lstat(path).catch((e) => {
        if (e.code === 'ENOENT') return null;
        throw e;
      });
      if (existing) {
        if (!existing.isFile()) throw Error('A folder blocks synchronization: ' + file.path);
        if ((await localDigest(path)) !== file.sha256) {
          const uploaded =
            file.kind === 'media'
              ? await upload(path, file.projectId, manifest.limits.maxFile)
              : null;
          const conflict = path + '.local-' + randomUUID().slice(0, 8);
          await link(path, conflict);
          await unlink(path);
          if (uploaded && index.files[uploaded]) {
            index.files[uploaded].path = relative(root, conflict).replaceAll('\\', '/');
            await save();
          }
          await download(file, path);
        }
      } else if (previous?.sha256 === file.sha256 && previous.path === file.path) {
        // Local deletion frees this copy only. Remote project media is retained.
        continue;
      } else await download(file, path);
      if (previous?.path !== file.path || previous?.sha256 !== file.sha256) {
        index.files[file.id] = { path: file.path, sha256: file.sha256 };
        await save();
      }
      available++;
    }
    // Files absent from a complete manifest stay local. A deleted project cannot wipe a PC folder.
    const trackedPaths = new Set(Object.values(index.files).map((file) => file.path.toLowerCase()));
    for (const name of manifest.ignoredPaths || []) {
      await syncPath(root, name);
      trackedPaths.add(name.toLowerCase());
    }
    for (const project of manifest.projects) {
      if (!/^[a-f0-9-]{36}$/.test(project.id)) throw Error('Invalid project identity.');
      const folder = await syncPath(root, project.path);
      await mkdir(folder, { recursive: true });
      for (const item of await readdir(folder, { withFileTypes: true })) {
        check();
        if (
          !item.isFile() ||
          !/\.(png|jpe?g|webp|gif|bmp|avif|mp4|mov|webm|m4v|avi|mp3|wav|m4a|aac|flac|ogg|opus)$/i.test(
            item.name,
          )
        )
          continue;
        const name = project.path + '/' + item.name;
        if (paths.has(name.toLowerCase()) || trackedPaths.has(name.toLowerCase())) continue;
        await upload(await syncPath(root, name), project.id, manifest.limits.maxFile);
      }
    }
    state.files = available;
    state.checkedAt = Date.now();
    state.current = '';
    state.status = 'synced';
  }
  function tick() {
    if (task || closed || index.paused) return task || Promise.resolve();
    controller = new AbortController();
    task = run()
      .catch((e) => {
        if (!closed && !index.paused) {
          state.status = 'error';
          state.error = e.message;
        }
      })
      .finally(() => {
        task = null;
      });
    return task;
  }
  timer = setInterval(() => void tick(), 15000);
  timer.unref();
  void tick();
  return {
    snapshot: () => ({ ...state }),
    async file(id) {
      const entry = index.files[id];
      if (!entry) return null;
      const path = await syncPath(root, entry.path);
      return (await lstat(path).catch(() => null))?.isFile() ? path : null;
    },
    refresh: tick,
    async pause(value) {
      index.paused = value;
      if (value) {
        controller?.abort();
        await task;
        state.status = 'paused';
      }
      await save();
      if (!value) void tick();
    },
    async close() {
      closed = true;
      clearInterval(timer);
      controller?.abort();
      await task;
    },
  };
}
