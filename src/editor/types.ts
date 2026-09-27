export type CompCategory =
  | 'Templates'
  | 'Intro Card'
  | 'Transitions'
  | 'Socials'
  | 'Outro'
  | 'Credits';
export type CompTarget = 'video' | 'overlay';
export type Resolution = 'landscape' | 'portrait' | 'square';
export type TimecodeMode = 'time' | 'frame';

export interface CompField {
  id: string;
  label: string;
  type: 'text' | 'image' | 'video';
  value: string;
}
export interface Composition {
  imported?: boolean;
  versionDate?: number;
  metadata?: { width: number; height: number };
  format?: Resolution;
  folder?: string;
  folderColor?: string;
  id: string;
  name: string;
  category: CompCategory;
  target: CompTarget;
  duration: number;
  color: string;
  fields: CompField[];
}
export interface MotionBlock {
  fadeIn?: number;
  fadeOut?: number;
  blackFadeIn?: number;
  blackFadeOut?: number;
  lane?: number;
  id: string;
  compId: string;
  startTime: number;
  duration: number;
}
export interface MediaBlock {
  fadeIn?: number;
  fadeOut?: number;
  blackFadeIn?: number;
  blackFadeOut?: number;
  volume?: number;
  brightness?: number;
  contrast?: number;
  saturation?: number;
  linkId?: string;
  muted?: boolean;
  sourceOffset?: number;
  lane?: number;
  source?: Source;
  id: string;
  name: string;
  startTime: number;
  duration: number;
  track: 'overlay' | 'audio' | 'video-media';
  kind?: 'transition';
}

export interface Source {
  assetId?: string;
  url?: string;
  hasAudio?: boolean;
  waveform?: number[];
  file?: File;
  duration?: number;
  id: string;
  name: string;
  type: 'video' | 'image' | 'music';
}

export interface Interaction {
  type: 'move' | 'resize-left' | 'resize-right';
  track: 'motion' | 'overlay' | 'audio' | 'video-media';
  blockId: string;
  startX: number;
  origStartTime: number;
  origDuration: number;
  origMotion: MotionBlock[];
  origMedia: MediaBlock[];
}
