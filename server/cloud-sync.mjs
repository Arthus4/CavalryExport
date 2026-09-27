import { mkdir, readFile, writeFile, rename, open, stat, readdir, rm } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { join, extname } from 'node:path';
import { body, send, origin, hash, id, text, HttpError } from './http.mjs';
import { mediaSignature } from './upload.mjs';
import { mediaType } from './media-file.mjs';
import { fileLabel } from './media-file.mjs';
import { outputExtension } from './export-format.mjs';
import { inspectMedia } from './montage-export.mjs';

const maxFile = 250_000_000,
  maxChunk = 8 * 1024 * 1024;
const digestFile = async (path) => {
  const h = createHash('sha256');
  for await (const b of createReadStream(path)) h.update(b);
  return h.digest('hex');
};
// A single server process owns the volume. Account operations share a queue;
// sessions and committed asset IDs survive a restart. No client-supplied filesystem paths.
export function cloudSync({ dir, auth, projects, db, jobs, mediaDir }) {
  const queues = new Map(),
    fingerprints = new Map();
  const serial = (owner, task) => {
    const pending = (queues.get(owner) || Promise.resolve()).catch(() => {}).then(task);
    queues.set(owner, pending);
    void pending
      .finally(() => {
        if (queues.get(owner) === pending) queues.delete(owner);
      })
      .catch(() => {});
    return pending;
  };
  const ownerDir = (owner) => join(dir, hash(owner));
  const assetFile = (owner, project, asset) => join(mediaDir, hash(owner), project, asset);
  const label = (name, key) => fileLabel(name || 'Project').slice(0, 70) + ' - ' + key.slice(0, 8);
  async function readTrash(owner) {
    try {
      return JSON.parse(await readFile(join(ownerDir(owner), 'trash.json'), 'utf8'));
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
      return {};
    }
  }
  async function manifest(owner, includeTrash = false) {
    const organization = await readOrganization(owner);
    const trash = await readTrash(owner);
    const documents = await projects.repo.list(owner),
      byId = new Map(documents.map((p) => [p.id, p]));
    const assets = (
      await db.query('SELECT * FROM cavalry_assets WHERE owner=$1 ORDER BY created_at', [owner])
    ).rows;
    const files = [];
    for (const a of assets) {
      const project = byId.get(a.project_id);
      if (!project) continue;
      const extension = extname(a.name),
        name = fileLabel(a.name.slice(0, a.name.length - extension.length)).slice(0, 70);
      files.push({
        id: a.id,
        projectId: a.project_id,
        name: a.name,
        kind: 'media',
        createdAt: new Date(a.created_at).getTime() || null,
        size: Number(a.size),
        sha256: a.sha256,
        path:
          'Projects/' +
          label(project.name, project.id) +
          '/Medias/' +
          name +
          ' - ' +
          a.id.slice(0, 8) +
          extension,
        url: '/api/projects/' + a.project_id + '/assets/' + a.id,
      });
    }
    for (const job of jobs.values()) {
      if (job.owner !== owner || job.status !== 'complete' || !job.file) continue;
      const info = await stat(job.file).catch(() => null);
      if (!info?.isFile()) continue;
      const key = job.id + ':' + info.size + ':' + info.mtimeMs;
      let sha256 = fingerprints.get(key);
      if (!sha256) {
        sha256 = await digestFile(job.file);
        fingerprints.set(key, sha256);
      }
      const project = byId.get(job.project_id),
        extension = '.' + outputExtension(job.format);
      files.push({
        id: job.id,
        name: (job.name || job.project_name || 'Export') + extension,
        projectId: job.project_id,
        kind: 'render',
        createdAt: info.mtimeMs,
        size: info.size,
        sha256,
        path:
          (project ? 'Projects/' + label(project.name, project.id) + '/' : '') +
          'Renders/' +
          label(job.name || job.project_name || 'Export', job.id) +
          extension,
        url: '/api/exports/' + job.id + '/video',
      });
    }
    return {
      folders: organization.folders,
      ignoredPaths: files
        .filter((file) => trash[file.kind + ':' + file.id])
        .map((file) => file.path),
      files: files
        .map((file) => ({
          ...file,
          folderId: organization.files[file.kind + ':' + file.id] || '',
          trashedAt: trash[file.kind + ':' + file.id] || null,
        }))
        .filter((file) => includeTrash || !file.trashedAt),
      projects: documents.map((p) => ({
        id: p.id,
        name: p.name,
        folderId: organization.projects?.[p.id] || '',
        path: 'Projects/' + label(p.name, p.id) + '/Medias',
      })),
      limits: { maxFile, maxChunk, maxBytes: 10_000_000_000 },
      usage: {
        mediaBytes: assets.reduce((sum, asset) => sum + Number(asset.size), 0),
        renderBytes: files
          .filter((file) => file.kind === 'render')
          .reduce((sum, file) => sum + file.size, 0),
      },
    };
  }
  async function readOrganization(owner) {
    try {
      return JSON.parse(await readFile(join(ownerDir(owner), 'organization.json'), 'utf8'));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      return { folders: [], files: {}, projects: {} };
    }
  }
  async function upload(owner, req, res, uploadId) {
    const folder = ownerDir(owner);
    await mkdir(folder, { recursive: true, mode: 0o700 });
    const metadata = join(folder, uploadId + '.json'),
      partial = join(folder, uploadId + '.part');
    let saved;
    try {
      saved = JSON.parse(await readFile(metadata, 'utf8'));
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
    }
    if (req.method === 'POST') {
      const b = await body(req, 4096);
      if (
        !id(b.projectId) ||
        !/^[a-f0-9]{64}$/.test(b.sha256) ||
        !Number.isSafeInteger(b.size) ||
        b.size < 1 ||
        b.size > maxFile
      )
        throw new HttpError(400, 'Invalid upload.');
      const name = text(b.name, 160),
        type = mediaType(name);
      if (!type || /[\\/:]/.test(name)) throw new HttpError(400, 'Use a supported media filename.');
      await projects.repo.get(owner, b.projectId);
      if (
        saved &&
        (saved.sha256 !== b.sha256 ||
          saved.size !== b.size ||
          saved.projectId !== b.projectId ||
          saved.name !== name)
      )
        throw new HttpError(409, 'Upload identifier already used.');
      if (!saved) {
        const entries = await readdir(folder);
        if (entries.filter((n) => /^[a-f0-9-]{36}\.json$/.test(n)).length >= 1000)
          throw new HttpError(413, 'Upload history limit reached.');
        let reserved = 0;
        for (const file of entries.filter((n) => /^[a-f0-9-]{36}\.json$/.test(n))) {
          const pending = JSON.parse(await readFile(join(folder, file), 'utf8'));
          if (!pending.complete) reserved += pending.size;
        }
        const usage = (
          await db.query(
            'SELECT coalesce(sum(size),0)::bigint AS bytes FROM cavalry_assets WHERE owner=$1',
            [owner],
          )
        ).rows[0];
        if (reserved + Number(usage.bytes) + b.size > 10_000_000_000)
          throw new HttpError(413, 'Account upload quota reached.');
        saved = {
          projectId: b.projectId,
          sha256: b.sha256,
          size: b.size,
          name,
          type,
          complete: false,
        };
        await writeFile(metadata, JSON.stringify(saved), { flag: 'wx', mode: 0o600 });
      }
      send(res, 200, {
        offset: saved.complete ? saved.size : (await stat(partial).catch(() => ({ size: 0 }))).size,
        complete: saved.complete,
      });
      return;
    }
    if (!saved) throw new HttpError(404, 'Upload not found.');
    await projects.repo.get(owner, saved.projectId);
    if (req.method === 'PATCH') {
      if (saved.complete) throw new HttpError(409, 'Upload already complete.');
      const offset = Number(req.headers['upload-offset']);
      const current = (await stat(partial).catch(() => ({ size: 0 }))).size;
      const length = Number(req.headers['content-length']);
      if (!Number.isSafeInteger(offset) || offset !== current)
        throw new HttpError(409, 'Upload offset changed.');
      if (
        !Number.isSafeInteger(length) ||
        length < 1 ||
        length > maxChunk ||
        current + length > saved.size
      )
        throw new HttpError(413, 'Invalid upload chunk.');
      const file = await open(partial, 'a', 0o600);
      let received = 0;
      try {
        for await (const chunk of req) {
          received += chunk.length;
          if (received > length) throw new HttpError(413, 'Chunk too large.');
          await file.write(chunk);
        }
        if (received !== length) throw new HttpError(400, 'Incomplete chunk.');
        await file.sync();
      } catch (e) {
        await file.truncate(current);
        throw e;
      } finally {
        await file.close();
      }
      send(res, 200, { offset: current + received });
      return;
    }
    if (req.method !== 'PUT') throw new HttpError(405, 'Method not allowed.');
    if (saved.complete) {
      send(res, 200, { id: uploadId });
      return;
    }
    const target = assetFile(owner, saved.projectId, uploadId);
    // A crash after publishing but before acknowledgment reuses the same immutable asset.
    const source = await stat(target)
      .then(() => target)
      .catch(() => partial);
    if ((await stat(source)).size !== saved.size || (await digestFile(source)) !== saved.sha256)
      throw new HttpError(409, 'File incomplete or checksum mismatch.');
    const handle = await open(source, 'r'),
      head = Buffer.alloc(32);
    try {
      await handle.read(head, 0, 32, 0);
    } finally {
      await handle.close();
    }
    mediaSignature(head, saved.type);
    const details = await inspectMedia(source, saved.type);
    const usage = (
      await db.query(
        'SELECT count(*)::int AS n,coalesce(sum(size),0)::bigint AS bytes FROM cavalry_assets WHERE owner=$1',
        [owner],
      )
    ).rows[0];
    const existing = (
      await db.query('SELECT id FROM cavalry_assets WHERE owner=$1 AND project_id=$2 AND id=$3', [
        owner,
        saved.projectId,
        uploadId,
      ])
    ).rows.length;
    if (!existing && (Number(usage.n) >= 1000 || Number(usage.bytes) + saved.size > 10_000_000_000))
      throw new HttpError(413, 'Account media quota reached.');
    const project = await projects.repo.get(owner, saved.projectId);
    if (!project.sources.some((s) => s.assetId === uploadId) && project.sources.length >= 200)
      throw new HttpError(413, 'Project media limit reached (200).');
    await mkdir(join(mediaDir, hash(owner), saved.projectId), { recursive: true, mode: 0o700 });
    if (source !== target) await rename(partial, target);
    if (!existing)
      await projects.repo.addAsset(owner, saved.projectId, {
        id: uploadId,
        name: saved.name,
        type: saved.type,
        size: saved.size,
        sha256: saved.sha256,
        projectName: project.name,
      });
    if (!project.sources.some((s) => s.assetId === uploadId)) {
      const sourceEntry = {
        id: uploadId,
        assetId: uploadId,
        name: saved.name,
        type: saved.type,
        ...details,
      };
      const { revision, ...document } = project;
      await projects.repo.save(
        owner,
        { ...document, sources: [...project.sources, sourceEntry], updatedAt: Date.now() },
        revision,
      );
    }
    saved.complete = true;
    await writeFile(metadata + '.pending', JSON.stringify(saved), { mode: 0o600 });
    await rename(metadata + '.pending', metadata);
    send(res, 200, { id: uploadId });
  }
  return {
    async handle(req, res, path) {
      if (!path.startsWith('/api/cloud/')) return false;
      try {
        const owner = auth.user(req);
        if (!owner) throw new HttpError(401, 'Sign in required.');
        if (req.method !== 'GET') origin(req);
        if (path === '/api/cloud/manifest' && req.method === 'GET')
          send(res, 200, await manifest(owner));
        else if (path === '/api/cloud/files' && req.method === 'GET')
          send(res, 200, await manifest(owner, true));
        else if (path === '/api/cloud/organization' && req.method === 'POST') {
          const value = await body(req, 16384);
          await serial(owner, async () => {
            const organization = await readOrganization(owner);
            if (value.action === 'create' || value.action === 'rename') {
              const name = typeof value.name === 'string' ? value.name.trim() : '';
              if (
                !name ||
                name.length > 80 ||
                [...name].some(
                  (character) =>
                    character.charCodeAt(0) < 32 || character === '/' || character === '\\',
                )
              )
                throw new HttpError(400, 'Choose a folder name of 1–80 characters.');
              if (
                organization.folders.some(
                  (folder) =>
                    folder.id !== value.id && folder.name.toLowerCase() === name.toLowerCase(),
                )
              )
                throw new HttpError(409, 'A folder with this name already exists.');
              if (value.action === 'create') organization.folders.push({ id: randomUUID(), name });
              else {
                const folder = organization.folders.find((folder) => folder.id === value.id);
                if (!folder) throw new HttpError(404, 'Folder not found.');
                folder.name = name;
              }
            } else if (value.action === 'move') {
              if (
                value.folderId !== '' &&
                !organization.folders.some((folder) => folder.id === value.folderId)
              )
                throw new HttpError(404, 'Folder not found.');
              const available = new Set(
                (await manifest(owner)).files.map((file) => file.kind + ':' + file.id),
              );
              if (
                !Array.isArray(value.files) ||
                !value.files.length ||
                value.files.length > 500 ||
                value.files.some((key) => !available.has(key))
              )
                throw new HttpError(400, 'Invalid file selection.');
              for (const key of value.files) organization.files[key] = value.folderId;
            } else if (value.action === 'move-projects') {
              if (
                value.folderId !== '' &&
                !organization.folders.some((folder) => folder.id === value.folderId)
              )
                throw new HttpError(404, 'Folder not found.');
              const available = new Set(
                (await projects.repo.list(owner)).map((project) => project.id),
              );
              if (
                !Array.isArray(value.projects) ||
                !value.projects.length ||
                value.projects.length > 500 ||
                value.projects.some((projectId) => !available.has(projectId))
              )
                throw new HttpError(400, 'Invalid project selection.');
              organization.projects ||= {};
              for (const projectId of value.projects) {
                if (value.folderId) organization.projects[projectId] = value.folderId;
                else delete organization.projects[projectId];
              }
            } else if (value.action === 'delete') {
              const index = organization.folders.findIndex((folder) => folder.id === value.id);
              if (index < 0) throw new HttpError(404, 'Folder not found.');
              organization.folders.splice(index, 1);
              for (const key of Object.keys(organization.files))
                if (organization.files[key] === value.id) delete organization.files[key];
              for (const key of Object.keys(organization.projects || {}))
                if (organization.projects[key] === value.id) delete organization.projects[key];
            } else throw new HttpError(400, 'Unknown folder action.');
            await mkdir(ownerDir(owner), { recursive: true, mode: 0o700 });
            const target = join(ownerDir(owner), 'organization.json');
            await writeFile(target + '.pending', JSON.stringify(organization), { mode: 0o600 });
            await rename(target + '.pending', target);
            send(res, 200, organization);
          });
        } else if (path === '/api/cloud/trash' && req.method === 'DELETE') {
          await serial(owner, async () => {
            const trash = await readTrash(owner);
            const files = (await manifest(owner, true)).files.filter((file) => file.trashedAt);
            for (const file of files) {
              if (file.kind === 'media') {
                await db.query(
                  'DELETE FROM cavalry_assets WHERE owner=$1 AND project_id=$2 AND id=$3',
                  [owner, file.projectId, file.id],
                );
                await rm(assetFile(owner, file.projectId, file.id), { force: true });
              } else {
                const job = jobs.get(file.id);
                if (job?.owner === owner && job.status === 'complete' && job.file) {
                  await rm(job.file, { force: true });
                  jobs.delete(file.id);
                  await db.query('DELETE FROM cavalry_jobs WHERE owner=$1 AND id=$2', [
                    owner,
                    file.id,
                  ]);
                }
              }
              delete trash[file.kind + ':' + file.id];
            }
            await mkdir(ownerDir(owner), { recursive: true, mode: 0o700 });
            const target = join(ownerDir(owner), 'trash.json');
            await writeFile(target + '.pending', JSON.stringify(trash), { mode: 0o600 });
            await rename(target + '.pending', target);
            send(res, 200, { deleted: files.length });
          });
        } else if (/^\/api\/cloud\/files\/(media|render)\/[a-f0-9-]{36}$/.test(path)) {
          if (!['DELETE', 'POST'].includes(req.method))
            throw new HttpError(405, 'Method not allowed.');
          const [, , , , kind, fileId] = path.split('/');
          await serial(owner, async () => {
            const value = await body(req, 1024);
            const file = (await manifest(owner, true)).files.find(
              (file) => file.kind === kind && file.id === fileId,
            );
            if (!file) throw new HttpError(404, 'File not found.');
            if (value.sha256 !== file.sha256)
              throw new HttpError(409, 'File changed. Refresh before trying again.');
            const trash = await readTrash(owner),
              key = kind + ':' + fileId;
            if (req.method === 'DELETE') trash[key] ||= Date.now();
            else delete trash[key];
            await mkdir(ownerDir(owner), { recursive: true, mode: 0o700 });
            const target = join(ownerDir(owner), 'trash.json');
            await writeFile(target + '.pending', JSON.stringify(trash), { mode: 0o600 });
            await rename(target + '.pending', target);
            send(res, 200, { ok: true });
          });
        } else {
          const match = path.match(/^\/api\/cloud\/uploads\/([a-f0-9-]{36})$/);
          if (!match || !id(match[1])) throw new HttpError(404, 'Unknown cloud action.');
          await serial(owner, () => upload(owner, req, res, match[1]));
        }
      } catch (e) {
        if (!res.headersSent)
          send(res, e.status || 503, {
            error: e.status ? e.message : 'Cloud synchronization unavailable.',
          });
        else res.destroy();
      }
      return true;
    },
    async drain() {
      await Promise.allSettled(queues.values());
    },
  };
}
