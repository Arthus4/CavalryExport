import { createContext } from 'react';
import type { Project, ProjectComposition } from './editor/projectStore';
import type { Composition } from './editor/types';
export const WorkspaceContext = createContext<{
  projects: Project[];
  active: string;
  busy: boolean;
  save: () => Promise<void>;
  openExport: (comp?: Composition | null) => void;
  duplicate: () => void;
  create: () => void;
  open: (id: string) => void;
  rename: (name: string) => void;
  compositions: ProjectComposition[];
  activeComposition: string;
  createComposition: () => void;
  openComposition: (id: string) => void;
  deleteComposition: (id: string) => void;
  deleteCompositions: (ids: string[]) => void;
  duplicateCompositions: (ids: string[]) => void;
  reorderCompositions: (ids: string[]) => void;
}>({
  projects: [],
  active: '',
  busy: false,
  save: async () => {},
  openExport: () => {},
  duplicate: () => {},
  create: () => {},
  open: () => {},
  rename: () => {},
  compositions: [],
  activeComposition: '',
  createComposition: () => {},
  openComposition: () => {},
  deleteComposition: () => {},
  deleteCompositions: () => {},
  duplicateCompositions: () => {},
  reorderCompositions: () => {},
});
