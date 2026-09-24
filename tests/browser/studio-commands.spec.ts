import { test, expect } from '@playwright/test';
import { studioCommand } from '../../src/editor/studioCommands';
import type { Project } from '../../src/editor/projectStore';
test('shared media commands preserve offsets and reject unknown fields', () => {
  const p: Project = {
    id: 'test',
    name: 'Test',
    updatedAt: 0,
    resolution: 'landscape',
    trackNames: ['1', '2', '3', '4'],
    motionBlocks: [],
    audioBlocks: [],
    overlayBlocks: [],
    sources: [],
    compFields: {},
    videoMediaBlocks: [
      {
        id: 'clip',
        name: 'Video',
        track: 'video-media',
        startTime: 0,
        duration: 10,
        sourceOffset: 2,
      },
    ],
  };
  const split = studioCommand(p, [], {
    action: 'split',
    blockId: 'clip',
    startTime: 4,
  });
  expect(split.videoMediaBlocks).toHaveLength(2);
  expect(split.videoMediaBlocks[1].sourceOffset).toBe(6);
  expect(p.videoMediaBlocks[0].duration).toBe(10);
  expect(() =>
    studioCommand(p, [], {
      action: 'move',
      blockId: 'clip',
      startTime: 2,
      lane: 9,
    }),
  ).toThrow();
  expect(() =>
    studioCommand(p, [], {
      action: 'set_text',
      blockId: 'clip',
      fieldId: 'private',
      value: 'x',
    }),
  ).toThrow();
});
