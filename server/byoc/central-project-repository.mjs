import { HttpError } from './http.mjs';

// Local media metadata stays in PostgreSQL; montage documents use the account
// server, including MCP edits and render revision checks.
export function centralProjectRepository({ local, db, request }) {
  let migration;
  const migrate = () =>
    (migration ??= (async () => {
      // The marker is durable; deletions on the server must not resurrect old files.
      for (const p of await local.list(request.owner)) {
        const found = await db.query(
          'SELECT id FROM cavalry_central_imports WHERE owner=$1 AND id=$2',
          [request.owner, p.id],
        );
        if (found.rows.length) continue;
        const { revision: _revision, ...project } = p;
        await request.call('/' + p.id + '/import', 'POST', { project });
        await db.query(
          'INSERT INTO cavalry_central_imports(owner,id) VALUES($1,$2) ON CONFLICT DO NOTHING',
          [request.owner, p.id],
        );
      }
    })().catch((e) => {
      migration = null;
      throw e;
    }));
  const call = async (owner, path, method = 'GET', body) => {
    if (owner !== request.owner) throw new HttpError(403, 'Account mismatch.');
    await migrate();
    return request.call(path, method, body);
  };
  return {
    ...local,
    list: async (owner) => (await call(owner, '')).projects,
    listTrash: async (owner) => (await call(owner, '/trash')).projects,
    restore: (owner, id, revision) => call(owner, '/' + id + '/restore', 'POST', { revision }),
    get: (owner, id) => call(owner, '/' + id),
    save: (owner, project, revision) => call(owner, '/' + project.id, 'PUT', { project, revision }),
    history: (owner, id) => call(owner, '/' + id + '/history'),
    undo: (owner, project, revision) =>
      call(owner, '/' + project.id + '/undo', 'POST', { revision }),
    remove: (owner, id, revision) => call(owner, '/' + id, 'DELETE', { revision }),
  };
}
