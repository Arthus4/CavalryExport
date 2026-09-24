import { mkdir, open, rename, unlink, lstat, readdir } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, basename } from 'node:path';

function version(value) {
  const match =
    typeof value === 'string' &&
    /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-beta\.(0|[1-9]\d*))?$/.exec(value);
  if (!match || !match.slice(1).every((n) => n === undefined || Number.isSafeInteger(Number(n))))
    return null;
  return match.slice(1).map((n) => (n === undefined ? Infinity : Number(n)));
}
export function updateRelease(manifest, current) {
  const installed = version(current);
  if (!installed) throw Error('Invalid installed version.');
  const item = manifest?.packages?.find((p) => p.platform === 'windows-app');
  if (!item) return null;
  const next = version(item.version);
  if (
    !next ||
    ![
      'Cavalry-Companion-Setup-' + item.version + '.exe',
      'Cavalry-Setup-' + item.version + '.exe',
    ].includes(item.file) ||
    item.url !== '/api/distributions/windows-app' ||
    !/^[a-f0-9]{64}$/.test(item.sha256) ||
    !Number.isSafeInteger(item.bytes) ||
    item.bytes <= 0 ||
    item.bytes > 4 * 1024 ** 3
  )
    throw Error('Invalid update release.');
  if (installed[3] === Infinity && next[3] !== Infinity) return null;
  const different = next.findIndex((n, i) => n !== installed[i]);
  return different >= 0 && next[different] > installed[different]
    ? { version: item.version, file: item.file, bytes: item.bytes, sha256: item.sha256 }
    : null;
}

// The caller supplies an authenticated fetch to ONE fixed platform. No URL,
// path, command or installer arguments are accepted from the renderer.
export function desktopUpdates({ current, dir, request, launch, now = Date.now }) {
  let release = null,
    task = null,
    controller = null,
    file = null,
    closed = false;
  const state = {
    current,
    status: 'idle',
    version: null,
    bytes: 0,
    downloaded: 0,
    checkedAt: null,
    error: '',
  };
  const snapshot = () => ({ ...state });
  async function verified(path, item) {
    const info = await lstat(path);
    if (!info.isFile() || info.isSymbolicLink() || info.size !== item.bytes)
      throw Error('Update verification failed. Download again.');
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(path)) hash.update(chunk);
    if (hash.digest('hex') !== item.sha256)
      throw Error('Update verification failed. Download again.');
  }
  async function prune(keep) {
    for (const name of await readdir(dir))
      if (name !== basename(keep) && /^cavalry-update-[a-f0-9]{64}\.exe(?:\.pending)?$/.test(name))
        await unlink(join(dir, name)).catch(() => {}); // A previous installer may still be open.
  }
  function begin(status, work) {
    if (task) return task;
    if (closed) return Promise.resolve();
    state.status = status;
    state.error = '';
    controller = new AbortController();
    task = work(controller.signal)
      .catch(() => {
        if (!closed) {
          state.status = 'error';
          state.error =
            'Update unavailable or verification failed. Check your connection and try again.';
        }
      })
      .finally(() => {
        task = null;
        controller = null;
      });
    return task;
  }
  return {
    snapshot,
    check(force = false) {
      if (
        task ||
        (!force &&
          (state.status === 'ready' ||
            (state.checkedAt !== null && now() - state.checkedAt < 6 * 3600000)))
      )
        return task || Promise.resolve();
      return begin('checking', async (signal) => {
        state.checkedAt = now();
        const response = await request('/api/distributions', {
          signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
        });
        if (!response.ok) throw Error('Update check failed.');
        let text = '';
        for await (const part of response.body) {
          text += Buffer.from(part).toString('utf8');
          if (text.length > 65536) throw Error('Invalid update manifest.');
        }
        release = updateRelease(JSON.parse(text), current);
        file = null;
        Object.assign(state, {
          status: release ? 'available' : 'current',
          version: release?.version ?? null,
          bytes: release?.bytes ?? 0,
          downloaded: 0,
          checkedAt: now(),
        });
      });
    },
    download() {
      if (task || !release || state.status === 'ready') return task || Promise.resolve();
      const item = { ...release };
      return begin('downloading', async (signal) => {
        await mkdir(dir, { recursive: true, mode: 0o700 });
        if ((await lstat(dir)).isSymbolicLink()) throw Error('Linked update directory refused.');
        const target = join(dir, 'cavalry-update-' + item.sha256 + '.exe'),
          pending = target + '.pending';
        file = null;
        state.downloaded = 0;
        try {
          await verified(target, item);
          await prune(target);
          file = target;
          state.downloaded = item.bytes;
          state.status = 'ready';
          return;
        } catch {}
        await unlink(pending).catch((e) => {
          if (e.code !== 'ENOENT') throw e;
        });
        const response = await request('/api/distributions/windows-app', {
          signal: AbortSignal.any([signal, AbortSignal.timeout(15 * 60000)]),
        });
        if (
          !response.ok ||
          (response.headers.has('content-length') &&
            Number(response.headers.get('content-length')) !== item.bytes)
        ) {
          await response.body?.cancel();
          throw Error('Update changed. Check again.');
        }
        const stream = await open(pending, 'wx', 0o600),
          hash = createHash('sha256');
        try {
          for await (const part of response.body) {
            signal.throwIfAborted();
            const chunk = Buffer.from(part);
            state.downloaded += chunk.length;
            if (state.downloaded > item.bytes) throw Error('Oversized update.');
            hash.update(chunk);
            await stream.writeFile(chunk);
          }
          if (state.downloaded !== item.bytes || hash.digest('hex') !== item.sha256)
            throw Error('Update verification failed.');
          await stream.sync();
          await stream.close();
          await rename(pending, target);
          await prune(target);
          file = target;
          state.status = 'ready';
        } finally {
          await stream.close();
          await unlink(pending).catch((e) => {
            if (e.code !== 'ENOENT') throw e;
          });
        }
      });
    },
    install() {
      if (task || state.status !== 'ready' || !file || !release) return task || Promise.resolve();
      return begin('installing', async () => {
        await verified(file, release);
        await launch(file);
      });
    },
    async close() {
      closed = true;
      controller?.abort();
      await task;
    },
  };
}
