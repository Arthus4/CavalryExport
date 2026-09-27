import type { MotionBlock, MediaBlock, Source, CompField, Resolution } from './types';
export type Project = {
  trashedAt?: number;
  assetGroups?: { id: string; name: string }[];
  assetGroupIds?: Record<string, string>;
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
import { projectCompositions } from '../../shared/projectCompositions';
export { compositionTimeline, projectCompositions } from '../../shared/projectCompositions';

let projectScope = 'locked';
export function getProjectScope() {
  return projectScope;
}
export function setProjectScope(scope: string) {
  projectScope = scope;
}

import { api } from '../api';
const projectPath = '/api/projects';
const revisions = new Map<string, string>(),
  assets = new Map<string, string>();
export const projectRevision = (scope: string, id: string) => revisions.get(scope + ':' + id);
export function rememberProject(scope: string, p: Project) {
  if (p.remoteRevision) {
    const key = scope + ':' + p.id;
    if (revisions.get(key) !== p.remoteRevision)
      for (const assetKey of assets.keys())
        if (assetKey.startsWith(key + ':')) assets.delete(assetKey);
    revisions.set(key, p.remoteRevision);
  }
}
function hydrate(p: Project & { revision: string }): Project {
  const sources = p.sources.map((s) => ({
    ...s,
    url: '/api/projects/' + p.id + '/assets/' + s.assetId,
  }));
  const relink = (blocks: Project['videoMediaBlocks']) =>
    blocks.map((b) => ({
      ...b,
      source: sources.find((s) => s.id === b.source?.id) ?? b.source,
    }));
  return {
    ...p,
    remoteRevision: p.revision,
    sources,
    overlayBlocks: relink(p.overlayBlocks),
    audioBlocks: relink(p.audioBlocks),
    videoMediaBlocks: relink(p.videoMediaBlocks),
    compositions: p.compositions?.map((c) => ({
      ...c,
      overlayBlocks: relink(c.overlayBlocks),
      audioBlocks: relink(c.audioBlocks),
      videoMediaBlocks: relink(c.videoMediaBlocks),
    })),
  };
}
export async function listProjects(scope: string, remember = true, trash = false) {
  const { projects } = await api<{
    projects: Array<Project & { revision: string }>;
  }>(projectPath + (trash ? '/trash' : ''));
  return projects.map((raw) => {
    const p = hydrate(raw);
    if (remember) rememberProject(scope, p);
    return p;
  });
}
export async function readProject(id: string) {
  return hydrate(await api<Project & { revision: string }>(projectPath + '/' + id));
}
const blank = (p: Project) => ({
  id: p.id,
  name: p.name,
  updatedAt: p.updatedAt,
  resolution: p.resolution,
  trackNames: p.trackNames,
  motionBlocks: [],
  overlayBlocks: [],
  audioBlocks: [],
  videoMediaBlocks: [],
  sources: [],
  compFields: {},
});
export async function saveProject(p: Project, scope = getProjectScope()) {
  const path = projectPath + '/' + p.id,
    mediaPath = '/api/projects/' + p.id,
    key = scope + ':' + p.id;
  const put = async (project: unknown, revision: string | null) =>
    api<Project & { revision: string }>(path, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project, revision }),
    });
  if (!revisions.has(key)) {
    const result = await put(blank(p), null);
    revisions.set(key, result.revision);
  }
  const sources: Source[] = [];
  for (const source of p.sources) {
    let assetId = assets.get(key + ':' + source.id);
    if (!assetId && source.assetId && source.url === mediaPath + '/assets/' + source.assetId)
      assetId = source.assetId;
    if (!assetId) {
      let file: Blob | undefined = source.file;
      if (
        !file &&
        source.url &&
        /^\/api\/projects\/[a-f0-9-]{36}\/assets\/[a-f0-9-]{36}$/.test(source.url)
      ) {
        const response = await fetch(source.url, { redirect: 'error' });
        if (!response.ok) throw Error('Could not copy media.');
        file = await response.blob();
      }
      if (!file) throw Error('Relink ' + source.name + ' before saving to this node.');
      const result = await api<{ id: string }>(path + '/assets', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/octet-stream',
          'X-File-Name': encodeURIComponent(source.name),
          'X-Media-Type': source.type,
        },
        body: file,
      });
      assetId = result.id;
      assets.set(key + ':' + source.id, assetId);
    }
    sources.push({
      id: source.id,
      name: source.name,
      type: source.type,
      duration: source.duration,
      hasAudio: source.hasAudio,
      waveform: source.waveform,
      assetId,
    });
  }
  const relink = (blocks: Project['videoMediaBlocks']) =>
    blocks.map(({ source, ...b }) => ({
      ...b,
      source: sources.find((s) => s.id === source?.id || (!source && s.name === b.name)),
    }));
  const result = await put(
    {
      ...blank(p),
      outputFormat: p.outputFormat,
      trackCounts: p.trackCounts,
      sources,
      assetGroups: p.assetGroups,
      assetGroupIds: p.assetGroupIds,
      compFields: p.compFields,
      motionBlocks: p.motionBlocks,
      overlayBlocks: relink(p.overlayBlocks),
      audioBlocks: relink(p.audioBlocks),
      videoMediaBlocks: relink(p.videoMediaBlocks),
      ...(p.compositions
        ? {
            activeCompositionId: p.activeCompositionId || p.id,
            compositions: projectCompositions(p).map((c) => ({
              ...c,
              overlayBlocks: relink(c.overlayBlocks),
              audioBlocks: relink(c.audioBlocks),
              videoMediaBlocks: relink(c.videoMediaBlocks),
            })),
          }
        : {}),
    },
    revisions.get(key)!,
  );
  revisions.set(key, result.revision);
}
export async function deleteProject(p: string, scope = getProjectScope()) {
  await api(projectPath + '/' + p, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ revision: revisions.get(scope + ':' + p) }),
  });
  revisions.delete(scope + ':' + p);
}

export async function restoreProject(p: Project, scope = getProjectScope()) {
  const restored = hydrate(
    await api<Project & { revision: string }>(projectPath + '/' + p.id + '/restore', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ revision: p.remoteRevision }),
    }),
  );
  rememberProject(scope, restored);
  return restored;
}

export const loadProjects = (trash = false) => listProjects(getProjectScope(), !trash, trash);
