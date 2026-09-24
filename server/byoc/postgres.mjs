import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { HttpError } from './http.mjs';
export async function migrate(db) {
  for (const name of [
    '001-projects.sql',
    '002-central-imports.sql',
    '003-activity-names.sql',
    '004-project-trash.sql',
  ]) {
    const sql = await readFile(new URL('./migrations/' + name, import.meta.url), 'utf8');
    if (db.exec) await db.exec(sql);
    else await db.query(sql);
  }
}
export async function connectDatabase() {
  const { Pool } = await import('pg');
  const password = process.env.PGPASSWORD_FILE
    ? (await readFile(process.env.PGPASSWORD_FILE, 'utf8')).trim()
    : process.env.PGPASSWORD;
  const pool = new Pool({
    host: process.env.PGHOST || 'postgres',
    port: Number(process.env.PGPORT || 5432),
    database: process.env.PGDATABASE || 'cavalry',
    user: process.env.PGUSER || 'cavalry',
    password,
    max: 5,
  });
  try {
    await migrate(pool);
    return pool;
  } catch (e) {
    await pool.end();
    throw e;
  }
}
export function projectRepository(db) {
  const purgeTrash = async () => {
    await db.query(
      "DELETE FROM cavalry_project_history WHERE (owner, project_id) IN (SELECT owner,id FROM cavalry_projects WHERE deleted_at <= now() - interval '30 days')",
    );
    await db.query(
      "UPDATE cavalry_projects SET document='{}'::jsonb WHERE deleted_at <= now() - interval '30 days' AND document <> '{}'::jsonb",
    );
  };
  const cleanup = setInterval(() => void purgeTrash().catch(console.error), 3600000);
  cleanup.unref?.();
  void purgeTrash().catch(console.error);
  return {
    purgeTrash,
    async listTrash(owner) {
      const result = await db.query(
        "SELECT document,revision,deleted_at FROM cavalry_projects WHERE owner=$1 AND deleted_at > now() - interval '30 days' ORDER BY deleted_at DESC",
        [owner],
      );
      return result.rows.map((r) => ({
        ...r.document,
        revision: r.revision,
        trashedAt: new Date(r.deleted_at).getTime(),
      }));
    },
    async restore(owner, id, expected) {
      const r = await db.query(
        "UPDATE cavalry_projects SET deleted_at=NULL,revision=$4 WHERE owner=$1 AND id=$2 AND revision=$3 AND deleted_at > now() - interval '30 days' RETURNING document,revision",
        [owner, id, expected, randomUUID()],
      );
      if (!r.rows.length) throw new HttpError(409, 'Project expired or changed. Refresh Trash.');
      return { ...r.rows[0].document, revision: r.rows[0].revision };
    },
    async list(owner) {
      return (
        await db.query(
          'SELECT document,revision FROM cavalry_projects WHERE owner=$1 AND deleted_at IS NULL ORDER BY updated_at DESC',
          [owner],
        )
      ).rows.map((r) => ({ ...r.document, revision: r.revision }));
    },
    async get(owner, id) {
      const r = (
        await db.query(
          'SELECT document,revision FROM cavalry_projects WHERE owner=$1 AND id=$2 AND deleted_at IS NULL',
          [owner, id],
        )
      ).rows[0];
      if (!r) throw new HttpError(404, 'Project not found.');
      return { ...r.document, revision: r.revision };
    },
    async save(owner, project, expected) {
      const revision = randomUUID(),
        doc = JSON.stringify(project);
      if (expected === null) {
        const r = await db.query(
          'INSERT INTO cavalry_projects(owner,id,revision,document) SELECT $1,$2,$3,$4 WHERE (SELECT count(*) FROM cavalry_projects WHERE owner=$1)<200 ON CONFLICT DO NOTHING RETURNING revision',
          [owner, project.id, revision, doc],
        );
        if (!r.rows.length)
          throw new HttpError(409, 'Project already exists or the 200-project limit was reached.');
      } else {
        const r = await db.query(
          'WITH previous AS (SELECT * FROM cavalry_projects WHERE owner=$1 AND id=$2 AND revision=$5 AND deleted_at IS NULL FOR UPDATE), history AS (INSERT INTO cavalry_project_history(owner,project_id,revision,document) SELECT owner,id,revision,document FROM previous ON CONFLICT DO NOTHING) UPDATE cavalry_projects SET document=$4,revision=$3,updated_at=now() WHERE owner=$1 AND id=$2 AND revision=$5 AND EXISTS(SELECT 1 FROM previous) RETURNING revision',
          [owner, project.id, revision, doc, expected],
        );
        if (!r.rows.length)
          throw new HttpError(
            409,
            'Project changed. Reload before editing; your local changes were not overwritten.',
          );
      }
      await db.query(
        'DELETE FROM cavalry_project_history WHERE owner=$1 AND project_id=$2 AND revision NOT IN (SELECT revision FROM cavalry_project_history WHERE owner=$1 AND project_id=$2 ORDER BY created_at DESC LIMIT 20)',
        [owner, project.id],
      );
      return { ...project, revision };
    },
    async undo(owner, project, expected) {
      const revision = randomUUID();
      const r = await db.query(
        'WITH current AS (SELECT id FROM cavalry_projects WHERE owner=$1 AND id=$2 AND revision=$3 AND deleted_at IS NULL FOR UPDATE), previous AS (SELECT revision FROM cavalry_project_history WHERE owner=$1 AND project_id=$2 ORDER BY created_at DESC LIMIT 1), restored AS (UPDATE cavalry_projects SET revision=$4,document=$5,updated_at=now() WHERE owner=$1 AND id=$2 AND revision=$3 AND EXISTS(SELECT 1 FROM current) AND EXISTS(SELECT 1 FROM previous) RETURNING revision), consumed AS (DELETE FROM cavalry_project_history WHERE owner=$1 AND project_id=$2 AND revision IN (SELECT revision FROM previous) AND EXISTS(SELECT 1 FROM restored)) SELECT revision FROM restored',
        [owner, project.id, expected, revision, JSON.stringify(project)],
      );
      if (!r.rows.length) throw new HttpError(409, 'Project changed or nothing to undo.');
      return { ...project, revision };
    },
    async remove(owner, id, expected) {
      const r = await db.query(
        'UPDATE cavalry_projects SET deleted_at=now(),revision=gen_random_uuid() WHERE owner=$1 AND id=$2 AND revision=$3 AND deleted_at IS NULL RETURNING id',
        [owner, id, expected],
      );
      if (!r.rows.length) throw new HttpError(409, 'Project changed or unavailable.');
    },
    async asset(owner, project, id) {
      const r = (
        await db.query('SELECT * FROM cavalry_assets WHERE owner=$1 AND project_id=$2 AND id=$3', [
          owner,
          project,
          id,
        ])
      ).rows[0];
      if (!r) throw new HttpError(404, 'Media not found.');
      return r;
    },
    async addAsset(owner, project, asset) {
      await db.query(
        'INSERT INTO cavalry_assets(owner,project_id,id,name,media_type,size,sha256,project_name) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
        [
          owner,
          project,
          asset.id,
          asset.name,
          asset.type,
          asset.size,
          asset.sha256,
          asset.projectName || null,
        ],
      );
      return asset;
    },
    async history(owner, project) {
      return (
        await db.query(
          'SELECT document FROM cavalry_project_history WHERE owner=$1 AND project_id=$2 ORDER BY created_at DESC LIMIT 1',
          [owner, project],
        )
      ).rows[0]?.document;
    },
  };
}
