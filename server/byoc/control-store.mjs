import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { join } from 'node:path';
export async function controlStore(dir) {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const file = join(dir, 'registry.json');
  let state;
  try {
    state = JSON.parse(await readFile(file, 'utf8'));
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
    state = { schema: 1, nodes: [], projects: [] };
  }
  if (state.schema !== 1) throw Error('Unsupported registry schema.');
  let queue = Promise.resolve();
  return {
    read: () => structuredClone(state),
    change(fn) {
      const task = queue.then(async () => {
        const draft = structuredClone(state),
          result = await fn(draft);
        await writeFile(file + '.pending', JSON.stringify(draft), {
          mode: 0o600,
        });
        await rename(file + '.pending', file);
        state = draft;
        return result;
      });
      queue = task.catch(() => {});
      return task;
    },
  };
}
