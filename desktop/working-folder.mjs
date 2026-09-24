import { mkdir, readdir, lstat, realpath, copyFile, unlink, rmdir } from 'node:fs/promises';
import { createReadStream, constants } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, join, relative, sep, dirname, basename } from 'node:path';

export const legacyWorkingFiles = (workspace, storage, folder) =>
  !folder
    ? workspace
    : workspace === storage
      ? folder
      : join(folder, 'Accounts', basename(workspace));
export const workingFiles = (workspace, storage, folder) =>
  !folder || workspace === storage
    ? join(folder || workspace, 'Cavalry Export')
    : join(folder, 'Cavalry Export', 'Accounts', basename(workspace));
export const privateMedia = (workspace, storage, media) =>
  workspace === storage
    ? media
    : join(workspace, media === join(storage, 'media') ? 'media' : 'files/media');
const hash = async (path) => {
  const value = createHash('sha256');
  for await (const chunk of createReadStream(path)) value.update(chunk);
  return value.digest('hex');
};
const comparable = (path) => (process.platform === 'win32' ? path.toLowerCase() : path);
const same = (a, b) => comparable(a) === comparable(b);
const inside = (root, path) =>
  same(path, root) || comparable(path).startsWith(comparable(root) + sep);

// Copy and verify first. Originals are removed only after the caller has saved
// the new location and reopened the companion. A failed switch keeps the source.
export async function prepareWorkingFolder(source, target) {
  source = resolve(source);
  target = resolve(target);
  if (same(source, target)) return async () => {};
  await mkdir(target, { recursive: true });
  source = await realpath(source).catch((error) => {
    if (error.code === 'ENOENT') return source;
    throw error;
  });
  target = await realpath(target);
  if (same(source, target)) return async () => {};
  const plans = [],
    directories = [];
  for (const name of ['Projects', 'Template', 'Medias', 'Exports', 'Renders']) {
    const from = join(source, name),
      to = join(target, name === 'Exports' ? 'Renders' : name);
    if (inside(from, target) || inside(to, source))
      throw Error('Choose a working folder outside the existing media folders.');
    async function walk(path) {
      const info = await lstat(path);
      if (info.isSymbolicLink() || !same(await realpath(path), path))
        throw Error('Linked folders cannot be moved.');
      if (info.isDirectory()) {
        directories.push(path);
        for (const entry of await readdir(path)) await walk(join(path, entry));
      } else if (info.isFile()) {
        const destination = join(to, relative(from, path)),
          digest = await hash(path);
        if (!inside(from, path) || !inside(to, destination))
          throw Error('Invalid working folder path.');
        try {
          const existing = await lstat(destination);
          if (
            !existing.isFile() ||
            existing.isSymbolicLink() ||
            (await hash(destination)) !== digest
          )
            throw Error(
              'The destination already contains a different file: ' + relative(source, path),
            );
        } catch (e) {
          if (e.code !== 'ENOENT') throw e;
        }
        plans.push({ source: path, destination, digest });
      }
    }
    try {
      await walk(from);
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
    }
  }
  for (const name of ['Projects', 'Template']) {
    const directory = join(target, name);
    await mkdir(directory, { recursive: true });
    if (!same(await realpath(directory), directory))
      throw Error('Destination must not be a linked folder.');
  }
  for (const plan of plans) {
    await mkdir(dirname(plan.destination), { recursive: true });
    if (!same(await realpath(dirname(plan.destination)), dirname(plan.destination)))
      throw Error('Destination must not be a linked folder.');
    try {
      await copyFile(plan.source, plan.destination, constants.COPYFILE_EXCL);
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
    }
    if ((await hash(plan.destination)) !== plan.digest)
      throw Error('Working folder copy could not be verified. Originals have been kept.');
  }
  return async () => {
    for (const plan of plans) {
      // A file edited during the switch is kept in its original location.
      if (
        same(await realpath(plan.source), plan.source) &&
        same(await realpath(plan.destination), plan.destination) &&
        (await hash(plan.source)) === plan.digest &&
        (await hash(plan.destination)) === plan.digest
      )
        await unlink(plan.source);
    }
    for (const directory of directories.reverse()) await rmdir(directory).catch(() => {});
  };
}
