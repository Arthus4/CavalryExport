import Toast from '../Toast';
import Dialog from '../templates/Dialog';
import I from './Icons';
import ProjectBar from './ProjectBar';
import { readProject, listProjects, projectRevision, rememberProject } from './projectStore';
import ProjectHome from '../workspace/ProjectHome';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  loadProjects,
  saveProject,
  deleteProject,
  getProjectScope,
  projectCompositions,
  compositionTimeline,
  type Project,
} from './projectStore';
import { WorkspaceContext } from '../WorkspaceContext';
import ProjectTabMenu from './ProjectTabMenu';
import ExportDialog, { type ExportOptions } from '../templates/ExportDialog';
import { projectExport } from '../templates/projectExport';
import { useCatalog } from '../templates/Catalog';
import type { Composition } from './types';
import BatchPage, { type StudioBatch } from '../batch/BatchPage';

const blank = (name: string): Project => ({
  id: crypto.randomUUID(),
  name,
  updatedAt: Date.now(),
  motionBlocks: [],
  overlayBlocks: [],
  audioBlocks: [],
  videoMediaBlocks: [],
  sources: [],
  compFields: {},
  resolution: 'landscape',
  trackNames: ['Track 1', 'Track 2'],
});
export default function Montages({
  children,
}: {
  children: (
    project: Project,
    onChange: (project: Project) => void,
    bar: (tabs: ReactNode) => ReactNode,
    active: boolean,
    batch: StudioBatch,
  ) => ReactNode;
}) {
  const { library } = useCatalog();
  const studio = useRef<HTMLElement>(null);
  const [home, setHome] = useState(true),
    [openIds, setOpenIds] = useState<string[]>([]);
  const [batchOpen, setBatchOpen] = useState(false),
    [batchVisited, setBatchVisited] = useState(false);
  const [closedCompositions, setClosedCompositions] = useState<Record<string, string[]>>({});
  const [homeView, setHomeView] = useState<'home' | 'projects' | 'files' | 'trash'>('home');
  useEffect(() => {
    if (home || batchOpen)
      studio.current
        ?.querySelectorAll<HTMLMediaElement>('audio, video')
        .forEach((media) => media.pause());
  }, [home, batchOpen]);
  const [exportOptions, setExportOptions] = useState<Record<string, ExportOptions>>({});
  const [exportMode, setExportMode] = useState<'project' | 'batch'>('batch');
  const [projects, setProjects] = useState<Project[]>([]),
    [active, setActive] = useState(''),
    [status, setStatus] = useState('Loading…'),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const pending = useRef<Project | null>(null),
    saved = useRef<Project | null>(null),
    timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined),
    queue = useRef(Promise.resolve());
  const [trashTarget, setTrashTarget] = useState<Project[] | null>(null);
  const deleting = useRef(false),
    tabsRef = useRef<HTMLDivElement>(null);
  const [renaming, setRenaming] = useState<{
    id: string;
    name: string;
    width: number;
  } | null>(null);
  const renameInput = useRef<HTMLInputElement>(null),
    cancelRename = useRef(false);
  useEffect(() => {
    if (renaming) {
      renameInput.current?.focus();
      renameInput.current?.select();
    }
  }, [renaming?.id]);
  useEffect(() => {
    tabsRef.current
      ?.querySelector<HTMLElement>('[data-active=true]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [active, openIds, home, batchOpen]);
  const scope = useRef(getProjectScope()).current;
  const persist = useCallback(async () => {
    if (deleting.current) return;
    clearTimeout(timer.current);
    const project = pending.current;
    if (!project || project === saved.current) return;
    setStatus('Saving…');
    const job = queue.current.catch(() => {}).then(() => saveProject(project, scope));
    queue.current = job;
    try {
      await job;
      saved.current = project;
      setError('');
      if (pending.current === project) setStatus('Saved');
    } catch (e) {
      setStatus('Not saved');
      setError(e instanceof Error ? e.message : 'Could not save the project.');
      throw e;
    }
  }, [scope]);
  const load = useCallback(() => {
    setError('');
    void loadProjects()
      .then((list) => {
        setProjects(list.sort((a, b) => b.updatedAt - a.updatedAt));
        setStatus('Saved');
      })
      .catch(() => setError('Could not open projects.'));
  }, []);
  useEffect(() => {
    load();
    return () => {
      clearTimeout(timer.current);
      const project = pending.current;
      if (project && project !== saved.current)
        void queue.current
          .catch(() => {})
          .then(() => saveProject(project, scope))
          .catch(() => {});
    };
  }, [load, scope]);
  useEffect(() => {
    let stopped = false,
      running = false;
    const refresh = async () => {
      const current = pending.current;
      if (running || current !== saved.current || busy || deleting.current) return;
      running = true;
      try {
        // Reading remote revisions must not advance the save baseline until
        // these changes are accepted. Otherwise an edit can overwrite a peer.
        const list = await listProjects(scope, false);
        if (stopped || pending.current !== current || saved.current !== current || deleting.current)
          return;
        const next = list.find((p) => p.id === active);
        const changed = next && next.remoteRevision !== projectRevision(scope, active);
        for (const project of list) rememberProject(scope, project);
        if (active && !next) {
          pending.current = null;
          saved.current = null;
          setActive('');
          setHome(true);
        } else if (changed) {
          pending.current = next;
          saved.current = next;
        }
        setProjects(
          list
            .map((p) => (p.id === active && !changed && current ? current : p))
            .sort((a, b) => b.updatedAt - a.updatedAt),
        );
        setOpenIds((ids) => ids.filter((id) => list.some((p) => p.id === id)));
        setError('');
      } catch (e) {
        if (!stopped) setError(e instanceof Error ? e.message : 'Node unavailable.');
      } finally {
        running = false;
      }
    };
    const focus = () => void refresh(),
      visible = () => {
        if (!document.hidden) void refresh();
      };
    const interval = setInterval(() => void refresh(), 3000);
    window.addEventListener('focus', focus);
    document.addEventListener('visibilitychange', visible);
    return () => {
      stopped = true;
      clearInterval(interval);
      window.removeEventListener('focus', focus);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [active, home, busy, scope]);
  const changed = useCallback(
    (project: Project) => {
      if (deleting.current) return;
      project = { ...pending.current, ...project, remoteRevision: pending.current?.remoteRevision };
      pending.current = project;
      setProjects((list) => list.map((p) => (p.id === project.id ? project : p)));
      setStatus('Modified');
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void persist().catch(() => {}), 1000);
    },
    [persist],
  );
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void persist().catch(() => {});
      }
    };
    const leave = (e: BeforeUnloadEvent) => {
      if (pending.current !== saved.current) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    const hidden = () => {
      if (document.visibilityState === 'hidden') void persist().catch(() => {});
    };
    window.addEventListener('keydown', key);
    window.addEventListener('beforeunload', leave);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      window.removeEventListener('keydown', key);
      window.removeEventListener('beforeunload', leave);
      document.removeEventListener('visibilitychange', hidden);
    };
  }, [persist]);
  async function select(id: string) {
    if (busy || (id === active && !home && !batchOpen)) return;
    if (id === active && pending.current?.id === id) {
      setHome(false);
      return;
    }
    setBusy(true);
    try {
      await persist();
      if (pending.current !== saved.current) return;
      const project = await readProject(id);
      if (!project) return;
      rememberProject(scope, project);
      setProjects((list) => list.map((p) => (p.id === id ? project : p)));
      pending.current = project;
      saved.current = project;
      setOpenIds((ids) => (ids.includes(id) ? ids : [...ids, id]));
      setActive(id);
      setHome(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not open the project.');
    } finally {
      setBusy(false);
    }
  }
  async function create(duplicate = false) {
    if (busy) return;
    setBusy(true);
    try {
      await persist();
      if (pending.current !== saved.current) return;
      const project =
        duplicate && pending.current
          ? {
              ...pending.current,
              id: crypto.randomUUID(),
              name: pending.current.name + ' — copy',
              updatedAt: Date.now(),
            }
          : blank('Untitled ' + (projects.length + 1));
      await saveProject(project, scope);
      setProjects((list) => [...list, project]);
      pending.current = project;
      saved.current = project;
      setOpenIds((ids) => [...ids, project.id]);
      setActive(project.id);
      setHome(false);
    } catch {
      setError('Could not save the new project.');
    } finally {
      setBusy(false);
    }
  }
  async function closeProject(id: string) {
    if (busy) return;
    setBusy(true);
    try {
      await persist();
      if (pending.current !== saved.current) return;
      const remaining = openIds.filter((x) => x !== id);
      if (id === active) {
        const next =
          projects.find(
            (p) => p.id === remaining[Math.min(openIds.indexOf(id), remaining.length - 1)],
          ) ?? null;
        pending.current = next;
        saved.current = next;
        setActive(next?.id ?? '');
        if (!next) setHome(true);
      }
      setOpenIds(remaining);
    } catch {
    } finally {
      setBusy(false);
    }
  }
  function removeProjects(ids: string[]) {
    if (busy) return;
    const targets = projects.filter((project) => ids.includes(project.id));
    if (targets.length) {
      setError('');
      setTrashTarget(targets);
    }
  }
  async function confirmTrash(targets = trashTarget) {
    if (!targets?.length || busy || deleting.current) return false;
    const removed = new Set<string>();
    deleting.current = true;
    setBusy(true);
    clearTimeout(timer.current);
    try {
      await queue.current.catch(() => {});
      if (
        pending.current &&
        targets.some((target) => target.id === pending.current?.id) &&
        pending.current !== saved.current
      ) {
        await saveProject(pending.current, scope);
        saved.current = pending.current;
      }
      for (const target of targets) {
        await deleteProject(target.id, scope);
        removed.add(target.id);
      }
      setTrashTarget(null);
      setError('');
      setStatus('Saved');
      return true;
    } catch {
      if (trashTarget) setTrashTarget(targets.filter((target) => !removed.has(target.id)));
      setError('Could not move every selected project to Trash. The remaining projects were kept.');
      return false;
    } finally {
      if (removed.size) {
        const remaining = openIds.filter((id) => !removed.has(id));
        if (pending.current && removed.has(pending.current.id)) {
          const next = projects.find((project) => project.id === remaining[0]) ?? null;
          pending.current = next;
          saved.current = next;
          setActive(next?.id ?? '');
          if (!next) setHome(true);
        }
        setProjects((list) => list.filter((project) => !removed.has(project.id)));
        window.dispatchEvent(new Event('cloud-projects-changed'));
        setOpenIds(remaining);
      }
      deleting.current = false;
      setBusy(false);
    }
  }
  const navigate = (view: 'home' | 'projects' | 'files' | 'trash') => {
    void persist()
      .then(() => {
        if (pending.current === saved.current) {
          setHomeView(view);
          setHome(true);
          setBatchOpen(false);
        }
      })
      .catch(() => {});
  };
  const goHome = () => navigate('home');
  const openBatch = () => {
    if (busy) return;
    void persist()
      .then(() => {
        if (pending.current !== saved.current) return;
        setExportMode('batch');
        if (saved.current) {
          const project = saved.current;
          const options = projectExport(project, library);
          setExportOptions((previous) => ({ ...previous, [project.id]: options }));
        }
        setBatchVisited(true);
        setBatchOpen(true);
      })
      .catch(() => {});
  };
  function moveTab(id: string, target: string) {
    setOpenIds((ids) => {
      const next = ids.filter((x) => x !== id);
      next.splice(ids.indexOf(target), 0, id);
      return next;
    });
  }
  function rename(name: string) {
    if (!pending.current || !name.trim()) return;
    changed({
      ...pending.current,
      name: name.trim().slice(0, 80),
      updatedAt: Date.now(),
    });
  }
  async function beginRename(id: string, width: number) {
    if (busy) return;
    if (pending.current?.id !== id) await select(id);
    if (pending.current?.id !== id) return;
    cancelRename.current = false;
    setRenaming({ id, name: pending.current.name, width });
  }
  function finishRename() {
    if (
      renaming &&
      !cancelRename.current &&
      pending.current?.id === renaming.id &&
      renaming.name.trim() !== pending.current.name
    )
      rename(renaming.name);
    setRenaming(null);
  }
  const project = projects.find((p) => p.id === active);
  async function selectComposition(id?: string) {
    if (busy || !pending.current) return;
    setBusy(true);
    try {
      await persist();
      if (pending.current !== saved.current) return;
      const current = pending.current;
      const compositions = projectCompositions(current);
      let target = compositions.find((c) => c.id === id);
      if (!id) {
        if (compositions.length >= 20) throw Error('A project can contain up to 20 compositions.');
        let number = 1;
        while (compositions.some((c) => c.name === 'Composition ' + number)) number++;
        target = {
          ...compositionTimeline(blank('')),
          id: crypto.randomUUID(),
          name: 'Composition ' + number,
        };
        compositions.push(target);
      }
      if (!target) return;
      setClosedCompositions((previous) => ({
        ...previous,
        [current.id]: (previous[current.id] ?? []).filter((closed) => closed !== target.id),
      }));
      changed({
        ...current,
        ...compositionTimeline(target),
        compositions,
        activeCompositionId: target.id,
        updatedAt: Date.now(),
      });
      await persist();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not open composition.');
    } finally {
      setBusy(false);
    }
  }
  async function duplicateCompositions(ids: string[]) {
    if (busy || !pending.current) return;
    setBusy(true);
    try {
      await persist();
      if (pending.current !== saved.current) return;
      const current = pending.current;
      const compositions = projectCompositions(current);
      const targets = compositions.filter((c) => ids.includes(c.id));
      if (!targets.length) return;
      if (compositions.length + targets.length > 20)
        throw Error('A project can contain up to 20 compositions.');
      for (const source of targets) {
        const base = source.name + ' copy';
        let name = base,
          number = 2;
        while (compositions.some((c) => c.name === name)) name = base + ' ' + number++;
        compositions.push({ ...structuredClone(source), id: crypto.randomUUID(), name });
      }
      changed({ ...current, compositions, updatedAt: Date.now() });
      await persist();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not duplicate composition.');
    } finally {
      setBusy(false);
    }
  }
  async function removeCompositions(ids: string[]) {
    if (busy || !pending.current) return;
    const targets = projectCompositions(pending.current).filter((c) => ids.includes(c.id));
    if (
      !targets.length ||
      !window.confirm(
        (targets.length === 1
          ? 'Delete “' + targets[0].name + '”?'
          : 'Delete these ' + targets.length + ' compositions?') +
          ' Their timelines will be deleted. Project media will be kept.' +
          (targets.length === projectCompositions(pending.current).length
            ? ' A blank composition will remain.'
            : ''),
      )
    )
      return;
    setBusy(true);
    try {
      await persist();
      if (pending.current !== saved.current) return;
      const current = pending.current;
      const remaining = projectCompositions(current).filter((c) => !ids.includes(c.id));
      if (!remaining.length)
        remaining.push({
          ...compositionTimeline(blank('')),
          id: crypto.randomUUID(),
          name: 'Composition 1',
        });
      const next =
        remaining.find((c) => c.id === (current.activeCompositionId || current.id)) || remaining[0];
      changed({
        ...current,
        ...compositionTimeline(next),
        compositions: remaining,
        activeCompositionId: next.id,
        updatedAt: Date.now(),
      });
      await persist();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete composition.');
    } finally {
      setBusy(false);
    }
  }
  async function reorderCompositions(ids: string[]) {
    if (busy || !pending.current) return;
    setBusy(true);
    try {
      await persist();
      if (pending.current !== saved.current) return;
      const current = pending.current;
      const compositions = projectCompositions(current);
      if (
        ids.length !== compositions.length ||
        new Set(ids).size !== ids.length ||
        ids.some((id) => !compositions.some((c) => c.id === id))
      )
        return;
      changed({
        ...current,
        compositions: ids.map((id) => compositions.find((c) => c.id === id)!),
        updatedAt: Date.now(),
      });
      await persist();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not reorder compositions.');
    } finally {
      setBusy(false);
    }
  }
  const workspace = {
    projects,
    active,
    busy,
    save: persist,
    navigate,
    openBatch,
    openExport: (comp: Composition | null = null) => {
      if (!saved.current || pending.current !== saved.current) return;
      const options = projectExport(saved.current, library, comp);
      setExportOptions((previous) => ({ ...previous, [active]: options }));
      setExportMode('project');
      setBatchVisited(true);
      setBatchOpen(true);
    },
    duplicate: () => void create(true),
    create: () => void create(),
    open: (id: string) => void select(id),
    rename,
    compositions: project ? projectCompositions(project) : [],
    activeComposition: project?.activeCompositionId || project?.id || '',
    closedCompositionIds: closedCompositions[active] ?? [],
    closeComposition: async (id: string) => {
      if (busy || !project) return;
      const open = projectCompositions(project).filter(
        (item) => !(closedCompositions[active] ?? []).includes(item.id),
      );
      const remaining = open.filter((item) => item.id !== id);
      if (!remaining.length) {
        goHome();
        return;
      }
      if (id === (project.activeCompositionId || project.id)) {
        const next =
          remaining[
            Math.min(
              open.findIndex((item) => item.id === id),
              remaining.length - 1,
            )
          ];
        await selectComposition(next.id);
        if (pending.current?.activeCompositionId !== next.id) return;
      }
      setClosedCompositions((previous) => ({
        ...previous,
        [active]: [...(previous[active] ?? []), id],
      }));
    },
    renameComposition: (id: string, name: string) => {
      if (!pending.current || busy || !name.trim()) return;
      const current = pending.current;
      changed({
        ...current,
        compositions: projectCompositions(current).map((composition) =>
          composition.id === id ? { ...composition, name: name.trim().slice(0, 80) } : composition,
        ),
        updatedAt: Date.now(),
      });
    },
    createComposition: () => void selectComposition(),
    openComposition: (id: string) => void selectComposition(id),
    deleteComposition: (id: string) => void removeCompositions([id]),
    deleteCompositions: (ids: string[]) => void removeCompositions(ids),
    duplicateCompositions: (ids: string[]) => void duplicateCompositions(ids),
    reorderCompositions: (ids: string[]) => void reorderCompositions(ids),
    assetGroups: project?.assetGroups ?? [],
    assetGroupIds: project?.assetGroupIds ?? {},
    createAssetGroup: (name: string) => {
      if (!pending.current || busy || !name.trim()) return;
      const current = pending.current;
      if ((current.assetGroups?.length ?? 0) >= 50) return;
      changed({
        ...current,
        assetGroups: [
          ...(current.assetGroups ?? []),
          { id: crypto.randomUUID(), name: name.trim().slice(0, 48) },
        ],
        updatedAt: Date.now(),
      });
    },
    renameAssetGroup: (id: string, name: string) => {
      if (!pending.current || busy || !name.trim()) return;
      const current = pending.current;
      changed({
        ...current,
        assetGroups: (current.assetGroups ?? []).map((group) =>
          group.id === id ? { ...group, name: name.trim().slice(0, 48) } : group,
        ),
        updatedAt: Date.now(),
      });
    },
    deleteAssetGroup: (id: string) => {
      if (!pending.current || busy) return;
      const current = pending.current;
      changed({
        ...current,
        assetGroups: (current.assetGroups ?? []).filter((group) => group.id !== id),
        assetGroupIds: Object.fromEntries(
          Object.entries(current.assetGroupIds ?? {}).filter(([, groupId]) => groupId !== id),
        ),
        updatedAt: Date.now(),
      });
    },
    assignAssetGroup: (assetId: string, groupId: string | null) => {
      if (!pending.current || busy) return;
      const current = pending.current;
      if (groupId && !(current.assetGroups ?? []).some((group) => group.id === groupId)) return;
      const next = { ...current.assetGroupIds };
      if (groupId) next[assetId] = groupId;
      else delete next[assetId];
      changed({ ...current, assetGroupIds: next, updatedAt: Date.now() });
    },
  };
  const bar = (workspaceTabs: ReactNode) => (
    <ProjectBar
      busy={busy}
      workspaceTabs={workspaceTabs}
      tabsRef={tabsRef}
      onHome={goHome}
      onCreate={() => void create()}
    >
      {openIds
        .map((id) => projects.find((p) => p.id === id))
        .filter((p): p is Project => !!p)
        .map((p) => (
          <div
            key={p.id}
            className="project-tab-item"
            data-active={p.id === active}
            draggable={!busy && !renaming}
            onDragStart={(e) => {
              e.dataTransfer.setData('application/x-studio-tab', p.id);
              e.dataTransfer.effectAllowed = 'move';
            }}
            onDragOver={(e) => {
              if (e.dataTransfer.types.includes('application/x-studio-tab')) {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
              }
            }}
            onDrop={(e) => {
              const id = e.dataTransfer.getData('application/x-studio-tab');
              if (openIds.includes(id)) {
                e.preventDefault();
                e.stopPropagation();
                moveTab(id, p.id);
              }
            }}
            onAuxClick={(e) => {
              if (e.button === 1) {
                e.preventDefault();
                void closeProject(p.id);
              }
            }}
          >
            {renaming?.id === p.id ? (
              <input
                ref={renameInput}
                className="project-tab-name-input"
                style={{ width: renaming.width }}
                aria-label="Project name"
                maxLength={80}
                value={renaming.name}
                onChange={(e) => setRenaming({ ...renaming, name: e.target.value })}
                onBlur={finishRename}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    e.currentTarget.blur();
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    cancelRename.current = true;
                    setRenaming(null);
                  }
                }}
              />
            ) : (
              <button
                className="project-tab"
                aria-pressed={p.id === active}
                disabled={busy}
                title={p.name + ' · Double-click to rename'}
                onClick={() => void select(p.id)}
                onDoubleClick={(e) =>
                  void beginRename(p.id, e.currentTarget.getBoundingClientRect().width)
                }
                onKeyDown={(e) => {
                  if (e.key === 'F2') {
                    e.preventDefault();
                    void beginRename(p.id, e.currentTarget.getBoundingClientRect().width);
                    return;
                  }
                  if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
                    e.preventDefault();
                    const target =
                      openIds[openIds.indexOf(p.id) + (e.key === 'ArrowLeft' ? -1 : 1)];
                    if (target) moveTab(p.id, target);
                  }
                }}
              >
                {p.name}
              </button>
            )}
            {p.id === active ? (
              <ProjectTabMenu
                id={p.id}
                name={p.name}
                busy={busy}
                onRename={rename}
                onSave={() => void persist().catch(() => {})}
                onDuplicate={() => void create(true)}
                onClose={() => void closeProject(p.id)}
                onDelete={() => removeProjects([p.id])}
              />
            ) : (
              <button
                className="project-tab-close"
                title={'Close ' + p.name}
                aria-label={'Close ' + p.name}
                disabled={busy}
                onClick={() => void closeProject(p.id)}
              >
                <I.Close />
              </button>
            )}
          </div>
        ))}
    </ProjectBar>
  );
  if (status === 'Loading…')
    return (
      <div className="workspace-loading">
        <p role={error ? 'alert' : 'status'}>{error || status}</p>
        {error && <button onClick={load}>Retry</button>}
      </div>
    );
  return (
    <WorkspaceContext.Provider value={workspace}>
      {trashTarget && (
        <Dialog title="Move to Trash?" busy={busy} onClose={() => setTrashTarget(null)}>
          <div className="project-trash-confirm">
            <p
              className="project-trash-name"
              title={trashTarget.map((project) => project.name).join(', ')}
            >
              {trashTarget.length === 1
                ? trashTarget[0].name
                : trashTarget.length + ' projects selected'}
            </p>
            <small>Restore within 30 days. Original media is kept.</small>
            {error && <p role="alert">{error}</p>}
            <div className="project-trash-actions">
              <button disabled={busy} onClick={() => setTrashTarget(null)}>
                Cancel
              </button>
              <button className="primary" disabled={busy} onClick={() => void confirmTrash()}>
                {busy ? 'Moving…' : 'Move to Trash'}
              </button>
            </div>
          </div>
        </Dialog>
      )}
      <div className="workspace-page">
        {error && <Toast message={error} onDismiss={() => setError('')} />}
        {(project || batchVisited) && (
          <BatchPage
            active={batchOpen}
            renderWorkspace={
              project
                ? (view) => (
                    <section
                      ref={studio}
                      className="workspace-studio"
                      aria-label="Editing studio"
                      hidden={home && !batchOpen}
                    >
                      {children(project, changed, bar, !home || batchOpen, {
                        ...view,
                        active: batchOpen,
                        mode: exportMode,
                        onStudio: () => {
                          setHome(false);
                          setBatchOpen(false);
                        },
                      })}
                    </section>
                  )
                : undefined
            }
            workspaceBar={bar}
            onNavigate={(view) => {
              setHomeView(view);
              setHome(true);
              setBatchOpen(false);
            }}
            onStudio={() => {
              if (active) {
                setHome(false);
                setBatchOpen(false);
              } else void create();
            }}
            onBatch={openBatch}
            mode={exportMode}
            projectName={project?.name}
            project={project}
            projectExport={Object.entries(exportOptions).map(([id, options]) => (
              <div key={id} hidden={id !== active}>
                <ExportDialog {...options} embedded onClose={() => setBatchOpen(false)} />
              </div>
            ))}
          />
        )}
        {!batchOpen && (home || !project) && (
          <ProjectHome
            projects={projects}
            busy={busy}
            onOpen={(id) => void select(id)}
            onCreate={() => void create()}
            onBatch={openBatch}
            onDelete={(id) => removeProjects([id])}
            onDeleteMany={removeProjects}
            onTrashProjects={(ids) =>
              confirmTrash(projects.filter((item) => ids.includes(item.id)))
            }
            onRestored={load}
            workspaceBar={bar}
            view={homeView}
            onViewChange={setHomeView}
          />
        )}
      </div>
    </WorkspaceContext.Provider>
  );
}
