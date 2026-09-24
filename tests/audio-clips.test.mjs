import test from 'node:test';
import assert from 'node:assert/strict';
import { mediaClips, audioPeaks } from '../src/editor/audio.ts';

test('video audio stays linked on the same numbered lane', () => {
  const source = { id: 'video', name: 'Video', type: 'video', duration: 12, hasAudio: true };
  for (const lane of [0, 1, 4]) {
    const [video, audio] = mediaClips(source, 3, lane);
    assert.equal(video.lane, lane);
    assert.equal(audio.lane, lane);
    assert.equal(audio.startTime, video.startTime);
    assert.equal(audio.duration, video.duration);
    assert.equal(audio.linkId, video.linkId);
    assert.notEqual(audio.id, video.id);
    assert.equal(video.muted, true);
    assert.equal(audio.track, 'audio');
  }
  assert.equal(mediaClips({ ...source, hasAudio: false }, 0, 0).length, 1);
});

test('waveform preserves channel transients, silence, and caches decoding', async () => {
  const original = globalThis.AudioContext;
  let decodes = 0,
    closes = 0;
  const left = new Float32Array(48000),
    right = new Float32Array(48000);
  left[100] = 0.25;
  right[24000] = -0.75;
  right[47999] = 1.2;
  globalThis.AudioContext = class {
    async decodeAudioData() {
      decodes++;
      return { duration: 10, numberOfChannels: 2, getChannelData: (i) => (i ? right : left) };
    }
    async close() {
      closes++;
    }
  };
  try {
    const file = new File(['audio'], 'video.mp4');
    const peaks = await audioPeaks(file);
    assert.equal(peaks.length, 1000);
    assert.equal(peaks[2], 0.25);
    assert.equal(peaks[500], 0.75);
    assert.equal(peaks[999], 1);
    assert.equal(peaks[300], 0);
    assert.equal(await audioPeaks(file), peaks);
    assert.equal(decodes, 1);
    assert.equal(closes, 1);
  } finally {
    globalThis.AudioContext = original;
  }
});
