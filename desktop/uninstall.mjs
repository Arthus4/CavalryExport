import { readFile, writeFile, rename, lstat, rm } from 'node:fs/promises';
import { join, resolve, dirname, parse, isAbsolute } from 'node:path';
import { unregisterExplorerFolder } from './explorer-folder.mjs';

async function plainPath(path) {
  for (let current = resolve(path); ; current = dirname(current)) {
    try {
      if ((await lstat(current)).isSymbolicLink())
        throw Error('Refusing to delete through a linked folder.');
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
    }
    if (current === parse(current).root) break;
  }
}
export async function rememberWorkspace(stateDir, folder) {
  const file = join(stateDir, 'desktop-folders.json');
  let folders = [];
  try {
    folders = JSON.parse(await readFile(file, 'utf8'));
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
  if (!Array.isArray(folders) || folders.some((f) => typeof f !== 'string' || !isAbsolute(f)))
    throw Error('Invalid workspace history.');
  const path = resolve(folder);
  if (folders.some((f) => resolve(f).toLowerCase() === path.toLowerCase())) return;
  await writeFile(file + '.pending', JSON.stringify([...folders, path]), { mode: 0o600 });
  await rename(file + '.pending', file);
}
export async function cleanupDesktop(localAppData) {
  if (!localAppData || !isAbsolute(localAppData))
    throw Error('Local application directory is unavailable.');
  const base = resolve(localAppData),
    state = join(base, 'Cavalry Node'),
    cache = join(base, 'Cavalry', 'Runtime');
  await plainPath(state);
  await plainPath(cache);
  const folders = [];
  for (const [name, history] of [
    ['desktop-folders.json', true],
    ['desktop-location.json', false],
  ]) {
    try {
      const value = JSON.parse(await readFile(join(state, name), 'utf8'));
      const values = history ? value : value.folder === null ? [] : [value.folder];
      if (!Array.isArray(values) || values.some((v) => typeof v !== 'string' || !isAbsolute(v)))
        throw Error('Invalid workspace location.');
      folders.push(...values);
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
    }
  }
  const targets = [state, cache];
  for (const folder of new Set(folders.map((f) => resolve(f)))) {
    // Only Cavalry's three managed subdirectories, never the selected parent.
    if (folder === parse(folder).root || folder === base) throw Error('Unsafe workspace location.');
    const marker = join(folder, '.cavalry', 'desktop-owner');
    await plainPath(marker);
    try {
      const owner = JSON.parse(await readFile(marker, 'utf8'));
      if (typeof owner.email !== 'string' || !owner.email.includes('@'))
        throw Error('Workspace ownership marker is invalid.');
    } catch (e) {
      if (e.code === 'ENOENT') continue;
      throw e;
    }
    targets.push(...['.cavalry', 'media', 'renders'].map((name) => join(folder, name)));
  }
  // Validate every target before deleting anything. Junctions are never followed.
  for (const target of targets) await plainPath(target);
  if (process.env.LOCALAPPDATA && base === resolve(process.env.LOCALAPPDATA))
    await unregisterExplorerFolder();
  for (const target of targets.filter((p) => p !== state))
    await rm(target, { recursive: true, force: true, maxRetries: 3, retryDelay: 300 });
  // Keep the folder inventory until all other deletions succeed, allowing retry.
  await rm(state, { recursive: true, force: true, maxRetries: 3, retryDelay: 300 });
}
