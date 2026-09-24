import type { Source, MediaBlock } from './types';
const cache = new WeakMap<File, Promise<number[] | undefined>>();
export function audioPeaks(file: File): Promise<number[] | undefined> {
  const existing = cache.get(file);
  if (existing) return existing;
  const result = (async () => {
    if (file.size > 128_000_000) return undefined;
    const context = new AudioContext();
    try {
      const buffer = await context.decodeAudioData(await file.arrayBuffer());
      const bins = Math.min(8192, Math.max(512, Math.ceil(buffer.duration * 100))),
        peaks = Array.from({ length: bins }, () => 0);
      for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
        const data = buffer.getChannelData(channel);
        for (let i = 0; i < bins; i++) {
          const start = Math.floor((i * data.length) / bins),
            end = Math.floor(((i + 1) * data.length) / bins);
          for (let j = start; j < end; j++)
            peaks[i] = Math.min(1, Math.max(peaks[i], Math.abs(data[j])));
        }
      }
      return peaks;
    } catch {
      return undefined;
    } finally {
      await context.close();
    }
  })().catch(() => undefined);
  cache.set(file, result);
  return result;
}
export function mediaClips(source: Source, startTime: number, lane: number): MediaBlock[] {
  const block: MediaBlock = {
    id: crypto.randomUUID(),
    source,
    name: source.name,
    startTime,
    duration: source.duration ?? 10,
    lane,
    track: source.type === 'music' ? 'audio' : 'video-media',
  };
  if (source.type !== 'video' || !source.hasAudio) return [block];
  const linkId = crypto.randomUUID();
  return [
    { ...block, linkId, muted: true },
    {
      ...block,
      id: crypto.randomUUID(),
      linkId,
      track: 'audio',
      lane,
    },
  ];
}
