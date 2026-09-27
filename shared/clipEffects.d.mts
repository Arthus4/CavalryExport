export interface Effects {
  fadeIn?: number;
  fadeOut?: number;
  blackFadeIn?: number;
  blackFadeOut?: number;
  volume?: number;
  brightness?: number;
  contrast?: number;
  saturation?: number;
}
export const effectDefaults: Required<Effects>;
export function validateEffects(value?: Effects): Required<Effects>;
export function fadeLevel(clip: Effects & { duration: number }, time: number): number;
export function crossfadeDuration(
  before: Effects & { startTime: number; duration: number },
  after: Effects & { startTime: number; duration: number },
): number;
export function videoEffects(clip: Effects & { duration: number }): string;
export function audioEffects(clip: Effects & { duration: number }): string;
