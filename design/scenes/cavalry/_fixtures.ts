import type { Project } from '../../../src/editor/projectStore';
export const projects: Project[] = ['Interview', 'Product launch', 'Lower thirds'].map(
  (name, index) => ({
    id: `demo-${index}`,
    name,
    updatedAt: Date.UTC(2026, 8, 23 - index, 10),
    motionBlocks: [],
    overlayBlocks: [],
    audioBlocks: [],
    videoMediaBlocks: [],
    sources: [],
    compFields: {},
    resolution: 'landscape',
    trackNames: [],
  }),
);
