import type { MediaBlock } from './types';

export const clipEffectPresets = [
  { id: 'fade-to-black', name: 'Fade to black', group: 'video' },
  { id: 'fade-from-black', name: 'Fade from black', group: 'video' },
  { id: 'crossfade', name: 'Crossfade', group: 'video' },
  { id: 'brighter', name: 'Brighter', group: 'video' },
  { id: 'darker', name: 'Darker', group: 'video' },
  { id: 'black-white', name: 'Black & white', group: 'video' },
  { id: 'high-contrast', name: 'High contrast', group: 'video' },
  { id: 'audio-fade-in', name: 'Fade in', group: 'audio' },
  { id: 'audio-fade-out', name: 'Fade out', group: 'audio' },
  { id: 'mute', name: 'Mute', group: 'audio' },
  { id: 'half-volume', name: 'Half volume', group: 'audio' },
] as const;

export function clipEffectPatch(
  id: string,
  block: MediaBlock,
  side: 'start' | 'end',
): Partial<MediaBlock> | null {
  const preset = clipEffectPresets.find((item) => item.id === id);
  if (!preset || preset.group !== (block.track === 'audio' ? 'audio' : 'video')) return null;
  const duration = Math.min(1, block.duration);
  switch (id) {
    case 'fade-to-black':
      return side === 'start' ? { blackFadeIn: duration } : { blackFadeOut: duration };
    case 'fade-from-black':
      return { blackFadeIn: duration };
    case 'crossfade':
      return side === 'start' ? { fadeIn: duration } : { fadeOut: duration };
    case 'brighter':
      return { brightness: 1.25 };
    case 'darker':
      return { brightness: 0.75 };
    case 'black-white':
      return { saturation: 0 };
    case 'high-contrast':
      return { contrast: 1.25 };
    case 'audio-fade-in':
      return { fadeIn: duration };
    case 'audio-fade-out':
      return { fadeOut: duration };
    case 'mute':
      return { volume: 0 };
    case 'half-volume':
      return { volume: 0.5 };
    default:
      return null;
  }
}
