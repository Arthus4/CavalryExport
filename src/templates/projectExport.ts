import type { Project } from '../editor/projectStore';
import type { Composition } from '../editor/types';
import type { ExportOptions } from './ExportDialog';

export function projectExport(
  project: Project,
  library: Composition[],
  comp: Composition | null = null,
): ExportOptions {
  const motion = [...project.motionBlocks].sort((a, b) => a.startTime - b.startTime);
  const media = [...project.overlayBlocks, ...project.audioBlocks, ...project.videoMediaBlocks];
  const fields = (id: string, compId: string) =>
    project.compFields[id] ?? library.find((c) => c.id === compId)?.fields ?? [];
  const blocks = motion.map((block) => ({
    templateId: block.compId,
    format: project.outputFormat,
    values: Object.fromEntries(fields(block.id, block.compId).map((f) => [f.id, f.value])),
  }));
  const montage = { motion, media, sources: project.sources, blocks };
  const hasMedia =
    !!media.length ||
    motion.some(
      (block, i) =>
        Math.abs(block.startTime - (i ? motion[i - 1].startTime + motion[i - 1].duration : 0)) >
        0.001,
    );
  return {
    comp,
    blocks: hasMedia ? [] : blocks,
    montage: hasMedia ? montage : undefined,
    sequence: { id: project.id, name: project.name, montage },
    onSave: () => {
      const data = {
        name: project.name,
        trackNames: project.trackNames,
        videoMediaBlocks: project.videoMediaBlocks,
        motionBlocks: project.motionBlocks.map((b) => ({
          ...b,
          comp: library.find((c) => c.id === b.compId)?.name,
          fields: fields(b.id, b.compId),
        })),
        overlayBlocks: project.overlayBlocks,
        audioBlocks: project.audioBlocks,
      };
      const link = Object.assign(document.createElement('a'), {
        href: URL.createObjectURL(
          new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
        ),
        download: project.name + '.json',
      });
      link.click();
      URL.revokeObjectURL(link.href);
    },
  };
}
