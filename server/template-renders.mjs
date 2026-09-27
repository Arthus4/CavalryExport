import { createHash, randomUUID } from 'node:crypto';
import { mkdir, rename, rm, stat } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { join } from 'node:path';
import { archive } from './archive.mjs';
import { fileLabel } from './media-file.mjs';
import { customize } from './templates.mjs';
import { object, text, HttpError } from './http.mjs';
import { outputFormat, outputExtension } from './export-format.mjs';

export const directTemplateTools = [
  {
    name: 'create_export_zip',
    description:
      'Group 1–50 completed account-owned MP4 or MOV exports into one named ZIP, without a timeline. Use job IDs returned by render_template_variants or render_project. Wait until every video is complete. Reuse requestKey on retries. Poll export_status for the returned ZIP job ID, then send_export_telegram and telegram_delivery_status when delivery was requested. Telegram accepts at most 50 MB; larger archives remain available through the protected download path. Never claim a download link was sent as a file.',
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
      'Export up to 50 separate MP4 videos or transparent ProRes 4444 MOV files from a motion template or a project composition. Use format or formats (1–6 unique choices), appending -alpha for MOV. For project compositions, pass projectId, compositionId and revision; optionally pass blockId for one motion. Map names/titles to actual field IDs. Missing fields retain defaults. Use one stable requestKey on retries. Poll export_status and only deliver completed jobs.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['requestKey'],
      anyOf: [
        { required: ['templateId', 'variants'] },
        { required: ['projectId', 'compositionId', 'revision', 'variants'] },
        { required: ['renders'] },
      ],
      properties: {
        templateId: { type: 'string' },
        projectId: { type: 'string', format: 'uuid' },
        compositionId: { type: 'string', format: 'uuid' },
        blockId: { type: 'string', format: 'uuid' },
        revision: { type: 'string', format: 'uuid' },
        requestKey: { type: 'string', maxLength: 160 },
        renders: {
          type: 'array',
          minItems: 1,
          maxItems: 50,
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['name', 'format', 'values'],
            properties: {
              templateId: { type: 'string' },
              projectId: { type: 'string', format: 'uuid' },
              compositionId: { type: 'string', format: 'uuid' },
              blockId: { type: 'string', format: 'uuid' },
              revision: { type: 'string', format: 'uuid' },
              name: { type: 'string', maxLength: 80 },
              format: { type: 'string' },
              values: { type: 'object', additionalProperties: { type: 'string', maxLength: 5000 } },
            },
          },
        },
        format: {
          type: 'string',
          enum: [
            'landscape',
            'portrait',
            'square',
            'landscape-alpha',
            'portrait-alpha',
            'square-alpha',
          ],
        },
        formats: {
          type: 'array',
          minItems: 1,
          maxItems: 6,
          uniqueItems: true,
          items: {
            type: 'string',
            enum: [
              'landscape',
              'portrait',
              'square',
              'landscape-alpha',
              'portrait-alpha',
              'square-alpha',
            ],
          },
        },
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

export function templateRenders({ db, renderer, jobs, templatesFor, projectSource }) {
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
                name: `${i + 1}-${fileLabel(j.name || 'Cavalry')}.${outputExtension(j.format)}`,
              })),
            ),
          ),
          createWriteStream(target + '.pending', { flags: 'wx' }),
        );
        await rename(target + '.pending', target);
        job.file = target;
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
    object(args, [
      'templateId',
      'projectId',
      'compositionId',
      'blockId',
      'revision',
      'requestKey',
      'format',
      'formats',
      'variants',
      'renders',
    ]);
    const requestKey = text(args.requestKey, 160);
    let requests = args.renders;
    if (requests !== undefined) {
      object(args, ['requestKey', 'renders']);
    } else {
      const formats = args.formats ?? [args.format];
      if (
        !Array.isArray(formats) ||
        !formats.length ||
        formats.length > 6 ||
        new Set(formats).size !== formats.length ||
        !Array.isArray(args.variants) ||
        !args.variants.length ||
        args.variants.length > 50
      )
        throw new HttpError(400, 'Choose 1–6 unique formats and 1–50 variants.');
      requests = formats.flatMap((format) =>
        args.variants.map((variant) => {
          object(variant, ['name', 'values']);
          const name = text(variant.name, 80);
          return {
            templateId: args.templateId,
            projectId: args.projectId,
            compositionId: args.compositionId,
            blockId: args.blockId,
            revision: args.revision,
            format,
            name: formats.length > 1 ? `${name.slice(0, 58)} (${format})` : name,
            values: variant.values,
          };
        }),
      );
    }
    if (!Array.isArray(requests) || !requests.length || requests.length > 50)
      throw new HttpError(400, 'Batch limited to 50 files.');
    const prepared = [],
      sources = new Map();
    // Validate every row before admitting any encode, including mixed sources.
    for (const request of requests) {
      object(request, [
        'templateId',
        'projectId',
        'compositionId',
        'blockId',
        'revision',
        'format',
        'name',
        'values',
      ]);
      if (
        Boolean(request.templateId) === Boolean(request.projectId) ||
        !outputFormat(request.format)
      )
        throw new HttpError(400, 'Choose a source and a valid format for every render.');
      const sourceKey = JSON.stringify([
        request.templateId,
        request.projectId,
        request.compositionId,
        request.blockId,
        request.revision,
      ]);
      let template = sources.get(sourceKey);
      if (!template) {
        template = request.projectId
          ? await projectSource?.(bot.owner, request)
          : templatesFor(bot.owner).get(request.templateId);
        if (!template) throw new HttpError(404, 'Source unavailable.');
        sources.set(sourceKey, template);
      }
      prepared.push({
        template,
        sourceKey,
        name: text(request.name, 80),
        format: request.format,
        values: template.validateValues
          ? template.validateValues(request.values)
          : customize(template, { values: request.values }).values,
      });
    }
    if (prepared.reduce((sum, item) => sum + item.template.duration, 0) > 600)
      throw new HttpError(400, 'Batch limited to ten minutes of video.');
    const batchId = uuidHash(bot.owner + ':direct:' + requestKey);
    const revision = uuidHash(
      JSON.stringify(prepared.map(({ template: _template, ...item }) => item)),
    );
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
        format: j.format,
      })),
    });
    if (previous.length) {
      if (previous.length !== prepared.length || previous.some((j) => j.revision !== revision))
        throw new HttpError(409, 'requestKey already used for different variants.');
      return summary(previous);
    }
    if ([...jobs.values()].filter((j) => j.status === 'rendering').length >= 3)
      throw new HttpError(429, 'Exports are busy. Retry after completion.');
    const rows = prepared.map((v, i) => ({
      id: randomUUID(),
      owner: bot.owner,
      name: v.name,
      project_id: batchId,
      format: v.format,
      status: 'rendering',
      progress: 0,
      created_at: new Date().toISOString(),
      key: `direct:${batchId}:${String(i).padStart(2, '0')}`,
      values: v.values,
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
          const template = prepared[index].template;
          const output = outputFormat(job.format);
          const progress = (p) => {
            job.progress = p;
          };
          job.file = template.render
            ? await template.render(job.values, job.format, job.id, progress)
            : await renderer.export(
                [{ ...template, format: output.resolution, values: job.values }],
                job.id,
                progress,
                { alpha: output.alpha, mov: output.alpha },
              );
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
