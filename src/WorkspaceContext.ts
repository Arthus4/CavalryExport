import { createContext } from 'react';
import type { Project, ProjectComposition } from './editor/projectStore';
import type { Composition } from './editor/types';
export const WorkspaceContext = createContext<{
  projects: Project[];
  active: string;
  busy: boolean;
  save: () => Promise<void>;
  openExport: (comp?: Composition | null) => void;
  openBatch: () => void;
  navigate: (view: 'home' | 'projects' | 'files' | 'trash') => void;
  duplicate: () => void;
  create: () => void;
  open: (id: string) => void;
  rename: (name: string) => void;
  compositions: ProjectComposition[];
  activeComposition: string;
  closedCompositionIds: string[];
  closeComposition: (id: string) => void;
  renameComposition: (id: string, name: string) => void;
  createComposition: () => void;
  openComposition: (id: string) => void;
  deleteComposition: (id: string) => void;
  deleteCompositions: (ids: string[]) => void;
  duplicateCompositions: (ids: string[]) => void;
  reorderCompositions: (ids: string[]) => void;
  assetGroups: { id: string; name: string }[];
  assetGroupIds: Record<string, string>;
  createAssetGroup: (name: string) => void;
  renameAssetGroup: (id: string, name: string) => void;
  deleteAssetGroup: (id: string) => void;
  assignAssetGroup: (assetId: string, groupId: string | null) => void;
}>({
  projects: [],
  active: '',
  busy: false,
  save: async () => {},
  openExport: () => {},
  openBatch: () => {},
  navigate: () => {},
  duplicate: () => {},
  create: () => {},
  open: () => {},
  rename: () => {},
  compositions: [],
  activeComposition: '',
  closedCompositionIds: [],
  closeComposition: () => {},
  renameComposition: () => {},
  createComposition: () => {},
  openComposition: () => {},
  deleteComposition: () => {},
  deleteCompositions: () => {},
  duplicateCompositions: () => {},
  reorderCompositions: () => {},
  assetGroups: [],
  assetGroupIds: {},
  createAssetGroup: () => {},
  renameAssetGroup: () => {},
  deleteAssetGroup: () => {},
  assignAssetGroup: () => {},
});
