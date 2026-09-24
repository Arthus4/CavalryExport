import { mkdir, readFile, writeFile, rename, lstat, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { HttpError } from './byoc/http.mjs';

export const fileLabel = (value) => {
  let name = String(value || '')
    .replace(/[<>:"/\\|?*]/g, '_')
    .split('')
    .map((character) => (character.charCodeAt(0) < 32 ? '_' : character))
    .join('')
    .trim()
    .replace(/[. ]+$/, '')
    .slice(0, 100);
  if (!name) name = 'Project';
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)) name = 'Project ' + name;
  return name.slice(0, 100).replace(/[. ]+$/, '');
};

// IDs stay in private state; Explorer displays human-readable project names.
// Serialize folder renames and the index so concurrent polls cannot split a project.
export async function projectFolders(root, stateDir) {
  await mkdir(root, { recursive: true });
  const canonical = await realpath(root),
    index = join(stateDir, 'project-folders.json');
  let names = {};
  try {
    names = JSON.parse(await readFile(index, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  if (!names || typeof names !== 'object' || Array.isArray(names))
    throw Error('Invalid project folder index.');
  let queue = Promise.resolve();
  const same = (a, b) =>
    process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
  async function directory(path) {
    const info = await lstat(path);
    if (!info.isDirectory() || info.isSymbolicLink() || !same(await realpath(path), path))
      throw new HttpError(403, 'Project folders cannot be links.');
  }
  return (project) => {
    const work = queue.then(async () => {
      if (!/^[a-f0-9-]{36}$/.test(project?.id) || typeof project.name !== 'string')
        throw new HttpError(400, 'Invalid project folder.');
      if (!same(await realpath(root), canonical))
        throw new HttpError(403, 'Working folder changed.');
      const previous = names[project.id];
      if (previous && (typeof previous !== 'string' || fileLabel(previous) !== previous))
        throw Error('Invalid project folder index.');
      let name = fileLabel(project.name);
      const old = previous && join(canonical, previous);
      async function occupied(candidate) {
        if (old && same(old, candidate)) return false;
        try {
          await lstat(candidate);
          return true;
        } catch (error) {
          if (error.code === 'ENOENT') return false;
          throw error;
        }
      }
      if (await occupied(join(canonical, name))) name = name.slice(0, 60) + ' (' + project.id + ')';
      const path = join(canonical, name);
      if (await occupied(path)) throw new HttpError(409, 'Project folder name is already in use.');
      if (old && !same(old, path)) {
        try {
          await directory(old);
          await rename(old, path);
        } catch (error) {
          if (error.code !== 'ENOENT') throw error;
        }
      }
      await mkdir(path, { recursive: true });
      await directory(path);
      const folders = { root: path, media: join(path, 'Medias'), exports: join(path, 'Renders') };
      for (const child of [folders.media, folders.exports]) {
        await mkdir(child, { recursive: true });
        await directory(child);
      }
      if (names[project.id] !== name) {
        names[project.id] = name;
        await mkdir(stateDir, { recursive: true });
        await writeFile(index + '.pending', JSON.stringify(names), { mode: 0o600 });
        await rename(index + '.pending', index);
      }
      return folders;
    });
    queue = work.catch(() => {});
    return work;
  };
}
