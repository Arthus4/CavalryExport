import type { MotionBlock, MediaBlock } from './types';
export function uid() {
  return Math.random().toString(36).slice(2, 9);
}

export function toGrid(v: number, enabled: boolean, step = 0.25): number {
  if (!enabled) return v;
  return Math.round(v / step) * step;
}

export function repack(blocks: MotionBlock[]): MotionBlock[] {
  const s = [...blocks].sort((a, b) => a.startTime - b.startTime);
  let t = 0;
  return s.map((b) => {
    const r = { ...b, startTime: t };
    t += b.duration;
    return r;
  });
}

export function fmtTime(s: number): string {
  const h = Math.floor(s / 3600),
    m = Math.floor((s % 3600) / 60),
    ss = Math.floor(s % 60);
  return [h, m, ss].map((n) => String(n).padStart(2, '0')).join(':');
}

export function parseTime(v: string): number | null {
  const parts = v.split(':').map(Number);
  if (parts.some(isNaN)) return null;
  if (parts.length === 1) return parts[0];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] * 3600 + parts[1] * 60 + parts[2];
}

export const laneOf = (block: MotionBlock | MediaBlock): number =>
  block.lane ??
  ('compId' in block ? 1 : block.track === 'overlay' ? 0 : block.track === 'audio' ? 3 : 2);
