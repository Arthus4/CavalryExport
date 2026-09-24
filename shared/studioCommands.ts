import type { Project } from '../src/editor/projectStore.ts';
import type { Composition, MediaBlock, MotionBlock } from '../src/editor/types.ts';
import { mediaClips } from '../src/editor/audio.ts';
import { laneOf } from '../src/editor/utils.ts';
export function studioCommand(
  project: Project,
  library: Composition[],
  args: Record<string, unknown>,
): Project {
  const p = structuredClone(project),
    groups = ['motionBlocks', 'overlayBlocks', 'audioBlocks', 'videoMediaBlocks'] as const;
  const all = () => groups.flatMap((k) => p[k] as (MotionBlock | MediaBlock)[]);
  const text = (value: unknown, max: number) => {
    if (typeof value !== 'string' || !value.trim() || value.length > max)
      throw Error('Invalid text.');
    return value;
  };
  const time = () => {
    if (
      typeof args.startTime !== 'number' ||
      !Number.isFinite(args.startTime) ||
      args.startTime < 0 ||
      args.startTime > 600
    )
      throw Error('Invalid position.');
    return Math.round(args.startTime * 25) / 25;
  };
  const lane = () => {
    if (
      typeof args.lane !== 'number' ||
      !Number.isInteger(args.lane) ||
      args.lane < 0 ||
      args.lane >= p.trackNames.length
    )
      throw Error('Invalid track.');
    return args.lane;
  };
  const block = all().find((b) => b.id === args.blockId);
  const group = groups.find((k) => p[k].some((b) => b.id === args.blockId));
  const linked =
    block && 'linkId' in block && block.linkId
      ? all().filter((b) => 'linkId' in b && b.linkId === block.linkId)
      : block
        ? [block]
        : [];
  switch (args.action) {
    case 'rename':
      p.name = text(args.name, 80);
      break;
    case 'set_format':
      if (!['landscape', 'portrait', 'square'].includes(String(args.format)))
        throw Error('Invalid format.');
      p.resolution = p.outputFormat = args.format as Project['resolution'];
      break;
    case 'set_text': {
      if (!block || !('compId' in block)) throw Error('Composition not found.');
      const fields =
        p.compFields[block.id] ?? library.find((c) => c.id === block.compId)?.fields ?? [];
      const field = fields.find((f) => f.id === args.fieldId && f.type === 'text');
      if (!field || typeof args.value !== 'string' || args.value.length > 10000)
        throw Error('Invalid exposed text field.');
      p.compFields[block.id] = fields.map((f) =>
        f.id === field.id ? { ...f, value: args.value as string } : f,
      );
      break;
    }
    case 'add_template': {
      const comp = library.find((c) => c.id === args.templateId);
      if (!comp) throw Error('Template not found.');
      p.motionBlocks.push({
        id: crypto.randomUUID(),
        compId: comp.id,
        startTime: time(),
        duration: comp.duration,
        lane: lane(),
      });
      break;
    }
    case 'add_media': {
      const source = p.sources.find((s) => s.id === args.sourceId);
      if (!source) throw Error('Media not found.');
      for (const clip of mediaClips(source, time(), lane()))
        p[clip.track === 'audio' ? 'audioBlocks' : 'videoMediaBlocks'].push(clip);
      break;
    }
    case 'move': {
      if (!block) throw Error('Clip not found.');
      const dt = time() - block.startTime,
        dl = lane() - laneOf(block);
      for (const b of linked) {
        const target = laneOf(b) + dl;
        if (target < 0 || target >= p.trackNames.length)
          throw Error('Linked clips must remain on valid tracks.');
        b.startTime += dt;
        b.lane = target;
      }
      break;
    }
    case 'remove': {
      if (!block || !group) throw Error('Clip not found.');
      const ids = new Set(linked.map((b) => b.id));
      for (const key of groups) {
        const list = p[key];
        for (let i = list.length - 1; i >= 0; i--) if (ids.has(list[i].id)) list.splice(i, 1);
      }
      for (const id of ids) delete p.compFields[id];
      break;
    }
    case 'unlink': {
      if (!block || !('linkId' in block) || !block.linkId) throw Error('This clip is not linked.');
      for (const b of linked) if ('linkId' in b) delete b.linkId;
      break;
    }
    case 'remove_audio': {
      if (!block || 'compId' in block) throw Error('Media not found.');
      const ids = new Set(
        linked.filter((b) => 'track' in b && b.track === 'audio').map((b) => b.id),
      );
      p.audioBlocks = p.audioBlocks.filter((b) => !ids.has(b.id));
      for (const b of linked)
        if ('track' in b) {
          if (b.track !== 'audio') b.muted = true;
          delete b.linkId;
        }
      break;
    }
    case 'extract_audio': {
      if (!block || 'compId' in block || block.track === 'audio' || block.muted || block.linkId)
        throw Error('Audio already separated or unavailable.');
      const source = block.source ?? p.sources.find((s) => s.name === block.name);
      if (source?.type !== 'video') throw Error('Select a video.');
      const linkId = crypto.randomUUID();
      block.linkId = linkId;
      block.muted = true;
      p.audioBlocks.push({
        ...block,
        id: crypto.randomUUID(),
        source,
        track: 'audio',
        muted: false,
        lane: laneOf(block),
      });
      break;
    }
    case 'duplicate': {
      if (!block || !group) throw Error('Clip not found.');
      const shift = Math.max(
        ...linked.map(
          (b) =>
            Math.max(
              0,
              ...all()
                .filter((v) => laneOf(v) === laneOf(b))
                .map((v) => v.startTime + v.duration),
            ) - b.startTime,
        ),
      );
      const linkId = linked.length > 1 ? crypto.randomUUID() : undefined;
      for (const b of linked) {
        const key = groups.find((k) => p[k].some((v) => v.id === b.id))!,
          id = crypto.randomUUID();
        (p[key] as (MotionBlock | MediaBlock)[]).push({
          ...b,
          id,
          startTime: b.startTime + shift,
          ...('track' in b ? { linkId } : {}),
        });
        if ('compId' in b)
          p.compFields[id] = structuredClone(
            p.compFields[b.id] ?? library.find((c) => c.id === b.compId)?.fields ?? [],
          );
      }
      break;
    }
    case 'split': {
      if (!block || !group || 'compId' in block) throw Error('Only media clips can be split.');
      const at = time(),
        linkId = linked.length > 1 ? crypto.randomUUID() : undefined;
      for (const b of linked) {
        if ('compId' in b) throw Error('Only media clips can be split.');
        const elapsed = at - b.startTime;
        if (elapsed <= 0 || elapsed >= b.duration)
          throw Error('The split must be inside both linked clips.');
        const key = groups.find((k) => p[k].some((v) => v.id === b.id))!;
        (p[key] as MediaBlock[]).push({
          ...b,
          id: crypto.randomUUID(),
          linkId,
          startTime: at,
          duration: b.duration - elapsed,
          sourceOffset: (b.sourceOffset ?? 0) + elapsed,
        });
        b.duration = elapsed;
      }
      break;
    }
    default:
      throw Error('Unknown command.');
  }
  if (all().length > 200 || all().some((b) => b.startTime + b.duration > 600))
    throw Error('Limit: 200 clips and 10 minutes.');
  return { ...p, updatedAt: Date.now() };
}
