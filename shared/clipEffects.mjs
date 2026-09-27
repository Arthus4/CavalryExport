export const effectDefaults = {
  fadeIn: 0,
  fadeOut: 0,
  blackFadeIn: 0,
  blackFadeOut: 0,
  volume: 1,
  brightness: 1,
  contrast: 1,
  saturation: 1,
};
export function validateEffects(value = {}) {
  const result = {};
  for (const [key, fallback] of Object.entries(effectDefaults)) {
    const number = value[key] ?? fallback;
    const max = key.toLowerCase().includes('fade') ? 600 : key === 'volume' ? 1 : 2;
    if (!Number.isFinite(number) || number < 0 || number > max)
      throw new Error('Invalid clip effect: ' + key);
    result[key] = number;
  }
  return result;
}
export function fadeLevel(clip, time) {
  const start = Math.min(clip.fadeIn ?? 0, clip.duration);
  const end = Math.min(clip.fadeOut ?? 0, clip.duration);
  return (
    Math.max(0, Math.min(1, start ? time / start : 1)) *
    Math.max(0, Math.min(1, end ? (clip.duration - time) / end : 1))
  );
}
export function crossfadeDuration(before, after) {
  if (
    !before?.fadeOut ||
    !after?.fadeIn ||
    before.blackFadeOut ||
    after.blackFadeIn ||
    Math.abs(before.startTime + before.duration - after.startTime) > 0.04
  )
    return 0;
  return Math.min(before.fadeOut, after.fadeIn, before.duration, after.duration);
}
export function videoEffects(clip) {
  const filters = [];
  const brightness = clip.brightness ?? 1,
    contrast = clip.contrast ?? 1,
    saturation = clip.saturation ?? 1;
  if (brightness !== 1 || contrast !== 1) {
    const expression = `clip((val*${brightness}-127.5)*${contrast}+127.5,0,255)`;
    filters.push(`lutrgb=r='${expression}':g='${expression}':b='${expression}'`);
  }
  if (saturation !== 1) {
    const s = saturation,
      r = 0.213 * (1 - s),
      g = 0.715 * (1 - s),
      b = 0.072 * (1 - s);
    filters.push(
      `colorchannelmixer=rr=${r + s}:rg=${g}:rb=${b}:gr=${r}:gg=${g + s}:gb=${b}:br=${r}:bg=${g}:bb=${b + s}`,
    );
  }
  if (clip.fadeIn) filters.push(`fade=t=in:st=0:d=${Math.min(clip.fadeIn, clip.duration)}:alpha=1`);
  if (clip.fadeOut)
    filters.push(
      `fade=t=out:st=${Math.max(0, clip.duration - clip.fadeOut)}:d=${Math.min(clip.fadeOut, clip.duration)}:alpha=1`,
    );
  if (clip.blackFadeIn)
    filters.push(`fade=t=in:st=0:d=${Math.min(clip.blackFadeIn, clip.duration)}`);
  if (clip.blackFadeOut)
    filters.push(
      `fade=t=out:st=${Math.max(0, clip.duration - clip.blackFadeOut)}:d=${Math.min(clip.blackFadeOut, clip.duration)}`,
    );
  return filters.length ? filters.join(',') + ',' : '';
}
export function audioEffects(clip) {
  const filters = [`volume=${clip.volume ?? 1}`];
  if (clip.fadeIn) filters.push(`afade=t=in:st=0:d=${Math.min(clip.fadeIn, clip.duration)}`);
  if (clip.fadeOut)
    filters.push(
      `afade=t=out:st=${Math.max(0, clip.duration - clip.fadeOut)}:d=${Math.min(clip.fadeOut, clip.duration)}`,
    );
  return filters.join(',') + ',';
}
