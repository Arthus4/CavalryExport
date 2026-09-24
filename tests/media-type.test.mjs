import test from 'node:test';
import assert from 'node:assert/strict';
import { detectMediaType } from '../src/editor/media.ts';

test('drag targets use the same media classification as import', () => {
  assert.equal(detectMediaType({ name: 'clip.mp4', type: 'video/mp4' }), 'video');
  assert.equal(detectMediaType({ name: 'clip.MOV', type: '' }), 'video');
  assert.equal(detectMediaType({ name: 'sound.wav', type: 'audio/wav' }), 'music');
  assert.equal(detectMediaType({ name: 'photo.PNG', type: '' }), 'image');
  assert.equal(detectMediaType({ name: 'unknown.bin', type: '' }), null);
});
