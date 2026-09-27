import { mkdir, readFile, writeFile, rename, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { body, send, origin, id, hash, object, HttpError } from './http.mjs';
import { validateProject } from './project-model.mjs';

// Only montage documents live here. There is no asset or render endpoint.
export function accountProjectRepository(dir, { now = Date.now } = {}) {
  const retention = 30 * 86400000;
  const queues = new Map();
  const folder = (owner) => join(dir, hash(owner));
  const path = (owner, key) => {
    if (!id(key)) throw new HttpError(400, 'Invalid project.');
    return join(folder(owner), key + '.json');
  };
  const read = async (owner, key) => {
    try {
      return JSON.parse(await readFile(path(owner, key), 'utf8'));
    } catch (e) {
      if (e.code === 'ENOENT') return null;
      throw e;
    }
  };
  const write = async (owner, key, value) => {
    await mkdir(folder(owner), { recursive: true, mode: 0o700 });
    const pending = path(owner, key) + '.pending';
    try {
      await writeFile(pending, JSON.stringify(value), { mode: 0o600 });
      await rename(pending, path(owner, key));
    } finally {
      await rm(pending, { force: true });
    }
  };
  const serialKey = (key, fn) => {
    const owner = key;
    const task = (queues.get(owner) || Promise.resolve()).catch(() => {}).then(fn);
    queues.set(owner, task);
    void task
      .finally(() => {
        if (queues.get(owner) === task) queues.delete(owner);
      })
      .catch(() => {});
    return task;
  };
  const serial = (owner, fn) => serialKey(hash(owner), fn);
  const sweep = async () => {
    const owners = await readdir(dir).catch((e) => {
      if (e.code === 'ENOENT') return [];
      throw e;
    });
    for (const owner of owners.filter((name) => /^[a-f0-9]{64}$/.test(name))) {
      await serialKey(owner, async () => {
        const root = join(dir, owner);
        for (const name of await readdir(root)) {
          if (!/^[a-f0-9-]{36}\.json$/.test(name)) continue;
          const target = join(root, name);
          const p = JSON.parse(await readFile(target, 'utf8'));
          if (!p.deleted || !p.document || p.deletedAt + retention > now()) continue;
          await writeFile(
            target + '.pending',
            JSON.stringify({ schema: 1, deleted: true, revision: p.revision }),
            { mode: 0o600 },
          );
          await rename(target + '.pending', target);
        }
      });
    }
  };
  const cleanup = setInterval(() => void sweep().catch(console.error), 3600000);
  cleanup.unref?.();
  void sweep().catch(console.error);
  const list = async (owner, trash = false) => {
    let names;
    try {
      names = await readdir(folder(owner));
    } catch (e) {
      if (e.code === 'ENOENT') return [];
      throw e;
    }
    const items = await Promise.all(
      names.filter((n) => /^[a-f0-9-]{36}\.json$/.test(n)).map((n) => read(owner, n.slice(0, -5))),
    );
    return items
      .filter(
        (p) =>
          p && (trash ? p.deleted && p.document && p.deletedAt + retention > now() : !p.deleted),
      )
      .map((p) => ({
        ...p.document,
        revision: p.revision,
        ...(p.deleted ? { trashedAt: p.deletedAt } : {}),
      }))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  };
  const save = (owner, project, expected, importing = false) =>
    serial(owner, async () => {
      const previous = await read(owner, project.id);
      if (importing && previous)
        return previous.deleted
          ? { deleted: true }
          : { ...previous.document, revision: previous.revision };
      if (
        expected === null
          ? !!previous
          : !previous || previous.deleted || previous.revision !== expected
      )
        throw new HttpError(
          409,
          'Project changed. Reload before editing; your local changes were not overwritten.',
        );
      if (!previous && (await list(owner)).length >= 200)
        throw new HttpError(409, 'The 200-project limit was reached.');
      const value = {
        schema: 1,
        document: project,
        revision: randomUUID(),
        history: previous ? [...(previous.history || []), previous.document].slice(-20) : [],
      };
      await write(owner, project.id, value);
      return { ...project, revision: value.revision };
    });
  return {
    list,
    purgeTrash: sweep,
    listTrash: (owner) => list(owner, true),
    emptyTrash: (owner) =>
      serial(owner, async () => {
        const projects = await list(owner, true);
        for (const project of projects) await rm(path(owner, project.id), { force: true });
        return projects.map((project) => project.id);
      }),
    restore: (owner, key, expected) =>
      serial(owner, async () => {
        const p = await read(owner, key);
        if (
          !p?.deleted ||
          !p.document ||
          p.revision !== expected ||
          p.deletedAt + retention <= now()
        )
          throw new HttpError(409, 'Project expired or changed. Refresh Trash.');
        const value = { ...p, deleted: false, deletedAt: undefined, revision: randomUUID() };
        await write(owner, key, value);
        return { ...value.document, revision: value.revision };
      }),
    save,
    import: (owner, project) => save(owner, project, null, true),
    async get(owner, key) {
      const p = await read(owner, key);
      if (!p || p.deleted) throw new HttpError(404, 'Project not found.');
      return { ...p.document, revision: p.revision };
    },
    async history(owner, key) {
      const p = await read(owner, key);
      if (!p || p.deleted) throw new HttpError(404, 'Project not found.');
      return p.history?.at(-1) ?? null;
    },
    undo: (owner, key, expected) =>
      serial(owner, async () => {
        const p = await read(owner, key);
        if (!p || p.deleted || p.revision !== expected || !p.history?.length)
          throw new HttpError(409, 'Project changed or nothing to undo.');
        const document = p.history.pop();
        const value = {
          ...p,
          document: { ...document, updatedAt: Date.now() },
          revision: randomUUID(),
        };
        await write(owner, key, value);
        return { ...value.document, revision: value.revision };
      }),
    remove: (owner, key, expected) =>
      serial(owner, async () => {
        const p = await read(owner, key);
        if (!p || p.deleted || p.revision !== expected)
          throw new HttpError(409, 'Project changed or unavailable.');
        await write(owner, key, {
          ...p,
          schema: 1,
          deleted: true,
          deletedAt: now(),
          revision: randomUUID(),
        });
      }),
  };
}
export function accountProjects({ dir, auth, templatesFor, repository }) {
  const repo = repository || accountProjectRepository(dir);
  return async (req, res, path) => {
    if (path !== '/api/account/projects' && !path.startsWith('/api/account/projects/'))
      return false;
    try {
      const owner = auth.user(req);
      if (!owner) throw new HttpError(401, 'Sign in required.');
      if (req.method !== 'GET') origin(req);
      if (path === '/api/account/projects' && req.method === 'GET') {
        send(res, 200, { projects: await repo.list(owner) });
        return true;
      }
      if (path === '/api/account/projects/trash' && req.method === 'GET') {
        send(res, 200, { projects: await repo.listTrash(owner) });
        return true;
      }
      const match = path.match(
        /^\/api\/account\/projects\/([a-f0-9-]{36})(?:\/(import|history|undo|restore))?$/,
      );
      if (!match || !id(match[1])) throw new HttpError(404, 'Route not found.');
      const key = match[1],
        action = match[2];
      if (req.method === 'GET' && !action) {
        send(res, 200, await repo.get(owner, key));
        return true;
      }
      if (req.method === 'GET' && action === 'history') {
        send(res, 200, await repo.history(owner, key));
        return true;
      }
      const b = await body(req, 2_000_000);
      if ((req.method === 'PUT' && !action) || (req.method === 'POST' && action === 'import')) {
        object(b, action ? ['project'] : ['project', 'revision']);
        if (b.project?.id !== key || (!action && b.revision !== null && !id(b.revision)))
          throw new HttpError(400, 'Invalid project revision.');
        const p = await validateProject(b.project, {
          templates: templatesFor(owner),
          referencesOnly: true,
        });
        send(
          res,
          200,
          action ? await repo.import(owner, p) : await repo.save(owner, p, b.revision),
        );
        return true;
      }
      object(b, ['revision']);
      if (!id(b.revision)) throw new HttpError(400, 'Revision required.');
      if (req.method === 'DELETE' && !action) {
        await repo.remove(owner, key, b.revision);
        send(res, 200, { ok: true });
        return true;
      }
      if (req.method === 'POST' && action === 'restore') {
        send(res, 200, await repo.restore(owner, key, b.revision));
        return true;
      }
      if (req.method === 'POST' && action === 'undo') {
        send(res, 200, await repo.undo(owner, key, b.revision));
        return true;
      }
      throw new HttpError(405, 'Method not allowed.');
    } catch (e) {
      send(res, e.status || 500, {
        error: e.status ? e.message : 'Account project storage unavailable.',
      });
      return true;
    }
  };
}
