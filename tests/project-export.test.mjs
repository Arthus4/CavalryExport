import assert from 'node:assert/strict';
import { test } from 'node:test';
import { projectExport } from '../src/templates/projectExport.ts';

test('export uses the selected project, current values and preserves timed media', () => {
  const library = [{ id: 'template', fields: [{ id: 'title', value: 'Default' }] }];
  const project = {
    id: 'project-a',
    name: 'Client A',
    outputFormat: 'portrait',
    motionBlocks: [
      { id: 'second', compId: 'template', startTime: 2, duration: 2 },
      { id: 'first', compId: 'template', startTime: 0, duration: 2 },
    ],
    compFields: { first: [{ id: 'title', value: 'Updated' }] },
    overlayBlocks: [],
    audioBlocks: [],
    videoMediaBlocks: [],
    sources: [],
    trackNames: [],
  };
  const options = projectExport(project, library);
  assert.equal(options.sequence.id, 'project-a');
  assert.deepEqual(
    options.blocks.map((b) => b.values.title),
    ['Updated', 'Default'],
  );
  assert.ok(options.blocks.every((b) => b.format === 'portrait'));
  assert.equal(options.montage, undefined);
  assert.equal(project.motionBlocks[0].id, 'second');
  const audio = { id: 'music', startTime: 0, duration: 4, track: 'audio' };
  const withMedia = projectExport({ ...project, audioBlocks: [audio] }, library);
  assert.deepEqual(withMedia.blocks, []);
  assert.deepEqual(withMedia.montage.media, [audio]);
  const gap = projectExport({ ...project, motionBlocks: [project.motionBlocks[0]] }, library);
  assert.equal(gap.montage.motion[0].startTime, 2);
  assert.equal(
    projectExport({ ...project, name: 'Renamed', compFields: {} }, library).blocks[0].values.title,
    'Default',
  );
});
