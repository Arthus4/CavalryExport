import { syncTemplateFiles } from './template-files.mjs';
import { streamMedia } from './media-file.mjs';
import { mediaType } from './local-files.mjs';
import { securityHeaders } from './byoc/http.mjs';
import { desktopSignaling } from './desktop-signaling.mjs';
import { accountProjects, accountProjectRepository } from './account-projects.mjs';
import { cloudSync } from './cloud-sync.mjs';
import { studioBots } from './studio-bots.mjs';
import { offlineSequences } from './offline-sequences.mjs';
import { clientBackgrounds } from './client-backgrounds.mjs';
import { totpAuth } from './totp-auth.mjs';
try {
  process.loadEnvFile();
} catch (e) {
  if (e.code !== 'ENOENT') throw e;
}
import { receiveMontage, renderMontage } from './montage-export.mjs';
import { Readable } from 'node:stream';
import { archive } from './archive.mjs';
import { createServer } from 'node:http';
import { randomUUID, createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, readdir, rename, rm } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { resolve, join, extname, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  importTemplate,
  publicTemplate,
  customize,
  sceneCompositions,
  templatesForAccount,
  InputError,
} from './templates.mjs';
import { Renderer } from './renderer.mjs';
import { distributions } from './distributions.mjs';
import { centralLogin, nodeLogin } from './central-login.mjs';
import { exportActivity, exportFile } from './export-activity.mjs';

export async function createApp({
  dataDir = resolve(process.env.DATA_DIR || 'data'),
  distDir = resolve('dist'),
  renderer,
  auth: authOverride,
  ownerEmail: ownerOverride,
  database,
  desktop = false,
  templateLoader,
  templateAssetsLoader,
  mediaDir,
  localFiles,
  centralProjectRequest,
  mode = process.env.CAVALRY_MODE || 'standalone',
} = {}) {
  const cloud = mode === 'cloud';
  if (cloud && desktop) throw Error('Cloud rendering must run on the server.');
  await mkdir(dataDir, { recursive: true });
  renderer ||= new Renderer({ outputDir: localFiles?.paths.exports || join(dataDir, 'exports') });
  if (localFiles) renderer.localFiles = localFiles;
  const ownerEmail = (ownerOverride ?? process.env.AUTH_OWNER_EMAIL ?? '').trim().toLowerCase();
  const localHTTP =
    process.env.AUTH_COOKIE_SECURE === 'false' &&
    /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(process.env.APP_URL || '');
  const secure =
    !localHTTP &&
    (process.env.NODE_ENV === 'production' || process.env.AUTH_COOKIE_SECURE === 'true');
  const auth =
    authOverride ??
    (mode === 'node' && process.env.CAVALRY_AUTH_URL
      ? nodeLogin({
          platform: process.env.CAVALRY_AUTH_URL,
          ownerEmail,
          secure,
        })
      : await totpAuth({ dir: join(dataDir, 'auth'), ownerEmail, secure }));
  const authorization = mode === 'standalone' || cloud ? centralLogin({ auth }) : null;
  const signaling = mode === 'standalone' ? desktopSignaling({ auth }) : null;
  const downloads = distributions({
    dir: resolve(process.env.DISTRIBUTIONS_DIR || 'releases'),
    auth,
  });
  const templates = new Map(),
    jobs = new Map(),
    thumbnails = new Map();
  let templateRefresh,
    templateChecked = 0,
    remoteIds = [];
  async function refreshRemoteTemplates() {
    if (!templateLoader || Date.now() - templateChecked < 30000) return;
    templateRefresh ??= (async () => {
      const remote = await templateLoader();
      if (localFiles)
        await syncTemplateFiles(localFiles.paths.motion, remote, templateAssetsLoader);
      for (const id of remoteIds) {
        templates.delete(id);
        thumbnails.delete(id);
      }
      remoteIds = remote.map((t) => t.id);
      for (const t of remote) templates.set(t.id, { ...t, account: ownerEmail });
      templateChecked = Date.now();
    })().finally(() => {
      templateRefresh = null;
    });
    await templateRefresh;
  }
  const sequences = await offlineSequences({
    dir: join(dataDir, 'sequences'),
    renderer,
    auth,
    jobs,
    templatesFor: (user) => templatesForAccount(templates, user, ownerEmail),
  });
  const cloudDocuments = cloud ? accountProjectRepository(join(dataDir, 'projects')) : null;
  let projects, ownedDatabase;
  if (mode === 'node' || cloud) {
    const { connectDatabase } = await import('./byoc/postgres.mjs');
    const { nodeProjects } = await import('./byoc/projects.mjs');
    if (!database && cloud) {
      const { PGlite } = await import('@electric-sql/pglite');
      const { migrate } = await import('./byoc/postgres.mjs');
      ownedDatabase = database = new PGlite(join(dataDir, 'cloud-database'));
      await database.waitReady;
      await migrate(database);
    }
    database ??= await connectDatabase();
    projects = await nodeProjects({
      db: database,
      dir: dataDir,
      auth,
      templatesFor: (user) => templatesForAccount(templates, user, ownerEmail),
      renderer,
      jobs,
      mediaDir,
      localFiles,
      centralProjectRequest,
      documents: cloudDocuments,
    });
  }
  const accountDocuments =
    mode === 'standalone' || cloud
      ? accountProjects({
          dir: join(dataDir, 'projects'),
          auth,
          nodeUser: authorization?.projectUser,
          templatesFor: (user) => templatesForAccount(templates, user, ownerEmail),
          repository: cloudDocuments,
        })
      : null;
  const synchronization = cloud
    ? cloudSync({
        dir: join(dataDir, 'sync-uploads'),
        auth,
        projects,
        db: database,
        jobs,
        mediaDir: mediaDir || join(dataDir, 'media'),
      })
    : null;
  const localBotToken =
    mode === 'node' && process.env.HERMES_MCP_TOKEN_FILE
      ? (await readFile(process.env.HERMES_MCP_TOKEN_FILE, 'utf8')).trim()
      : undefined;
  const bots = await studioBots({
    dir: join(dataDir, 'auth'),
    auth,
    ownerEmail,
    sequences,
    projects,
    localBotToken,
  });
  const control =
    mode === 'standalone' && process.env.SELF_HOSTED_ENABLED === 'true'
      ? (await import('./byoc/control-plane.mjs')).createControlPlane({
          dir: join(dataDir, 'control'),
          auth,
          ownerEmail,
          distDir,
        })
      : null;
  const controlServer = control ? await control : null;
  const backgrounds = clientBackgrounds({
    dir: join(dataDir, 'backgrounds'),
    auth,
    ownerEmail,
  });
  async function inspect(t) {
    const compositions = sceneCompositions(t);
    for (const c of compositions) {
      c.metadata = await renderer.inspect(c);
      c.duration = c.metadata.duration;
    }
    return compositions;
  }
  const versions =
    mode === 'node'
      ? await (await import('./byoc/template-versions.mjs')).templateVersions(dataDir)
      : null;
  const files = await readdir(dataDir);
  for (const file of files.includes('library.json')
    ? ['library.json', ...files.filter((f) => /^client-[a-f0-9]{64}\.json$/.test(f))]
    : files) {
    if (!file.endsWith('.json')) continue;
    try {
      const t = JSON.parse(await readFile(join(dataDir, file), 'utf8'));
      for (const c of await inspect(t)) templates.set(c.id, c);
    } catch (e) {
      console.warn('Template illisible ignoré : ' + file + ' — ' + e.message);
    }
  }
  if (versions) {
    // Existing library files keep their IDs; old projects keep working.
    for (const file of files.filter(
      (f) => f === 'library.json' || /^client-[a-f0-9]{64}\.json$/.test(f),
    )) {
      const t = JSON.parse(await readFile(join(dataDir, file), 'utf8'));
      await versions.save(t);
    }
    for (const t of await versions.load()) for (const c of await inspect(t)) templates.set(c.id, c);
    try {
      await (
        await import('./byoc/template-versions.mjs')
      ).installTemplateUpdates({
        versions,
        owner: ownerEmail,
        inspect,
        templates,
        updatesDir: process.env.NODE_UPDATES_DIR,
        keyFile: process.env.UPDATE_PUBLIC_KEY_FILE,
        releaseVersion: process.env.NODE_RELEASE_VERSION,
      });
    } catch {
      console.warn('Template update rejected; existing versions retained.');
    }
  }
  const server = createServer(async (req, res) => {
    securityHeaders(res);
    const send = (status, data) => {
      res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      res.end(JSON.stringify(data));
    };
    try {
      const pathname = new URL(req.url, 'http://localhost').pathname;
      if (pathname.startsWith('/api/')) {
        await auth.refresh?.();
        if (
          templateLoader &&
          (auth.user(req) || bots.user(req)) &&
          (/^\/api\/(projects|hermes|exports|sequences)(\/|$)/.test(pathname) ||
            pathname === '/api/montage-exports')
        )
          await refreshRemoteTemplates();
        if (pathname === '/api/platform' && req.method === 'GET') return send(200, { cloud, mode });
        if (authorization && (await authorization(req, res, pathname))) return;
        if (synchronization && (await synchronization.handle(req, res, pathname))) return;
        if (accountDocuments && (await accountDocuments(req, res, pathname))) return;
        if (signaling && (await signaling(req, res, pathname))) return;
        if (pathname === '/api/deployment' && req.method === 'GET')
          return send(200, {
            mode,
            cloud,
            renderLocation: cloud ? 'server' : desktop ? 'desktop' : 'server',
            assistantMode: cloud ? 'external' : undefined,
            desktop,
            selfHosted: !!controlServer,
            projectStorage: cloud
              ? 'node'
              : mode === 'standalone'
                ? 'central'
                : centralProjectRequest
                  ? 'central'
                  : 'node',
          });
        if (await downloads(req, res, pathname)) return;
        if (controlServer && /^\/api\/(control|nodes|node)\//.test(pathname)) {
          controlServer.emit('request', req, res);
          return;
        }
        if (pathname.startsWith('/api/projects/motion-assets/')) {
          if (!localFiles || !auth.user(req))
            return send(403, { error: 'Connect the companion to read local motion assets.' });
          if (!['GET', 'HEAD'].includes(req.method))
            return send(405, { error: 'Method not allowed.' });
          const name = decodeURIComponent(pathname.slice('/api/projects/motion-assets/'.length));
          let file;
          try {
            file = await localFiles.motion(auth.user(req), name);
          } catch (error) {
            return send(error.code === 'ENOENT' ? 404 : error.status || 400, {
              error: 'Local motion asset unavailable: ' + name,
            });
          }
          await streamMedia(req, res, file, { type: mediaType(name), name });
          return;
        }
        if (projects && (await projects.handle(req, res, pathname))) return;
        if (req.method === 'GET' && pathname === '/api/health')
          return send(200, { ok: true, renderer: true });
        if (await auth.handle(req, res, pathname)) return;
        if (await bots.handle(req, res, pathname)) return;
        if (await backgrounds.handle(req, res, pathname)) return;
        // Bot credentials can download only account-owned export results, not use general HTTP APIs.
        const user =
          auth.user(req) ||
          (req.method === 'GET' && /^\/api\/exports\/[a-f0-9-]{36}(\/video)?$/.test(pathname)
            ? bots.user(req)
            : null);
        if (!user) return send(401, { error: 'Sign in to access this service.' });
        const visibleTemplates = templatesForAccount(templates, user, ownerEmail);
        if (pathname === '/api/admin/templates' && req.method === 'GET') {
          if (user !== ownerEmail) return send(403, { error: 'Administrator access required.' });
          const groups = new Map();
          for (const t of templates.values()) {
            const account = t.account || ownerEmail;
            const v = groups.get(account) || {
              account,
              name: t.filename,
              versionDate: t.versionDate ?? null,
              count: 0,
            };
            v.count++;
            groups.set(account, v);
          }
          return send(200, { templates: [...groups.values()] });
        }
        if (req.headers.origin) {
          let allowed = false;
          try {
            const origin = new URL(req.headers.origin);
            allowed =
              ['http:', 'https:'].includes(origin.protocol) && origin.host === req.headers.host;
          } catch {}
          if (!allowed) return send(403, { error: 'Origin not allowed.' });
        }
        if (req.method === 'GET' && pathname === '/api/templates')
          return send(200, [...visibleTemplates.values()].map(publicTemplate));
        if (pathname === '/api/sequences' && req.method === 'GET')
          return send(200, { sequences: await sequences.list(user) });
        const sequenceMatch = pathname.match(/^\/api\/sequences\/([a-f0-9-]{36})$/);
        if (sequenceMatch && req.method === 'POST') {
          if (!req.headers.origin)
            return send(403, { error: 'Action from the application required.' });
          const name = new URL(req.url, 'http://localhost').searchParams.get('name');
          return send(201, await sequences.publish(req, user, sequenceMatch[1], name));
        }
        const thumbnailMatch = pathname.match(
          /^\/api\/templates\/([a-f0-9-]{36}(?:-c[0-9]+)?)\/thumbnail$/,
        );
        if (req.method === 'GET' && thumbnailMatch) {
          const id = thumbnailMatch[1],
            template = visibleTemplates.get(id);
          if (!template) return send(404, { error: 'Template not found.' });
          if (!thumbnails.has(id))
            thumbnails.set(
              id,
              renderer.thumbnail(template).catch((error) => {
                thumbnails.delete(id);
                throw error;
              }),
            );
          const png = await thumbnails.get(id);
          res.writeHead(200, {
            'Content-Type': 'image/png',
            'Cache-Control': 'private, max-age=86400',
            'X-Content-Type-Options': 'nosniff',
          });
          res.end(png);
          return;
        }
        const sceneMatch = pathname.match(
          /^\/api\/templates\/([a-f0-9-]{36}(?:-c[0-9]+)?)\/scene$/,
        );
        if (req.method === 'GET' && sceneMatch) {
          const t = visibleTemplates.get(sceneMatch[1]);
          if (!t) return send(404, { error: 'Template not found.' });
          return send(200, {
            source: t.source,
            assets: t.assets || [],
            inputs: t.inputs,
            compositionId: t.compositionId,
          });
        }
        if (req.method === 'GET' && pathname === '/api/exports') {
          const activity = exportActivity(jobs, user);
          const imports = (await projects?.importActivity(user)) || [];
          return send(200, {
            jobs: [...activity, ...imports]
              .sort((a, b) => new Date(b.receivedAt || 0) - new Date(a.receivedAt || 0))
              .slice(0, 30),
          });
        }
        if (req.method === 'GET' && pathname === '/api/exports/archive') {
          const ids = (new URL(req.url, 'http://localhost').searchParams.get('ids') || '').split(
            ',',
          );
          if (
            !ids.length ||
            ids.length > 3 ||
            new Set(ids).size !== ids.length ||
            ids.some((id) => !jobs.has(id) || jobs.get(id).owner !== user)
          )
            return send(400, { error: 'Invalid exports.' });
          const selected = ids.map((id) => jobs.get(id));
          if (selected.some((j) => j.status !== 'complete'))
            return send(409, { error: 'Videos are not ready yet.' });
          res.writeHead(200, {
            'Content-Type': 'application/zip',
            'Content-Disposition': 'attachment; filename="cavalry-formats.zip"',
          });
          const stream = Readable.from(
            archive(
              selected.map((j, i) => ({
                path: j.file,
                name: i + 1 + '-cavalry-' + (j.format || 'montage') + '.mp4',
              })),
            ),
          );
          stream.on('error', () => res.destroy());
          res.on('close', () => stream.destroy());
          stream.pipe(res);
          return;
        }
        const jobMatch = pathname.match(/^\/api\/exports\/([a-f0-9-]{36})(\/video)?$/);
        if (req.method === 'GET' && jobMatch) {
          const job = jobs.get(jobMatch[1]);
          if (!job || job.owner !== user) return send(404, { error: 'Export not found.' });
          if (!jobMatch[2])
            return send(200, {
              id: job.id,
              status: job.status,
              progress: job.progress,
              error: job.error,
            });
          if (job.status !== 'complete') return send(409, { error: 'Video not ready yet.' });
          if (cloud) {
            await streamMedia(req, res, job.file, {
              type: job.format === 'zip' ? undefined : 'video',
              name: 'cavalry-' + job.format + (job.format === 'zip' ? '.zip' : '.mp4'),
            });
            return;
          }
          res.writeHead(200, {
            'Content-Type': job.format === 'zip' ? 'application/zip' : 'video/mp4',
            'Content-Disposition':
              'attachment; filename="cavalry-' +
              (job.format || 'montage') +
              (job.format === 'zip' ? '.zip"' : '.mp4"'),
          });
          const stream = createReadStream(job.file);
          stream.on('error', () => res.destroy());
          stream.pipe(res);
          return;
        }
        if (req.method === 'POST' && pathname === '/api/montage-exports') {
          const active = () => [...jobs.values()].filter((j) => j.status === 'rendering').length;
          if (active() >= 3)
            return send(429, {
              error: 'Un export est déjà en cours. Réessayez après sa fin.',
            });
          const montage = await receiveMontage(req, visibleTemplates);
          if (active() + montage.formats.length > 3) {
            await rm(montage.dir, { recursive: true, force: true });
            return send(429, {
              error: 'Un export est déjà en cours. Réessayez après sa fin.',
            });
          }
          await mkdir(renderer.outputDir, { recursive: true });
          const created = montage.formats.map((format) => {
            const job = {
              owner: user,
              name: montage.name,
              id: randomUUID(),
              format,
              status: 'rendering',
              progress: 0,
              created_at: new Date().toISOString(),
            };
            jobs.set(job.id, job);
            return job;
          });
          Promise.allSettled(
            created.map((job) =>
              renderMontage(renderer, montage, job.format, job.id, (p) => (job.progress = p))
                .then((file) => {
                  job.file = file;
                  job.status = 'complete';
                })
                .catch((e) => {
                  job.status = 'failed';
                  job.error = 'Rendering failed. Check the media and template version.';
                  console.error('Export failed.', {
                    id: job.id,
                    code: e.code || 'RENDERER_ERROR',
                  });
                }),
            ),
          )
            .finally(() => rm(montage.dir, { recursive: true, force: true }))
            .catch(console.error);
          return send(202, {
            jobs: created.map(({ id, format, status, progress }) => ({
              id,
              format,
              status,
              progress,
            })),
          });
        }
        const publishing = pathname === '/api/templates' && req.method === 'POST';
        const exporting = pathname === '/api/exports' && req.method === 'POST';
        const match = pathname.match(/^\/api\/templates\/([a-f0-9-]{36}(?:-c[0-9]+)?)\/customize$/);
        if (publishing && user !== ownerEmail)
          return send(403, {
            error: 'Only administrators can upload templates.',
          });
        if (!publishing && !exporting && !(req.method === 'POST' && match))
          return send(404, { error: 'Unknown route.' });
        if (!(req.headers['content-type'] || '').startsWith('application/json'))
          return send(415, { error: 'JSON required.' });
        const chunks = [];
        let size = 0;
        const limit = publishing ? 70_000_000 : 300_000;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > limit) {
            send(413, { error: 'File or request too large.' });
            return;
          }
          chunks.push(chunk);
        }
        let body;
        try {
          body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        } catch {
          throw new InputError('Invalid JSON.');
        }
        if (publishing) {
          const account =
            new URL(req.url, 'http://localhost').searchParams.get('client') || ownerEmail;
          if (!auth.isActive(account))
            return send(400, { error: 'Choose an active client account.' });
          const t = importTemplate(body);
          t.account = account;
          t.versionDate = Date.now();
          const previous = [...templates.values()].find(
            (c) => (c.account || ownerEmail) === account,
          );
          if (previous && !versions) t.id = previous.id.slice(0, 36);
          const uploads = join(dataDir, 'uploads');
          await mkdir(uploads, { recursive: true });
          const uploaded = join(
            uploads,
            createHash('sha256').update(account).digest('hex') + '.cv',
          );
          const uploadPending = join(uploads, randomUUID() + '.pending');
          try {
            await writeFile(uploadPending, Buffer.from(t.source, 'base64'), {
              flag: 'wx',
            });
            await rename(uploadPending, uploaded);
          } finally {
            await rm(uploadPending, { force: true });
          }
          let compositions;
          try {
            compositions = await inspect(t);
          } catch (e) {
            console.error('Template inspection failed.', {
              code: e.code || 'RENDERER_ERROR',
            });
            throw new InputError(
              'File uploaded and stored, but Cavalry could not read it. Check the file and try again.',
            );
          }
          const pending = join(dataDir, `${randomUUID()}.pending`);
          await writeFile(pending, JSON.stringify(t), { flag: 'wx' });
          await rename(
            pending,
            join(
              dataDir,
              account === ownerEmail
                ? 'library.json'
                : 'client-' + createHash('sha256').update(account).digest('hex') + '.json',
            ),
          );
          if (versions) await versions.save(t);
          else
            for (const [id, c] of templates)
              if ((c.account || ownerEmail) === account) {
                templates.delete(id);
                thumbnails.delete(id);
              }
          for (const c of compositions) templates.set(c.id, c);
          return send(201, {
            ...publicTemplate(compositions.find((c) => c.id === t.id) || compositions[0]),
            compositions: compositions.map(publicTemplate),
          });
        }
        if (exporting) {
          if (
            !body ||
            Object.keys(body).some((k) => !['blocks', 'name'].includes(k)) ||
            (body.name !== undefined &&
              (typeof body.name !== 'string' || !body.name.trim() || body.name.length > 80)) ||
            !Array.isArray(body.blocks) ||
            !body.blocks.length ||
            body.blocks.length > 50
          )
            throw new InputError('Choose 1–50 imported clips.');
          if ([...jobs.values()].filter((j) => j.status === 'rendering').length >= 3)
            return send(429, {
              error: 'Three exports are running. Try again when they finish.',
            });
          const blocks = body.blocks.map((b) => {
            if (!b || Object.keys(b).some((k) => !['templateId', 'values', 'format'].includes(k)))
              throw new InputError('Clip parameter not allowed.');
            const t = visibleTemplates.get(b.templateId);
            if (!t) throw new InputError('The project contains an unavailable template.');
            if (b.format !== undefined && !['landscape', 'portrait', 'square'].includes(b.format))
              throw new InputError('Format not allowed.');
            return {
              ...t,
              format: b.format,
              values: customize(t, { values: b.values }).values,
            };
          });
          if (blocks.reduce((sum, b) => sum + b.duration, 0) > 600)
            throw new InputError('Projects are limited to 10 minutes.');
          const job = {
            owner: user,
            name: body.name?.trim() || blocks[0].name,
            id: randomUUID(),
            format: blocks[0].format,
            status: 'rendering',
            progress: 0,
            created_at: new Date().toISOString(),
          };
          jobs.set(job.id, job);
          renderer
            .export(blocks, job.id, (p) => (job.progress = p))
            .then((file) => {
              job.file = file;
              job.status = 'complete';
            })
            .catch((e) => {
              job.status = 'failed';
              job.error = 'Rendering failed. Check the media and template version.';
              console.error('Export failed.', {
                id: job.id,
                code: e.code || 'RENDERER_ERROR',
              });
            });
          return send(202, { id: job.id });
        }
        const t = visibleTemplates.get(match[1]);
        if (!t) return send(404, { error: 'Template not found.' });
        return send(200, customize(t, body));
      }
      if (req.method !== 'GET' && req.method !== 'HEAD')
        return send(405, { error: 'Méthode non autorisée.' });
      const safePath = pathname === '/' ? 'index.html' : decodeURIComponent(pathname).slice(1);
      const file = resolve(distDir, safePath);
      if (!file.startsWith(resolve(distDir) + sep)) return send(404, { error: 'Introuvable.' });
      try {
        const contents = await readFile(file);
        const types = {
          '.html': 'text/html',
          '.js': 'text/javascript',
          '.css': 'text/css',
          '.svg': 'image/svg+xml',
          '.json': 'application/json',
          '.wasm': 'application/wasm',
        };
        res.writeHead(200, {
          'Content-Type': types[extname(file)] || 'application/octet-stream',
          'X-Content-Type-Options': 'nosniff',
        });
        res.end(req.method === 'HEAD' ? undefined : contents);
      } catch (e) {
        if (e.code !== 'ENOENT' && e.code !== 'EISDIR') throw e;
        send(404, { error: 'Fichier introuvable. Lancer npm run build.' });
      }
    } catch (e) {
      if (!(e instanceof InputError)) console.error(e);
      if (!res.headersSent)
        send(e instanceof InputError ? 400 : 500, {
          error: e instanceof InputError ? e.message : 'Erreur serveur.',
        });
    }
  });
  if (templateLoader && localFiles) {
    const sync = setInterval(() => void refreshRemoteTemplates().catch(() => {}), 30000);
    sync.unref();
    server.on('close', () => clearInterval(sync));
  }
  server.exportFile = (owner, id) => exportFile(jobs, owner, id);
  server.activityFile = async (owner, id) =>
    exportFile(jobs, owner, id) || (await projects?.importFile(owner, id)) || null;
  server.drain = async () => {
    await synchronization?.drain();
    await projects?.drain();
    await templateRefresh?.catch(() => {});
    await renderer.pending;
  };
  if (database?.end)
    server.on('close', () => {
      void server.drain().then(() => database.end());
    });
  if (ownedDatabase)
    server.on('close', () => {
      void server.drain().then(() => ownedDatabase.close());
    });
  if (versions) {
    let installing = false;
    const tick = setInterval(async () => {
      if (installing) return;
      installing = true;
      try {
        await (
          await import('./byoc/template-versions.mjs')
        ).installTemplateUpdates({
          versions,
          owner: ownerEmail,
          inspect,
          templates,
          updatesDir: process.env.NODE_UPDATES_DIR,
          keyFile: process.env.UPDATE_PUBLIC_KEY_FILE,
          releaseVersion: process.env.NODE_RELEASE_VERSION,
        });
      } catch {
        console.warn('Template update rejected; existing versions retained.');
      } finally {
        installing = false;
      }
    }, 60000);
    tick.unref();
    server.on('close', () => clearInterval(tick));
  }
  return server;
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const server = await createApp();
  server.listen(Number(process.env.API_PORT || 3001), process.env.HOST || '127.0.0.1', () =>
    console.log('Cavalry Webapp : http://localhost:' + (process.env.API_PORT || 3001)),
  );
}
