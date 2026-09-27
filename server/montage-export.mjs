import {
  validateEffects,
  videoEffects,
  audioEffects,
  crossfadeDuration,
} from '../shared/clipEffects.mjs';
import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, rm, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import ffmpeg from './ffmpeg.mjs';
import { outputFormat } from './export-format.mjs';
import { InputError, customize } from './templates.mjs';

const sizes = {
  landscape: [1920, 1080],
  portrait: [1080, 1920],
  square: [1080, 1080],
};
const safeInput = [
  '-protocol_whitelist',
  'file,pipe',
  '-format_whitelist',
  'image2,mov,matroska,webm,mp3,wav,flac,ogg,aac,png_pipe,jpeg_pipe,webp_pipe',
];
function encode(args, probe = false) {
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpeg, ['-hide_banner', '-nostdin', '-y', ...args], {
      windowsHide: true,
    });
    let log = '';
    const timer = setTimeout(() => child.kill(), 15 * 60 * 1000);
    child.stderr.on('data', (d) => {
      log = (log + d).slice(-8000);
    });
    child.on('error', (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0 || (probe && code === 1 && /Stream #/.test(log))) resolve(log);
      else reject(new Error('Encodage impossible : média illisible ou délai dépassé.'));
    });
  });
}
export async function inspectMedia(file, type) {
  if (type === 'image') return { duration: 10, hasAudio: false };
  const log = await encode([...safeInput, '-i', file], true);
  const match = /Duration: (\d+):(\d+):([\d.]+)/.exec(log);
  const duration = match && Number(match[1]) * 3600 + Number(match?.[2]) * 60 + Number(match?.[3]);
  if (!duration || !Number.isFinite(duration) || duration > 86400)
    throw new Error('Invalid media duration.');
  return { duration, hasAudio: /Stream #[^\n]*Audio:/.test(log) };
}
export function validateMontage(body, templates, files) {
  if (
    body?.name !== undefined &&
    (typeof body.name !== 'string' || !body.name.trim() || body.name.length > 80)
  )
    throw new InputError('Invalid project name.');
  if (
    !body ||
    !Array.isArray(body.clips) ||
    !body.clips.length ||
    body.clips.length > 50 ||
    !Array.isArray(body.formats) ||
    !body.formats.length ||
    body.formats.length > 3 ||
    new Set(body.formats).size !== body.formats.length ||
    body.formats.some((f) => !outputFormat(f))
  )
    throw new InputError('Montage ou formats invalides.');
  const clips = body.clips.map((b) => {
    if (
      !b ||
      !Number.isFinite(b.startTime) ||
      b.startTime < 0 ||
      !Number.isFinite(b.duration) ||
      b.duration < 0.001 ||
      b.startTime + b.duration > 600 ||
      !Number.isFinite(b.sourceOffset ?? 0) ||
      (b.sourceOffset ?? 0) < 0 ||
      (b.sourceOffset ?? 0) > 86400
    )
      throw new InputError('Durée invalide (10 minutes maximum).');
    const lane = b.lane ?? 0;
    if (!Number.isInteger(lane) || lane < 0 || lane > 99) throw new InputError('Piste invalide.');
    const timing = {
      startTime: b.startTime,
      duration: b.duration,
      sourceOffset: b.sourceOffset ?? 0,
      lane,
    };
    if (b.templateId) {
      const t = templates.get(b.templateId);
      if (!t) throw new InputError('Template inconnu.');
      if (Math.abs(t.duration - b.duration) > 0.04)
        throw new InputError('Les compositions Cavalry doivent rester entières.');
      let effects;
      try {
        effects = validateEffects(b);
      } catch {
        throw new InputError('Invalid clip effects.');
      }
      return {
        ...effects,
        ...timing,
        scene: { ...t, values: customize(t, { values: b.values }).values },
      };
    }
    if (
      !['video', 'image', 'music'].includes(b.kind) ||
      !Number.isInteger(b.fileIndex) ||
      b.fileIndex < 0 ||
      b.fileIndex >= files.length
    )
      throw new InputError('Média manquant. Réimportez son fichier.');
    if (b.muted !== undefined && typeof b.muted !== 'boolean')
      throw new InputError('Audio option invalide.');
    let effects;
    try {
      effects = validateEffects(b);
    } catch {
      throw new InputError('Invalid clip effects.');
    }
    return {
      ...effects,
      ...timing,
      kind: b.kind,
      fileIndex: b.fileIndex,
      muted: b.muted === true,
    };
  });
  const visuals = clips.filter((b) => b.kind !== 'music').sort((a, b) => a.startTime - b.startTime);
  if (!visuals.length) throw new InputError('Ajoutez une composition, une vidéo ou une image.');
  const laneEnds = new Map();
  for (const clip of visuals) {
    if (clip.startTime < (laneEnds.get(clip.lane) ?? 0) - 0.001)
      throw new InputError(
        'Placez les clips à la suite sur une même piste, ou utilisez une piste supérieure pour un overlay.',
      );
    laneEnds.set(clip.lane, clip.startTime + clip.duration);
  }
  return { clips, formats: body.formats, ...(body.name ? { name: body.name.trim() } : {}) };
}
export async function receiveMontage(req, templates) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 250_000_000) throw new InputError('Les médias sont limités à 250 Mo par export.');
    chunks.push(chunk);
  }
  let form, body;
  try {
    form = await new Request('http://localhost', {
      method: 'POST',
      headers: { 'content-type': req.headers['content-type'] || '' },
      body: Buffer.concat(chunks),
    }).formData();
    body = JSON.parse(form.get('montage'));
  } catch {
    throw new InputError('Envoi des médias invalide.');
  }
  const files = form.getAll('files');
  if (files.length > 50 || files.some((f) => typeof f === 'string' || !f.size))
    throw new InputError('Fichiers invalides.');
  const validated = validateMontage(body, templates, files),
    dir = await mkdtemp(join(tmpdir(), 'cavalry-export-'));
  try {
    const paths = [];
    for (let i = 0; i < files.length; i++) {
      const path = join(dir, 'media-' + i);
      await writeFile(path, Buffer.from(await files[i].arrayBuffer()));
      paths.push(path);
    }
    return { ...validated, dir, paths };
  } catch (e) {
    await rm(dir, { recursive: true, force: true });
    throw e;
  }
}
export async function renderMontage(renderer, montage, format, id, progress) {
  const output = outputFormat(format);
  if (!output) throw new InputError('Format de sortie invalide.');
  const { clips, paths, dir } = montage,
    [width, height] = sizes[output.resolution],
    prepared = [],
    temporary = [];
  const duration = Math.max(...clips.map((b) => b.startTime + b.duration));
  const outputPath = join(renderer.outputDir, id + (output.alpha ? '.mov' : '.mp4'));
  try {
    const sceneCount = clips.filter((b) => b.scene).length;
    let scenesDone = 0;
    for (const clip of clips) {
      let path = paths[clip.fileIndex];
      // Keep scene alpha until the final layer composite; H.264 intermediates discard it.
      if (clip.scene) {
        path = await renderer.export(
          [{ ...clip.scene, format: output.resolution }],
          randomUUID(),
          (p) => progress(Math.round(((scenesDone + p / 100) / sceneCount) * 55)),
          { alpha: true },
        );
        temporary.push(path);
        scenesDone++;
      }
      prepared.push({ ...clip, path });
    }
    return await renderer.run(async () => {
      const args = [
        '-f',
        'lavfi',
        '-i',
        `color=c=black${output.alpha ? '@0' : ''}:s=${width}x${height}:r=25:d=${duration}${output.alpha ? ',format=rgba' : ''}`,
        '-f',
        'lavfi',
        '-i',
        'anullsrc=r=48000:cl=stereo',
      ];
      const filters = ['[0:v]format=rgba[base]'],
        audio = ['[silence]'];
      filters.push(`[1:a]atrim=duration=${duration},asetpts=PTS-STARTPTS[silence]`);
      const visuals = prepared
        .map((clip, index) => ({ ...clip, index }))
        .filter((b) => b.kind !== 'music')
        .sort((a, b) => (a.lane ?? 0) - (b.lane ?? 0) || a.startTime - b.startTime);
      const crossfadeIn = new Map(),
        crossfadeOut = new Set(),
        tailHold = new Map();
      for (let i = 1; i < visuals.length; i++) {
        const before = visuals[i - 1],
          after = visuals[i];
        if (before.lane !== after.lane) continue;
        const gap = after.startTime - before.startTime - before.duration;
        if (gap > 0 && gap <= 0.04) tailHold.set(before.index, gap);
        const overlap = crossfadeDuration(before, after);
        if (overlap) {
          crossfadeIn.set(after.index, overlap);
          crossfadeOut.add(before.index);
        }
      }
      for (let i = 0; i < prepared.length; i++) {
        const clip = prepared[i],
          input = i + 2;
        const overlap = crossfadeIn.get(i) ?? 0;
        const hold = tailHold.get(i) ?? 0;
        const info = await encode([...safeInput, '-i', clip.path], true);
        if (clip.kind !== 'music' && !/Video:/.test(info))
          throw new Error('Ce fichier ne contient pas d’image lisible.');
        if (clip.kind === 'music' && !/Audio:/.test(info))
          throw new Error('Ce fichier ne contient pas d’audio lisible.');
        // libvpx decodes WebM's separate alpha plane; the native VP8/VP9 decoder drops it.
        const webmAlpha = /alpha_mode\s*:\s*1/i.test(info) && /Video: vp[89]\b/.test(info);
        args.push(
          ...(clip.kind === 'image'
            ? ['-f', 'image2', '-loop', '1']
            : ['-ss', String(clip.sourceOffset ?? 0)]),
          ...safeInput,
          ...(webmAlpha ? ['-c:v', /Video: vp9\b/.test(info) ? 'libvpx-vp9' : 'libvpx'] : []),
          '-i',
          clip.path,
        );
        if (clip.kind !== 'music')
          filters.push(
            `[${input}:v]setpts=PTS-STARTPTS,format=rgba,scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=black@0,setsar=1,fps=25,${overlap ? `tpad=start_mode=clone:start_duration=${overlap},` : ''}tpad=stop_mode=clone:stop_duration=${clip.duration + hold},trim=duration=${clip.duration + overlap + hold},${videoEffects({ ...clip, fadeIn: overlap ? 0 : clip.fadeIn, fadeOut: crossfadeOut.has(i) ? 0 : clip.fadeOut })}${overlap ? `fade=t=in:st=0:d=${overlap}:alpha=1,` : ''}setpts=PTS-STARTPTS+${clip.startTime - overlap}/TB[v${i}]`,
          );
        if (!clip.muted && /Audio:/.test(info)) {
          filters.push(
            `[${input}:a]atrim=duration=${clip.duration},asetpts=PTS-STARTPTS,${audioEffects(clip)}aresample=48000,adelay=${Math.round(clip.startTime * 1000)}:all=1[a${i}]`,
          );
          audio.push(`[a${i}]`);
        }
        progress(55 + Math.round(((i + 1) / prepared.length) * 15));
      }
      let composite = 'base';
      for (const clip of visuals) {
        const next = 'layer' + clip.index;
        const overlap = crossfadeIn.get(clip.index) ?? 0;
        const hold = tailHold.get(clip.index) ?? 0;
        filters.push(
          `[${composite}][v${clip.index}]overlay=x=0:y=0:format=auto:alpha=straight:eof_action=pass:repeatlast=0:enable='gte(t,${clip.startTime - overlap})*lt(t,${clip.startTime + clip.duration + hold})'[${next}]`,
        );
        composite = next;
      }
      filters.push(
        audio.join('') +
          `amix=inputs=${audio.length}:duration=first:normalize=0,alimiter=limit=0.95:latency=1[mix]`,
      );
      // A file avoids Windows command-line limits for multi-track timelines.
      const graph = join(dir, id + '-filters.txt');
      await writeFile(graph, filters.join(';\n'));
      await encode([
        ...args,
        '-filter_complex_script',
        graph,
        '-map',
        `[${composite}]`,
        '-map',
        '[mix]',
        ...(output.alpha
          ? [
              '-c:v',
              'prores_ks',
              '-profile:v',
              '4',
              '-pix_fmt',
              'yuva444p10le',
              '-alpha_bits',
              '16',
            ]
          : ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p']),
        '-c:a',
        'aac',
        '-ar',
        '48000',
        '-ac',
        '2',
        '-t',
        String(duration),
        ...(output.alpha ? [] : ['-movflags', '+faststart']),
        outputPath,
      ]);
      progress(100);
      return outputPath;
    });
  } catch (e) {
    await unlink(outputPath).catch(() => {});
    throw e;
  } finally {
    await Promise.all(temporary.map((p) => unlink(p).catch(() => {})));
  }
}
