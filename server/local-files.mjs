import { mkdir, readdir, lstat, realpath, open, copyFile, stat } from 'node:fs/promises';
import { constants, createReadStream } from 'node:fs';
import { join, basename, extname } from 'node:path';
import { createHash } from 'node:crypto';
import { HttpError } from './byoc/http.mjs';
import { mediaSignature } from './byoc/upload.mjs';
import { inspectMedia } from './montage-export.mjs';
import { projectFolders, fileLabel } from './project-folders.mjs';

export const mediaType = (name) =>
  /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(name)
    ? 'image'
    : /\.(mp4|mov|webm|m4v|avi)$/i.test(name)
      ? 'video'
      : /\.(mp3|wav|m4a|aac|flac|ogg|opus)$/i.test(name)
        ? 'music'
        : null;

// These are the only directories exposed by the companion. Never follow a
// shortcut/junction/symlink to another location on the user's computer.
export async function localFiles(root, owner, stateDir = root) {
  const paths = {
    media: join(root, 'Medias'),
    exports: join(root, 'Renders'),
    motion: join(root, 'Template'),
    projects: join(root, 'Projects'),
  };
  for (const path of [paths.motion, paths.projects]) {
    await mkdir(path, { recursive: true });
    if ((await lstat(path)).isSymbolicLink())
      throw new HttpError(403, 'Local media folders cannot be links.');
  }
  const projectDirectory = await projectFolders(paths.projects, join(stateDir, 'files-state'));
  const cache = new Map();
  const checkOwner = (email) => {
    if (email !== owner) throw new HttpError(403, 'Workspace account required.');
  };
  async function file(directory, name) {
    if (
      typeof name !== 'string' ||
      !name ||
      name.length > 200 ||
      /[\\/:]/.test(name) ||
      [...name].some((c) => c.charCodeAt(0) < 32) ||
      name === '.' ||
      name === '..'
    )
      throw new HttpError(400, 'Invalid local filename.');
    const canonical = await realpath(directory);
    if (canonical.toLowerCase() !== directory.toLowerCase())
      throw new HttpError(403, 'Local folder changed. Reopen the companion.');
    const path = join(directory, name),
      info = await lstat(path);
    if (
      !info.isFile() ||
      info.isSymbolicLink() ||
      (await realpath(path)).toLowerCase() !== join(canonical, name).toLowerCase()
    )
      throw new HttpError(403, 'Only regular files inside the local folder are allowed.');
    if (!info.size || info.size > 250_000_000)
      throw new HttpError(413, 'Local media must be between 1 byte and 250 MB.');
    return { path, info };
  }
  return {
    paths,
    async project(email, project) {
      checkOwner(email);
      return projectDirectory(project);
    },
    async directRenderPath(email, job) {
      checkOwner(email);
      await mkdir(paths.exports, { recursive: true });
      if ((await lstat(paths.exports)).isSymbolicLink())
        throw new HttpError(403, 'Invalid render folder.');
      return join(
        paths.exports,
        fileLabel(job.name) + ' - ' + job.id + (job.format === 'zip' ? '.zip' : '.mp4'),
      );
    },
    async renderPath(email, project, job) {
      const folders = await this.project(email, project);
      return join(
        folders.exports,
        fileLabel(job.name || project.name) + ' - ' + job.format + ' - ' + job.id + '.mp4',
      );
    },
    async motionFile(name) {
      if (!mediaType(name) && !/\.(svg|csv|ttf|otf|woff2?)$/i.test(name))
        throw new HttpError(415, 'Unsupported motion asset.');
      return (await file(paths.motion, name)).path;
    },
    async motion(email, name) {
      checkOwner(email);
      if (!mediaType(name) && !/\.(svg|csv|ttf|otf|woff2?)$/i.test(name))
        throw new HttpError(415, 'Unsupported motion asset.');
      return (await file(paths.motion, name)).path;
    },
    async scan(email, project) {
      checkOwner(email);
      const { media } = await projectDirectory(project);
      const entries = await readdir(media, { withFileTypes: true });
      const files = [],
        errors = [];
      for (const entry of entries.filter((e) => e.isFile() && mediaType(e.name)).slice(0, 200)) {
        try {
          const { path, info } = await file(media, entry.name);
          const key = path + ':' + info.size + ':' + info.mtimeMs;
          let item = cache.get(key);
          if (!item) {
            const handle = await open(path, 'r'),
              head = Buffer.alloc(32);
            try {
              await handle.read(head, 0, 32, 0);
            } finally {
              await handle.close();
            }
            const type = mediaType(entry.name);
            mediaSignature(head, type);
            const hash = createHash('sha256');
            for await (const chunk of createReadStream(path)) hash.update(chunk);
            const after = await stat(path);
            if (after.size !== info.size || after.mtimeMs !== info.mtimeMs) continue;
            item = {
              path,
              name: entry.name,
              type,
              size: info.size,
              sha256: hash.digest('hex'),
              ...(await inspectMedia(path, type)),
            };
            if (cache.size > 200) cache.clear();
            cache.set(key, item);
          }
          files.push(item);
        } catch {
          errors.push(entry.name);
        }
      }
      return { files, errors };
    },
    async publish(email, path, name, sha256, project) {
      checkOwner(email);
      const { media } = await projectDirectory(project);
      const safe = basename(name.replaceAll('\\', '/'))
        .replace(/[<>:"|?*]/g, '_')
        .split('')
        .map((c) => (c.charCodeAt(0) < 32 ? '_' : c))
        .join('')
        .slice(0, 180);
      if (!mediaType(safe)) throw new HttpError(415, 'Unsupported media filename.');
      const extension = extname(safe);
      if ((await realpath(media)).toLowerCase() !== media.toLowerCase())
        throw new HttpError(403, 'Local folder changed.');
      try {
        await copyFile(path, join(media, safe), constants.COPYFILE_EXCL);
        return join(media, safe);
      } catch (e) {
        if (e.code !== 'EEXIST') throw e;
      }
      const existing = await file(media, safe),
        digest = createHash('sha256');
      for await (const chunk of createReadStream(existing.path)) digest.update(chunk);
      if (digest.digest('hex') === sha256) return existing.path;
      const target = safe.slice(0, -extension.length) + '-' + sha256.slice(0, 12) + extension;
      try {
        await copyFile(path, join(media, target), constants.COPYFILE_EXCL);
      } catch (e) {
        if (e.code !== 'EEXIST') throw e;
        const existing = await file(media, target),
          digest = createHash('sha256');
        for await (const chunk of createReadStream(existing.path)) digest.update(chunk);
        if (digest.digest('hex') !== sha256)
          throw new HttpError(409, 'A different file already uses this media name.');
      }
      return join(media, target);
    },
  };
}
