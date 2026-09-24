import type { Project, ProjectComposition } from '../src/editor/projectStore.ts';
export function compositionTimeline(p: ProjectComposition) {
  const {
    motionBlocks,
    overlayBlocks,
    audioBlocks,
    videoMediaBlocks,
    compFields,
    resolution,
    outputFormat,
    trackCounts,
    trackNames,
  } = p;
  return {
    motionBlocks,
    overlayBlocks,
    audioBlocks,
    videoMediaBlocks,
    compFields,
    resolution,
    outputFormat,
    trackCounts,
    trackNames,
  };
}
export function projectCompositions(p: Project): ProjectComposition[] {
  const active = p.activeCompositionId || p.id;
  const list = p.compositions?.length
    ? p.compositions
    : [{ ...compositionTimeline(p), id: active, name: 'Composition 1' }];
  return list.map((c) => (c.id === active ? { ...c, ...compositionTimeline(p) } : c));
}
