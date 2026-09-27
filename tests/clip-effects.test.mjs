import test from 'node:test';
import assert from 'node:assert/strict';
import { fadeLevel, validateEffects } from '../shared/clipEffects.mjs';
import { validateMontage } from '../server/montage-export.mjs';
test('clip effects validate values and keep fades bounded after trimming', () => {
  const clip = { duration: 2, fadeIn: 1, fadeOut: 1 };
  assert.equal(fadeLevel(clip, 0), 0);
  assert.equal(fadeLevel(clip, 0.5), 0.5);
  assert.equal(fadeLevel(clip, 1), 1);
  assert.equal(fadeLevel(clip, 2), 0);
  assert.equal(fadeLevel({ duration: 1, fadeIn: 2, fadeOut: 2 }, 0.5), 0.25);
  for (const value of [-1, NaN, Infinity, '1'])
    assert.throws(() => validateEffects({ volume: value }));
  const media = {
    kind: 'image',
    fileIndex: 0,
    duration: 2,
    startTime: 0,
    fadeIn: 0.5,
    saturation: 0,
  };
  const montage = validateMontage({ clips: [media], formats: ['square'] }, new Map(), [{}]);
  assert.equal(montage.clips[0].fadeIn, 0.5);
  assert.equal(montage.clips[0].saturation, 0);
});
