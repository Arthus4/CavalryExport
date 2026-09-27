import { validateEffects } from '../shared/clipEffects.mjs';
import { HttpError, id, object, text } from './http.mjs';
const groups = ['motionBlocks', 'overlayBlocks', 'audioBlocks', 'videoMediaBlocks'];
export async function validateProject(
  input,
  { owner, repo, templates, referencesOnly = false, compositionOnly = false },
) {
  object(input, [
    'id',
    'name',
    'updatedAt',
    'motionBlocks',
    'overlayBlocks',
    'audioBlocks',
    'videoMediaBlocks',
    'sources',
    'compFields',
    'resolution',
    'outputFormat',
    'trackCounts',
    'trackNames',
    ...(!compositionOnly
      ? ['compositions', 'activeCompositionId', 'assetGroups', 'assetGroupIds']
      : []),
  ]);
  if (
    !id(input.id) ||
    !['landscape', 'portrait', 'square'].includes(input.resolution) ||
    (input.outputFormat !== undefined &&
      !['landscape', 'portrait', 'square'].includes(input.outputFormat))
  )
    throw new HttpError(400, 'Invalid project.');
  if (!Array.isArray(input.trackNames) || !input.trackNames.length || input.trackNames.length > 100)
    throw new HttpError(400, 'Invalid tracks.');
  if (!Array.isArray(input.sources) || input.sources.length > 200)
    throw new HttpError(400, 'Too many media.');
  const p = {
    id: input.id,
    name: text(input.name, 80),
    updatedAt: Date.now(),
    resolution: input.resolution,
    trackNames: input.trackNames.map((n) => text(n, 48)),
    sources: [],
    compFields: {},
  };
  if (input.outputFormat) p.outputFormat = input.outputFormat;
  if (input.trackCounts) {
    object(input.trackCounts, ['video', 'audio']);
    for (const v of Object.values(input.trackCounts))
      if (!Number.isInteger(v) || v < 1 || v > 100)
        throw new HttpError(400, 'Invalid track count.');
    p.trackCounts = input.trackCounts;
  }
  const sourceIds = new Set(),
    blockIds = new Set();
  for (const s of input.sources) {
    object(s, ['id', 'name', 'type', 'duration', 'hasAudio', 'waveform', 'assetId']);
    if (
      !id(s.id) ||
      !id(s.assetId) ||
      sourceIds.has(s.id) ||
      !['image', 'video', 'music'].includes(s.type)
    )
      throw new HttpError(400, 'Invalid source.');
    sourceIds.add(s.id);
    const asset = referencesOnly
      ? { media_type: s.type }
      : await repo.asset(owner, p.id, s.assetId);
    if (asset.media_type !== s.type) throw new HttpError(400, 'Media type does not match.');
    if (
      s.duration !== undefined &&
      (!Number.isFinite(s.duration) || s.duration <= 0 || s.duration > 86400)
    )
      throw new HttpError(400, 'Invalid media duration.');
    if (
      s.waveform !== undefined &&
      (!Array.isArray(s.waveform) ||
        s.waveform.length > 8192 ||
        s.waveform.some((v) => !Number.isFinite(v) || v < 0 || v > 1))
    )
      throw new HttpError(400, 'Invalid waveform.');
    p.sources.push({
      ...(s.waveform ? { waveform: s.waveform } : {}),
      id: s.id,
      name: text(s.name, 200),
      type: s.type,
      assetId: s.assetId,
      ...(s.duration === undefined ? {} : { duration: s.duration }),
      hasAudio: s.hasAudio === true,
    });
  }
  let count = 0;
  for (const group of groups) {
    if (!Array.isArray(input[group]) || (count += input[group].length) > 200)
      throw new HttpError(400, 'Too many clips.');
    p[group] = input[group].map((b) => {
      object(b, [
        'id',
        'compId',
        'name',
        'startTime',
        'duration',
        'lane',
        'track',
        'source',
        'sourceId',
        'sourceOffset',
        'linkId',
        'muted',
        'fadeIn',
        'fadeOut',
        'blackFadeIn',
        'blackFadeOut',
        'volume',
        'brightness',
        'contrast',
        'saturation',
        'kind',
      ]);
      if (
        typeof b.id !== 'string' ||
        !/^[a-zA-Z0-9_-]{1,80}$/.test(b.id) ||
        blockIds.has(b.id) ||
        !Number.isFinite(b.startTime) ||
        b.startTime < 0 ||
        !Number.isFinite(b.duration) ||
        b.duration <= 0 ||
        b.startTime + b.duration > 600
      )
        throw new HttpError(400, 'Invalid clip.');
      blockIds.add(b.id);
      const lane =
        b.lane ??
        (group === 'motionBlocks'
          ? 1
          : group === 'overlayBlocks'
            ? 0
            : group === 'audioBlocks'
              ? 3
              : 2);
      if (!Number.isInteger(lane) || lane < 0 || lane >= p.trackNames.length)
        throw new HttpError(400, 'Invalid clip track.');
      const clip = {
        id: b.id,
        startTime: b.startTime,
        duration: b.duration,
        lane,
      };
      if (group === 'motionBlocks') {
        const template = templates.get(b.compId);
        if (!template) throw new HttpError(400, 'Template version unavailable.');
        if (Math.abs(template.duration - b.duration) > 0.04)
          throw new HttpError(400, 'Composition duration must match its template.');
        clip.compId = b.compId;
        try {
          const effects = validateEffects(b);
          clip.fadeIn = effects.fadeIn;
          clip.fadeOut = effects.fadeOut;
          clip.blackFadeIn = effects.blackFadeIn;
          clip.blackFadeOut = effects.blackFadeOut;
        } catch {
          throw new HttpError(400, 'Invalid clip effects.');
        }
        const values = input.compFields?.[b.id] ?? [];
        if (!Array.isArray(values) || values.length > 50)
          throw new HttpError(400, 'Invalid exposed fields.');
        for (const f of values)
          if (
            !template.inputs.some((i) => i.id === f?.id) ||
            typeof f.value !== 'string' ||
            f.value.length > 5000
          )
            throw new HttpError(400, 'Field not exposed.');
        p.compFields[b.id] = template.inputs.map((f) => ({
          id: f.id,
          label: f.label,
          type: 'text',
          value: values.find((v) => v.id === f.id)?.value ?? f.default,
        }));
      } else {
        const source = p.sources.find((s) => s.id === (b.sourceId ?? b.source?.id));
        if (!source) throw new HttpError(400, 'Relink this clip to its media before saving.');
        clip.source = source;
        clip.name = source.name;
        clip.track =
          group === 'audioBlocks' ? 'audio' : group === 'overlayBlocks' ? 'overlay' : 'video-media';
        clip.sourceOffset = b.sourceOffset ?? 0;
        if (
          !Number.isFinite(clip.sourceOffset) ||
          clip.sourceOffset < 0 ||
          clip.sourceOffset > 86400
        )
          throw new HttpError(400, 'Invalid source offset.');
        if (b.linkId !== undefined) {
          if (!id(b.linkId)) throw new HttpError(400, 'Invalid link.');
          clip.linkId = b.linkId;
        }
        clip.muted = b.muted === true;
        try {
          Object.assign(clip, validateEffects(b));
        } catch {
          throw new HttpError(400, 'Invalid clip effects.');
        }
      }
      return clip;
    });
  }
  if (input.compositions !== undefined) {
    if (
      !Array.isArray(input.compositions) ||
      !input.compositions.length ||
      input.compositions.length > 20 ||
      !id(input.activeCompositionId)
    )
      throw new HttpError(400, 'Invalid project compositions.');
    const seen = new Set();
    p.compositions = [];
    for (const c of input.compositions) {
      object(c, [
        'id',
        'name',
        ...groups,
        'compFields',
        'resolution',
        'outputFormat',
        'trackCounts',
        'trackNames',
      ]);
      if (!id(c.id) || seen.has(c.id)) throw new HttpError(400, 'Invalid composition identifier.');
      seen.add(c.id);
      const checked = await validateProject(
        { ...c, id: p.id, sources: p.sources },
        // The parent already checked ownership and types for this shared media library.
        { owner, repo, templates, referencesOnly: true, compositionOnly: true },
      );
      const { id: _id, name: _name, sources: _sources, updatedAt: _updated, ...timeline } = checked;
      const activeTimeline = Object.fromEntries(Object.keys(timeline).map((key) => [key, p[key]]));
      p.compositions.push({
        ...(c.id === input.activeCompositionId ? activeTimeline : timeline),
        id: c.id,
        name: checked.name,
      });
    }
    if (!seen.has(input.activeCompositionId))
      throw new HttpError(400, 'Active composition missing.');
    p.activeCompositionId = input.activeCompositionId;
  } else if (input.activeCompositionId !== undefined)
    throw new HttpError(400, 'Compositions required.');
  if (!compositionOnly) {
    if (input.assetGroups !== undefined) {
      if (!Array.isArray(input.assetGroups) || input.assetGroups.length > 50)
        throw new HttpError(400, 'Invalid asset groups.');
      const seen = new Set();
      p.assetGroups = input.assetGroups.map((group) => {
        object(group, ['id', 'name']);
        if (!id(group.id) || seen.has(group.id)) throw new HttpError(400, 'Invalid asset group.');
        seen.add(group.id);
        return { id: group.id, name: text(group.name, 48) };
      });
    }
    if (input.assetGroupIds !== undefined) {
      if (
        !input.assetGroupIds ||
        typeof input.assetGroupIds !== 'object' ||
        Array.isArray(input.assetGroupIds)
      )
        throw new HttpError(400, 'Invalid asset assignments.');
      const entries = Object.entries(input.assetGroupIds);
      if (entries.length > 220) throw new HttpError(400, 'Too many asset assignments.');
      const validGroups = new Set((p.assetGroups ?? []).map((group) => group.id));
      if (entries.some(([assetId, groupId]) => !id(assetId) || !validGroups.has(groupId)))
        throw new HttpError(400, 'Invalid asset assignment.');
      p.assetGroupIds = Object.fromEntries(entries);
    }
  }
  return p;
}
