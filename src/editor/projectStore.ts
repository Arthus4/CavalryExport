import {
  listNodeProjects,
  saveNodeProject,
  deleteNodeProject,
  restoreNodeProject,
} from './nodeProjectStore';
let storageMode: 'local' | 'node' | 'central' = 'local';
export function setProjectStorage(mode: 'local' | 'node' | 'central') {
  storageMode = mode;
}
export const usesNodeStorage = () => storageMode === 'node';
export const usesCentralStorage = () => storageMode === 'central';
export const usesServerStorage = () => storageMode !== 'local';
let projectScope = 'locked';
export function getProjectScope() {
  return projectScope;
}
export function setProjectScope(scope: string) {
  projectScope = scope;
}
import type { MotionBlock, MediaBlock, Source, CompField, Resolution } from './types';
export type Project = {
  trashedAt?: number;
  compositions?: ProjectComposition[];
  activeCompositionId?: string;
  remoteRevision?: string;
  id: string;
  name: string;
  updatedAt: number;
  motionBlocks: MotionBlock[];
  overlayBlocks: MediaBlock[];
  audioBlocks: MediaBlock[];
  videoMediaBlocks: MediaBlock[];
  sources: Source[];
  compFields: Record<string, CompField[]>;
  resolution: Resolution;
  outputFormat?: Resolution;
  trackCounts?: { video: number; audio: number };
  trackNames: string[];
};
export type ProjectComposition = Pick<
  Project,
  | 'id'
  | 'name'
  | 'motionBlocks'
  | 'overlayBlocks'
  | 'audioBlocks'
  | 'videoMediaBlocks'
  | 'compFields'
  | 'resolution'
  | 'outputFormat'
  | 'trackCounts'
  | 'trackNames'
>;
export { compositionTimeline, projectCompositions } from '../../shared/projectCompositions';
export async function projectDB(scope = projectScope) {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(
      scope === 'legacy' ? 'cavalry-montages' : 'cavalry-montages:' + scope,
      1,
    );
    req.onupgradeneeded = () => req.result.createObjectStore('projects', { keyPath: 'id' });
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    req.onerror = () => reject(req.error);
  });
}
export async function saveProject(project: Project, scope = projectScope) {
  if (usesServerStorage()) return saveNodeProject(project, scope);
  const db = await projectDB(scope);
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('projects', 'readwrite');
      tx.objectStore('projects').put(project);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
export async function deleteProject(id: string, scope = projectScope) {
  if (usesServerStorage()) return deleteNodeProject(id, scope);
  const db = await projectDB(scope);
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('projects', 'readwrite');
      const store = tx.objectStore('projects');
      const request = store.get(id);
      request.onsuccess = () => {
        if (request.result) store.put({ ...request.result, trashedAt: Date.now() });
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
export async function loadProjects(trash = false): Promise<Project[]> {
  if (usesServerStorage()) return listNodeProjects(projectScope, !trash, trash);
  const db = await projectDB();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('projects', 'readwrite');
      const store = tx.objectStore('projects');
      const req = store.getAll();
      let result: Project[] = [];
      req.onsuccess = () => {
        const items = req.result as Project[];
        for (const p of items)
          if (p.trashedAt && p.trashedAt + 30 * 86400000 <= Date.now()) store.delete(p.id);
        result = items.filter((p) =>
          trash ? p.trashedAt && p.trashedAt + 30 * 86400000 > Date.now() : !p.trashedAt,
        );
      };
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(tx.error);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

export async function restoreProject(project: Project, scope = projectScope) {
  if (usesServerStorage()) return restoreNodeProject(project, scope);
  if (!project.trashedAt || project.trashedAt + 30 * 86400000 <= Date.now())
    throw Error('Project expired.');
  const restored = { ...project, trashedAt: undefined };
  await saveProject(restored, scope);
  return restored;
}
