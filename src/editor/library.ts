import type { CompCategory, CompTarget } from './types';
export const CATEGORIES: CompCategory[] = [
  'Templates',
  'Intro Card',
  'Socials',
  'Outro',
  'Credits',
];
export const CAT_COLORS: Record<CompCategory, string> = {
  Templates: '#4f8ef7',
  'Intro Card': '#4f8ef7',
  Transitions: '#4fbd7e',
  Socials: '#d06ff7',
  Outro: '#f76c4f',
  Credits: '#7a7f93',
};
export const CAT_TARGET: Record<CompCategory, CompTarget> = {
  Templates: 'video',
  'Intro Card': 'video',
  Transitions: 'overlay',
  Socials: 'video',
  Outro: 'video',
  Credits: 'video',
};

export const BASE_PX = 64;
export const FPS = 25;
