import { createHash, randomUUID } from 'node:crypto';
import { copyFile, mkdir, rename, rm, stat } from 'node:fs/promises';
import { constants, createWriteStream } from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { join } from 'node:path';
import { archive } from './archive.mjs';
import { fileLabel } from './project-folders.mjs';
import { customize } from './templates.mjs';
import { object, text, HttpError } from './byoc/http.mjs';

export const directTemplateTools = [
  {
    name: 'create_export_zip',
    description:
      'Group 1–50 completed account-owned MP4 exports into one named ZIP, without a timeline. Use job IDs returned by render_template_variants or render_project. Wait until every video is complete. Reuse requestKey on retries. Poll export_status for the returned ZIP job ID, then send_export_telegram and telegram_delivery_status when delivery was requested. Telegram accepts at most 50 MB; larger archives remain available through the protected download path. Never claim a download link was sent as a file.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['jobIds', 'name', 'requestKey'],
      properties: {
        jobIds: {
          type: 'array',
          minItems: 1,
          maxItems: 50,
          uniqueItems: true,
          items: { type: 'string', format: 'uuid' },
        },
        name: { type: 'string', maxLength: 80 },
        requestKey: { type: 'string', maxLength: 160 },
      },
    },
  },
  {
    name: 'render_template_variants',
    description:
      'Export 1–50 separate MP4 videos directly from a motion, WITHOUT creating a project or putting anything in a timeline. For ten lower thirds, inspect read_template, map each person name/title to the actual exposed field IDs, then supply ten named variants. Missing fields retain template defaults. Ask for missing names/titles rather than inventing them. Use one stable requestKey on retries. Returns one job ID per variant; poll export_status for each, and only deliver when complete. No transparent alpha channel in MP4.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['templateId', 'requestKey', 'format', 'variants'],
      properties: {
        templateId: { type: 'string' },
        requestKey: { type: 'string', maxLength: 160 },
        format: { type: 'string', enum: ['landscape', 'portrait', 'square'] },
        variants: {
          type: 'array',
          minItems: 1,
          maxItems: 50,
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['name', 'values'],
            properties: {
              name: { type: 'string', maxLength: 80 },
              values: { type: 'object', additionalProperties: { type: 'string', maxLength: 5000 } },
            },
          },
        },
      },
    },
  },
];
const uuidHash = (value) => {
  const h = createHash('sha256').update(value).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
};

export function templateRenders({ db, renderer, jobs, templatesFor, localFiles }) {
  let admission = Promise.resolve();
  const pending = new Set();
  async function zip(bot, args) {
    if (bot.permission !== 'edit') throw new HttpError(403, 'Read-only connection.');
    object(args, ['jobIds', 'name', 'requestKey']);
    const name = text(args.name, 80),
      key = text(args.requestKey, 160);
    if (
      !Array.isArray(args.jobIds) ||
      !args.jobIds.length ||
      args.jobIds.length > 50 ||
      new Set(args.jobIds).size !== args.jobIds.length
    )
      throw new HttpError(400, 'Choose 1–50 unique export IDs.');
    const selected = args.jobIds.map((id) => jobs.get(id));
    if (selected.some((j) => !j || j.owner !== bot.owner))
      throw new HttpError(404, 'Export unavailable.');
    if (selected.some((j) => j.status !== 'complete' || j.format === 'zip'))
      throw new HttpError(409, 'Wait for every video to complete.');
    const batchId = uuidHash(bot.owner + ':zip:' + key),
      revision = uuidHash(JSON.stringify([args.jobIds, name]));
    const previous = (
      await db.query('SELECT * FROM cavalry_jobs WHERE owner=$1 AND project_id=$2', [
        bot.owner,
        batchId,
      ])
    ).rows[0];
    if (previous) {
      if (previous.revision !== revision)
        throw new HttpError(409, 'requestKey already used for a different archive.');
      return { id: previous.id, status: previous.status };
    }
    if (pending.size >= 3)
      throw new HttpError(429, 'Archive queue is busy. Retry after completion.');
    const sizes = await Promise.all(selected.map((j) => stat(j.file)));
    if (sizes.some((s) => !s.isFile()) || sizes.reduce((sum, s) => sum + s.size, 0) > 2_000_000_000)
      throw new HttpError(413, 'Archive limited to 2 GB.');
    const job = {
      id: randomUUID(),
      owner: bot.owner,
      name,
      format: 'zip',
      project_id: batchId,
      status: 'rendering',
      progress: 0,
      created_at: new Date().toISOString(),
    };
    await db.query(
      "INSERT INTO cavalry_jobs(owner,id,project_id,revision,request_key,format,project_name,status) VALUES($1,$2,$3,$4,$5,'zip',$6,'rendering')",
      [bot.owner, job.id, batchId, revision, 'zip:' + batchId, name],
    );
    jobs.set(job.id, job);
    const target = join(renderer.outputDir, job.id + '.zip');
    const task = (async () => {
      try {
        await mkdir(renderer.outputDir, { recursive: true });
        await pipeline(
          Readable.from(
            archive(
              selected.map((j, i) => ({
                path: j.file,
                name: `${i + 1}-${fileLabel(j.name || 'Cavalry')}.mp4`,
              })),
            ),
          ),
          createWriteStream(target + '.pending', { flags: 'wx' }),
        );
        await rename(target + '.pending', target);
        job.file = target;
        if (localFiles) {
          const destination = await localFiles.directRenderPath(bot.owner, job);
          await copyFile(target, destination, constants.COPYFILE_EXCL);
          job.file = destination;
        }
        await db.query("UPDATE cavalry_jobs SET status='complete',progress=100 WHERE id=$1", [
          job.id,
        ]);
        job.status = 'complete';
        job.progress = 100;
      } catch {
        job.status = 'failed';
        job.error = 'Archive creation failed.';
        await db
          .query("UPDATE cavalry_jobs SET status='failed',error=$2 WHERE id=$1", [
            job.id,
            job.error,
          ])
          .catch(() => {});
      } finally {
        await rm(target + '.pending', { force: true }).catch(() => {});
      }
    })();
    pending.add(task);
    void task.finally(() => pending.delete(task));
    return { id: job.id, status: job.status };
  }
  async function start(bot, args) {
    if (bot.permission !== 'edit') throw new HttpError(403, 'Read-only connection.');
    object(args, ['templateId', 'requestKey', 'format', 'variants']);
    const requestKey = text(args.requestKey, 160);
    const template = templatesFor(bot.owner).get(args.templateId);
    if (!template) throw new HttpError(404, 'Template unavailable.');
    if (
      !['landscape', 'portrait', 'square'].includes(args.format) ||
      !Array.isArray(args.variants) ||
      !args.variants.length ||
      args.variants.length > 50
    )
      throw new HttpError(400, 'Choose a format and 1–50 variants.');
    // Validate the whole request before admitting any encode.
    const variants = args.variants.map((v) => {
      object(v, ['name', 'values']);
      return { name: text(v.name, 80), values: customize(template, { values: v.values }).values };
    });
    if (template.duration * variants.length > 600)
      throw new HttpError(400, 'Batch limited to ten minutes of video.');
    const batchId = uuidHash(bot.owner + ':direct:' + requestKey);
    const revision = uuidHash(JSON.stringify([args.templateId, args.format, variants]));
    const previous = (
      await db.query(
        'SELECT * FROM cavalry_jobs WHERE owner=$1 AND project_id=$2 ORDER BY request_key',
        [bot.owner, batchId],
      )
    ).rows;
    const summary = (rows) => ({
      batchId,
      jobs: rows.map((j) => ({
        id: j.id,
        name: j.project_name || j.name,
        status: j.status,
        progress: jobs.get(j.id)?.progress ?? j.progress,
      })),
    });
    if (previous.length) {
      if (previous.length !== variants.length || previous.some((j) => j.revision !== revision))
        throw new HttpError(409, 'requestKey already used for different variants.');
      return summary(previous);
    }
    if ([...jobs.values()].filter((j) => j.status === 'rendering').length >= 3)
      throw new HttpError(429, 'Exports are busy. Retry after completion.');
    const rows = variants.map((v, i) => ({
      id: randomUUID(),
      owner: bot.owner,
      name: v.name,
      project_id: batchId,
      format: args.format,
      status: 'rendering',
      progress: 0,
      created_at: new Date().toISOString(),
      key: `direct:${batchId}:${String(i).padStart(2, '0')}`,
    }));
    const parameters = rows.flatMap((j) => [
      j.owner,
      j.id,
      batchId,
      revision,
      j.key,
      j.format,
      j.name,
    ]);
    const values = rows
      .map(
        (_, i) =>
          '(' +
          Array.from({ length: 7 }, (_, k) => '$' + (i * 7 + k + 1)).join(',') +
          ", 'rendering')",
      )
      .join(',');
    await db.query(
      'INSERT INTO cavalry_jobs(owner,id,project_id,revision,request_key,format,project_name,status) VALUES ' +
        values,
      parameters,
    );
    for (const job of rows) jobs.set(job.id, job);
    // Sequential rendering keeps batches bounded; existing renderer also serializes other jobs.
    const task = (async () => {
      for (const [index, job] of rows.entries()) {
        try {
          job.file = await renderer.export(
            [{ ...template, format: args.format, values: variants[index].values }],
            job.id,
            (p) => {
              job.progress = p;
            },
          );
          if (localFiles) {
            const target = await localFiles.directRenderPath(bot.owner, job);
            await copyFile(job.file, target, constants.COPYFILE_EXCL);
            job.file = target;
          }
          await db.query("UPDATE cavalry_jobs SET status='complete',progress=100 WHERE id=$1", [
            job.id,
          ]);
          job.status = 'complete';
          job.progress = 100;
        } catch {
          job.status = 'failed';
          job.error = 'Direct template export failed.';
          await db
            .query("UPDATE cavalry_jobs SET status='failed',error=$2 WHERE id=$1", [
              job.id,
              job.error,
            ])
            .catch(() => {});
        }
      }
    })();
    pending.add(task);
    void task.finally(() => pending.delete(task));
    return summary(rows);
  }
  return {
    call(bot, args, name = 'render_template_variants') {
      const result = admission.then(() =>
        name === 'create_export_zip' ? zip(bot, args) : start(bot, args),
      );
      admission = result.catch(() => {});
      return result;
    },
    async drain() {
      await admission;
      await Promise.allSettled(pending);
    },
  };
}
