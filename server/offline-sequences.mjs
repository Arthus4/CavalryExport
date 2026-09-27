import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile, rename, rm, mkdtemp, copyFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { receiveMontage, validateMontage, renderMontage } from './montage-export.mjs';
import { InputError } from './templates.mjs';

const uuid = (value) => typeof value === 'string' && /^[a-f0-9-]{36}$/.test(value);
const fingerprint = (t) =>
  createHash('sha256')
    .update(JSON.stringify([t.source, t.assets, t.inputs, t.compositionId]))
    .digest('hex');
const schema = (properties) => ({
  type: 'object',
  properties,
  additionalProperties: false,
});
export const sequenceTools = [
  {
    name: 'list_sequences',
    description:
      'List server-synchronized sequences for your client. Works with the studio closed. Only the last explicitly synchronized version is available.',
    annotations: { readOnlyHint: true },
    inputSchema: schema({}),
  },
  {
    name: 'export_sequence',
    description:
      'Render a synchronized sequence without a browser. Requires its current revision and a stable requestKey to avoid duplicate exports. Poll export_status, then use send_export_telegram when available for requested Telegram delivery. External gateways can download with MCP Bearer authorization. Never put the token in a URL or message.',
    inputSchema: {
      ...schema({
        projectId: { type: 'string' },
        revision: { type: 'string' },
        format: { type: 'string', enum: ['landscape', 'portrait', 'square'] },
        requestKey: { type: 'string' },
      }),
      required: ['projectId', 'revision', 'format', 'requestKey'],
    },
  },
  {
    name: 'export_status',
    description:
      'Read status for render_project, render_template_variants, create_export_zip or export_sequence. When complete, use send_export_telegram for requested Telegram delivery if available. downloadPath is a protected relative MP4/MOV/ZIP path requiring this MCP origin and Bearer authorization; it is not evidence of delivery. Poll telegram_delivery_status after sending.',
    annotations: { readOnlyHint: true },
    inputSchema: {
      ...schema({ jobId: { type: 'string' } }),
      required: ['jobId'],
    },
  },
];

export async function offlineSequences({ dir, renderer, templatesFor, auth, jobs }) {
  await mkdir(dir, { recursive: true });
  let queue = Promise.resolve(),
    uploads = 0;
  const serial = (fn) => {
    const task = queue.then(fn);
    queue = task.catch(() => {});
    return task;
  };
  const folder = (owner) => join(dir, createHash('sha256').update(owner).digest('hex'));
  async function records(owner) {
    try {
      return JSON.parse(await readFile(join(folder(owner), 'index.json'), 'utf8'));
    } catch (e) {
      if (e.code === 'ENOENT') return [];
      throw e;
    }
  }
  async function list(owner) {
    return (await records(owner)).map(({ id, name, revision, updatedAt }) => ({
      id,
      name,
      revision,
      updatedAt,
    }));
  }
  async function publish(req, owner, id, name) {
    if (!uuid(id) || typeof name !== 'string' || !name.trim() || name.length > 80)
      throw new InputError('Invalid sequence identity.');
    // Validate before accepting any client-owned media or template references.
    if (uploads >= 2) throw new InputError('Sequence uploads are busy. Try again later.');
    uploads++;
    let montage;
    try {
      montage = await receiveMontage(req, templatesFor(owner));
    } catch (e) {
      uploads--;
      throw e;
    }
    try {
      return await serial(async () => {
        if (!auth.isActive(owner)) throw new InputError('Account unavailable.');
        const items = await records(owner),
          previous = items.find((p) => p.id === id);
        if (!previous && items.length >= 20)
          throw new InputError('Maximum 20 synchronized sequences per account.');
        const revision = randomUUID(),
          base = folder(owner),
          destination = join(base, revision);
        await mkdir(destination, { recursive: true });
        try {
          for (let i = 0; i < montage.paths.length; i++)
            await copyFile(montage.paths[i], join(destination, 'media-' + i));
          const clips = montage.clips.map(({ scene, ...clip }) =>
            scene ? { ...clip, templateId: scene.id, values: scene.values } : clip,
          );
          const templateVersions = Object.fromEntries(
            montage.clips.filter((c) => c.scene).map((c) => [c.scene.id, fingerprint(c.scene)]),
          );
          await writeFile(
            join(destination, 'montage.json'),
            JSON.stringify({
              clips,
              fileCount: montage.paths.length,
              templateVersions,
            }),
            { mode: 0o600 },
          );
          const item = {
              id,
              name: name.trim(),
              revision,
              updatedAt: Date.now(),
            },
            next = [...items.filter((p) => p.id !== id), item];
          await writeFile(join(base, 'index.pending'), JSON.stringify(next), {
            mode: 0o600,
          });
          await rename(join(base, 'index.pending'), join(base, 'index.json'));
          // Only an obsolete generated snapshot is removed, never the browser project or original media.
          if (previous && uuid(previous.revision))
            await rm(join(base, previous.revision), {
              recursive: true,
              force: true,
            }).catch(() => {});
          return item;
        } catch (e) {
          await rm(destination, { recursive: true, force: true }).catch(() => {});
          throw e;
        }
      });
    } finally {
      uploads--;
      await rm(montage.dir, { recursive: true, force: true });
    }
  }
  async function start(owner, args) {
    if (
      !uuid(args.projectId) ||
      !uuid(args.revision) ||
      !['landscape', 'portrait', 'square'].includes(args.format) ||
      typeof args.requestKey !== 'string' ||
      !args.requestKey.trim() ||
      args.requestKey.length > 160
    )
      throw new InputError('Invalid export request.');
    return serial(async () => {
      const existing = [...jobs.values()].find(
        (j) => j.owner === owner && j.requestKey === args.requestKey,
      );
      if (existing) {
        if (
          existing.projectId !== args.projectId ||
          existing.revision !== args.revision ||
          existing.format !== args.format
        )
          throw new InputError('This requestKey was used for a different export.');
        return status(owner, existing.id);
      }
      if ([...jobs.values()].filter((j) => j.status === 'rendering').length >= 3)
        throw new InputError('Three exports are running. Try again later.');
      if ([...jobs.values()].filter((j) => j.owner === owner && j.requestKey).length >= 100)
        throw new InputError('Offline export limit reached for this server session.');
      const item = (await records(owner)).find((p) => p.id === args.projectId);
      if (!item || item.revision !== args.revision)
        throw new InputError('Sequence unavailable or changed. Read list_sequences again.');
      const source = join(folder(owner), item.revision),
        data = JSON.parse(await readFile(join(source, 'montage.json'), 'utf8'));
      if (!Number.isInteger(data.fileCount) || data.fileCount < 0 || data.fileCount > 50)
        throw new InputError('Invalid stored media.');
      const validated = validateMontage(
        { clips: data.clips, formats: [args.format] },
        templatesFor(owner),
        Array(data.fileCount).fill({}),
      );
      if (
        validated.clips.some(
          (c) => c.scene && data.templateVersions?.[c.scene.id] !== fingerprint(c.scene),
        )
      )
        throw new InputError(
          'A template changed. Synchronize this sequence again before exporting.',
        );
      const scratch = await mkdtemp(join(tmpdir(), 'cavalry-offline-')),
        paths = [];
      try {
        for (let i = 0; i < data.fileCount; i++) {
          const path = join(scratch, 'media-' + i);
          await copyFile(join(source, 'media-' + i), path);
          paths.push(path);
        }
        await mkdir(renderer.outputDir, { recursive: true });
      } catch (e) {
        await rm(scratch, { recursive: true, force: true });
        throw e;
      }
      if (
        !auth.isActive(owner) ||
        [...jobs.values()].filter((j) => j.status === 'rendering').length >= 3
      ) {
        await rm(scratch, { recursive: true, force: true });
        throw new InputError('Account unavailable or export queue full.');
      }
      const job = {
        ...args,
        id: randomUUID(),
        owner,
        name: item.name,
        status: 'rendering',
        progress: 0,
        created_at: new Date().toISOString(),
      };
      jobs.set(job.id, job);
      void renderMontage(
        renderer,
        { ...validated, dir: scratch, paths },
        job.format,
        job.id,
        (p) => (job.progress = p),
      )
        .then((file) => {
          job.file = file;
          job.status = 'complete';
        })
        .catch(() => {
          job.status = 'failed';
          job.error = 'Rendering failed. Check the sequence media and template version.';
        })
        .finally(() => rm(scratch, { recursive: true, force: true }))
        .catch(console.error);
      return status(owner, job.id);
    });
  }
  function status(owner, id) {
    const job = jobs.get(id);
    if (!job || job.owner !== owner) throw new InputError('Export unavailable.');
    return {
      id: job.id,
      status: job.status,
      progress: job.progress,
      error: job.error,
      ...(job.status === 'complete' ? { downloadPath: '/api/exports/' + job.id + '/video' } : {}),
    };
  }
  return {
    list,
    publish,
    async call(bot, name, args = {}) {
      const tool = sequenceTools.find((t) => t.name === name);
      if (
        !tool ||
        !args ||
        typeof args !== 'object' ||
        Array.isArray(args) ||
        Object.keys(args).some((k) => !Object.hasOwn(tool.inputSchema.properties, k))
      )
        throw new InputError('Invalid tool arguments.');
      if (name === 'list_sequences') return { sequences: await list(bot.owner) };
      if (name === 'export_status') return status(bot.owner, args.jobId);
      if (bot.permission !== 'edit') throw new InputError('Export permission required.');
      return start(bot.owner, args);
    },
  };
}
