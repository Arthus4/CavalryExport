import ClipEffects from '../editor/ClipEffects';
import { clipEffectPatch } from '../editor/clipEffectPresets';
import { fadeLevel, crossfadeDuration } from '../../shared/clipEffects.mjs';
import type { StudioBatch } from '../batch/BatchPage';
import AddTrackMenu from '../editor/AddTrackMenu';
import { IconButton, InspectorPanel } from '../UI';
import { AccountContext } from '../AccountContext';
import { useContext, Fragment } from 'react';
import Toast from '../Toast';
import { WorkspaceContext } from '../WorkspaceContext';
import { mediaClips } from '../editor/audio';
import AudioProperties from '../editor/AudioProperties';
import { studioCommand } from '../../shared/studioCommands';
import { useStudioAssistant } from '../editor/useStudioAssistant';
import type { Project } from '../editor/projectStore';
import MediaPreview from '../player/MediaPreview';
import { importMedia } from '../editor/media';
import { useProjectMedia } from '../editor/useProjectMedia';
import { WorkspaceTopbar } from '../editor/ProjectBar';
import WorkspaceNavigation from '../workspace/WorkspaceNavigation';
import AnimatedSelection from '../workspace/AnimatedSelection';
import LivePreview from '../player/LivePreview';
import { useState, useRef, useEffect, useCallback } from 'react';
import type {
  Resolution,
  TimecodeMode,
  CompField,
  Composition,
  MotionBlock,
  MediaBlock,
  Source,
  Interaction,
} from '../editor/types';
import { FPS, BASE_PX } from '../editor/library';
import { uid, toGrid, laneOf } from '../editor/utils';
import I from '../editor/Icons';
import Timeline from '../editor/Timeline';
import LibrarySidebar from '../editor/LibrarySidebar';
import BlockEditor from '../editor/BlockEditor';
import PlayControls from '../editor/PlaybackControls';
import { useCatalog } from '../templates/Catalog';
import ImportDialog from '../templates/ImportDialog';
import MobileEditor from '../mobile/MobileEditor';
const DEFAULT_TIMELINE_HEIGHT = 288;
const layoutValue = (key: string, fallback: number) => {
  const stored = sessionStorage.getItem('studio-layout-' + key);
  if (stored === null) return fallback;
  const value = Number(stored);
  return Number.isFinite(value) && value >= 0 ? value : fallback;
};
const rememberLayout = (key: string, value: number) =>
  sessionStorage.setItem('studio-layout-' + key, String(value));
const ASPECT: Record<Resolution, { ratio: string; maxW: string }> = {
  landscape: { ratio: '16/9', maxW: 'min(85%, calc(70vh * 1.777))' },
  portrait: { ratio: '9/16', maxW: 'min(38%, calc(70vh * 0.5625))' },
  square: { ratio: '1/1', maxW: 'min(52%, 70vh)' },
};

function DockPanel({ side, children }: { side: 'left' | 'right'; children: React.ReactNode }) {
  const [width, setWidth] = useState(() => layoutValue(side + '-width', 260)),
    drag = useRef({ x: 0, width: 260 });
  const resize = (value: number) => {
    const next = Math.max(180, Math.min(400, window.innerWidth / 3, value));
    setWidth(next);
    rememberLayout(side + '-width', next);
  };
  return (
    <div className={'studio-dock studio-dock-' + side} style={{ width }}>
      <div className="studio-dock-content">{children}</div>
      <div
        className="studio-dock-handle"
        role="separator"
        aria-label={side === 'left' ? 'Library width' : 'Properties width'}
        aria-orientation="vertical"
        aria-valuemin={180}
        aria-valuemax={Math.min(400, window.innerWidth / 3)}
        aria-valuenow={width}
        tabIndex={0}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          drag.current = { x: e.clientX, width };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId))
            resize(drag.current.width + (e.clientX - drag.current.x) * (side === 'left' ? 1 : -1));
        }}
        onPointerUp={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId))
            e.currentTarget.releasePointerCapture(e.pointerId);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            e.preventDefault();
            resize(width + (e.key === 'ArrowRight' ? 20 : -20) * (side === 'left' ? 1 : -1));
          }
        }}
        onDoubleClick={() => resize(260)}
      >
        <span />
      </div>
    </div>
  );
}

export default function Editor({
  initial,
  onProjectChange,
  workspaceBar,
  active = true,
  batch,
}: {
  initial: Project;
  onProjectChange: (project: Project) => void;
  workspaceBar: (tabs: React.ReactNode) => React.ReactNode;
  active?: boolean;
  batch?: StudioBatch;
}) {
  const { library: LIBRARY } = useCatalog();
  const [importOpen, setImportOpen] = useState(false);
  const [mobile, setMobile] = useState(() => window.innerWidth < 768);
  useEffect(() => {
    const query = window.matchMedia('(max-width: 767px)');
    const update = () => setMobile(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  const workspace = useContext(WorkspaceContext),
    account = useContext(AccountContext);
  const [sessionName, setSessionName] = useState(initial.name);
  useEffect(() => setSessionName(initial.name), [initial.name]);
  const [outputFormat, setOutputFormat] = useState<Resolution | undefined>(initial.outputFormat);
  const [resolution, setResolution] = useState<Resolution>(initial.resolution);
  const [motionBlocks, setMotionBlocks] = useState<MotionBlock[]>(initial.motionBlocks);
  const [overlayBlocks, setOverlayBlocks] = useState<MediaBlock[]>(initial.overlayBlocks);
  const [audioBlocks, setAudioBlocks] = useState<MediaBlock[]>(initial.audioBlocks);
  const [videoMediaBlocks, setVideoMediaBlocks] = useState<MediaBlock[]>(initial.videoMediaBlocks);
  const [sources, setSources] = useState<Source[]>(initial.sources);
  const [previewSource, setPreviewSource] = useState<Source | null>(null);
  const projectMedia = useProjectMedia(initial.id);
  const availableSources = [
    ...sources,
    ...projectMedia.sources.filter(
      (s) => !sources.some((p) => (s.assetId && p.assetId === s.assetId) || p.name === s.name),
    ),
  ];
  const [compFields, setCompFields] = useState<Record<string, CompField[]>>(initial.compFields);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedJoin, setSelectedJoin] = useState<{ beforeId: string; afterId: string } | null>(
    null,
  );
  const [selectedFade, setSelectedFade] = useState<{ id: string; side: 'start' | 'end' } | null>(
    null,
  );
  useEffect(() => {
    if (selectedId) {
      setSelectedJoin(null);
      setSelectedFade(null);
    }
  }, [selectedId]);
  const [currentTime, setCurrentTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!active || batch?.active) {
      setPlaying(false);
      setPreviewSource(null);
    }
  }, [active, batch?.active]);
  const [loop, setLoop] = useState(false);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [tcMode, setTcMode] = useState<TimecodeMode>('time');
  const [trackNames, setTrackNames] = useState(initial.trackNames);
  const [trackCounts, setTrackCounts] = useState(initial.trackCounts ?? { video: 2, audio: 2 });
  const compositionKey = initial.activeCompositionId || initial.id;
  const [loadedCompositionKey, setLoadedCompositionKey] = useState(compositionKey);
  if (loadedCompositionKey !== compositionKey) {
    setLoadedCompositionKey(compositionKey);
    setSessionName(initial.name);
    setOutputFormat(initial.outputFormat);
    setResolution(initial.resolution);
    setMotionBlocks(initial.motionBlocks);
    setOverlayBlocks(initial.overlayBlocks);
    setAudioBlocks(initial.audioBlocks);
    setVideoMediaBlocks(initial.videoMediaBlocks);
    setSources(initial.sources);
    setCompFields(initial.compFields);
    setTrackNames(initial.trackNames);
    setTrackCounts(initial.trackCounts ?? { video: 2, audio: 2 });
    setSelectedId(null);
    setSelectedJoin(null);
    setSelectedFade(null);
    setCurrentTime(0);
    setPlaying(false);
    setPreviewSource(null);
  }
  const addTrack = (group: 'video' | 'audio') => {
    const blocks =
      group === 'audio' ? audioBlocks : [...motionBlocks, ...overlayBlocks, ...videoMediaBlocks];
    const count = Math.max(1, trackCounts[group], ...blocks.map((b) => laneOf(b) + 1)) + 1;
    setTrackCounts((previous) => ({ ...previous, [group]: count }));
    setTrackNames((names) =>
      Array.from(
        { length: Math.max(names.length, count) },
        (_, i) => names[i] ?? 'Track ' + (i + 1),
      ),
    );
  };
  const removeTrack = (group: 'video' | 'audio', lane: number) => {
    const blocks =
      group === 'audio' ? audioBlocks : [...motionBlocks, ...overlayBlocks, ...videoMediaBlocks];
    const count = Math.max(1, trackCounts[group], ...blocks.map((b) => laneOf(b) + 1));
    if (
      !Number.isInteger(lane) ||
      lane < 0 ||
      lane >= count ||
      count <= 1 ||
      blocks.some((b) => laneOf(b) === lane)
    )
      return;
    const shift = <T extends MotionBlock | MediaBlock>(items: T[]): T[] =>
      items.map((b) => (laneOf(b) > lane ? { ...b, lane: laneOf(b) - 1 } : b));
    if (group === 'audio') setAudioBlocks(shift);
    else {
      setMotionBlocks(shift);
      setVideoMediaBlocks(shift);
      setOverlayBlocks(shift);
    }
    setTrackCounts((previous) => ({ ...previous, [group]: count - 1 }));
    setActiveLane(0);
  };
  const renameTrack = (index: number, name: string) =>
    setTrackNames((names) => names.map((n, i) => (i === index ? name : n)));
  const [activeLane, setActiveLane] = useState(1);
  const [timelineHeight, setTimelineHeight] = useState(() =>
    layoutValue('timeline-height', DEFAULT_TIMELINE_HEIGHT),
  );
  const timelineResize = useRef({
    y: 0,
    height: DEFAULT_TIMELINE_HEIGHT,
    max: DEFAULT_TIMELINE_HEIGHT,
  });
  const resizeTimeline = (height: number) => {
    const next =
      height < 100 ? 0 : Math.max(140, Math.min(Math.max(140, window.innerHeight - 200), height));
    setTimelineHeight(next);
    rememberLayout('timeline-height', next);
  };
  const [timelineZoom, setTimelineZoom] = useState(1);

  // Preview pan/zoom
  const [previewScale, setPreviewScale] = useState(1);
  const [previewOffset, setPreviewOffset] = useState({ x: 0, y: 0 });

  // Opening or accepting a remote revision is not a local edit. Compare the
  // editable state references so StrictMode also leaves the revision intact.
  const lastProjectState = useRef<{ key: string; values: unknown[] }>({
    key: compositionKey,
    values: [
      sessionName,
      motionBlocks,
      overlayBlocks,
      audioBlocks,
      videoMediaBlocks,
      sources,
      compFields,
      resolution,
      outputFormat,
      trackCounts,
      trackNames,
    ],
  });
  useEffect(() => {
    const state = [
      sessionName,
      motionBlocks,
      overlayBlocks,
      audioBlocks,
      videoMediaBlocks,
      sources,
      compFields,
      resolution,
      outputFormat,
      trackCounts,
      trackNames,
    ];
    if (lastProjectState.current.key !== compositionKey) {
      lastProjectState.current = { key: compositionKey, values: state };
      return;
    }
    if (state.every((value, index) => Object.is(value, lastProjectState.current.values[index])))
      return;
    lastProjectState.current = { key: compositionKey, values: state };
    onProjectChange({
      id: initial.id,
      name: sessionName,
      updatedAt: Date.now(),
      motionBlocks,
      overlayBlocks,
      audioBlocks,
      videoMediaBlocks,
      sources,
      compFields,
      resolution,
      outputFormat,
      trackCounts,
      trackNames,
    });
  }, [
    sessionName,
    motionBlocks,
    overlayBlocks,
    audioBlocks,
    videoMediaBlocks,
    sources,
    compFields,
    resolution,
    outputFormat,
    trackCounts,
    trackNames,
    onProjectChange,
    initial.id,
    compositionKey,
  ]);
  const currentProject: Project = {
    id: initial.id,
    name: sessionName,
    updatedAt: 0,
    motionBlocks,
    overlayBlocks,
    audioBlocks,
    videoMediaBlocks,
    sources,
    compFields,
    resolution,
    outputFormat,
    trackCounts,
    trackNames,
  };
  const [editError, setEditError] = useState('');
  const applyStudioProject = (p: Project) => {
    setPlaying(false);
    setPreviewSource(null);
    setSelectedId(null);
    setSessionName(p.name);
    setMotionBlocks(p.motionBlocks);
    setOverlayBlocks(p.overlayBlocks);
    setAudioBlocks(p.audioBlocks);
    setVideoMediaBlocks(p.videoMediaBlocks);
    setSources(p.sources);
    setCompFields(p.compFields);
    setResolution(p.resolution);
    setOutputFormat(p.outputFormat);
    setTrackNames(p.trackNames);
    setTrackCounts(p.trackCounts ?? { video: 2, audio: 2 });
  };
  const assistant = useStudioAssistant(
    currentProject,
    LIBRARY,
    applyStudioProject,
    active ? account.email : null,
  );
  const pxPerSec = BASE_PX * timelineZoom;
  const importInputRef = useRef<HTMLInputElement>(null);
  const timelineScrollRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);

  // Undo
  const histRef = useRef<MotionBlock[][]>([initial.motionBlocks.map((b) => ({ ...b }))]);
  const histIdx = useRef(0);
  useEffect(() => {
    histRef.current = [initial.motionBlocks.map((block) => ({ ...block }))];
    histIdx.current = 0;
  }, [compositionKey]);
  const saveHist = useCallback((blocks: MotionBlock[]) => {
    histRef.current = histRef.current.slice(0, histIdx.current + 1);
    histRef.current.push(blocks.map((b) => ({ ...b })));
    histIdx.current = histRef.current.length - 1;
  }, []);

  // Interaction
  const iaRef = useRef<Interaction | null>(null);

  const handleStartInteraction = useCallback(
    (ia: Omit<Interaction, 'origMotion' | 'origMedia'>) => {
      const comp = LIBRARY.find(
        (c) => c.id === motionBlocks.find((b) => b.id === ia.blockId)?.compId,
      );
      if (ia.track === 'motion' && comp?.imported && ia.type !== 'move') return;
      iaRef.current = {
        ...ia,
        origMotion: motionBlocks.map((b) => ({ ...b })),
        origMedia: [...overlayBlocks, ...audioBlocks, ...videoMediaBlocks].map((b) => ({ ...b })),
      };
      document.body.style.cursor = ia.type === 'move' ? 'grabbing' : 'ew-resize';
    },
    [motionBlocks, overlayBlocks, audioBlocks, videoMediaBlocks, LIBRARY],
  );

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const ia = iaRef.current;
      if (!ia) return;
      const dx = e.clientX - ia.startX;
      const rawDelta = dx / pxPerSec;
      const dt = toGrid(rawDelta, snapEnabled);
      const target = document
        .elementFromPoint(e.clientX, e.clientY)
        ?.closest<HTMLElement>('[data-lane]');
      const lane = target ? Number(target.dataset.lane) : undefined;
      const original = ia.origMedia.find((b) => b.id === ia.blockId);
      const peers = original?.linkId
        ? ia.origMedia.filter((b) => b.linkId === original.linkId)
        : original
          ? [original]
          : [];
      const laneDelta =
        lane === undefined
          ? 0
          : lane - laneOf(original ?? ia.origMotion.find((b) => b.id === ia.blockId)!);
      const validLane = peers.every(
        (b) => laneOf(b) + laneDelta >= 0 && laneOf(b) + laneDelta < trackNames.length,
      );
      let moveDelta = dt;
      if (ia.type === 'move' && snapEnabled && original) {
        const destinationLane = laneOf(original) + (validLane ? laneDelta : 0);
        const movingIds = new Set(peers.map((b) => b.id));
        const snapCandidates = ia.origMedia
          .filter(
            (b) =>
              !movingIds.has(b.id) && b.track === original.track && laneOf(b) === destinationLane,
          )
          .flatMap((b) => [
            b.startTime + b.duration - original.startTime,
            b.startTime - original.startTime - original.duration,
          ]);
        const closest = snapCandidates.reduce<number | null>(
          (best, candidate) =>
            Math.abs(candidate - rawDelta) < Math.abs((best ?? Infinity) - rawDelta)
              ? candidate
              : best,
          null,
        );
        if (closest !== null && Math.abs(closest - rawDelta) * pxPerSec <= 14) moveDelta = closest;
      }
      const delta = Math.max(
        -Math.min(...(peers.length ? peers.map((b) => b.startTime) : [ia.origStartTime])),
        moveDelta,
      );
      const update = <T extends MotionBlock | MediaBlock>(prev: T[]) =>
        prev.map((b) => {
          const base = ia.origMedia.find((v) => v.id === b.id);
          const affected =
            b.id === ia.blockId || !!(original?.linkId && base?.linkId === original.linkId);
          if (!affected) return b;
          if (ia.type === 'move')
            return {
              ...b,
              startTime: (base?.startTime ?? ia.origStartTime) + delta,
              lane:
                laneOf(base ?? ia.origMotion.find((v) => v.id === b.id) ?? b) +
                (validLane ? laneDelta : 0),
            };
          if (ia.type === 'resize-right') {
            const limit = Math.min(
              ...(peers.length
                ? peers.map((v) =>
                    v.source?.type === 'image'
                      ? Infinity
                      : (v.source?.duration ?? Infinity) - (v.sourceOffset ?? 0),
                  )
                : [Infinity]),
            );
            return {
              ...b,
              duration: Math.min(limit, Math.max(1 / FPS, ia.origDuration + dt)),
            };
          }
          const minDelta = Math.max(
            ...(peers.length
              ? peers.map((v) => -Math.min(v.startTime, v.sourceOffset ?? 0))
              : [-ia.origStartTime]),
          );
          const change = Math.max(minDelta, Math.min(ia.origDuration - 1 / FPS, dt));
          return {
            ...b,
            startTime: (base?.startTime ?? ia.origStartTime) + change,
            duration: (base?.duration ?? ia.origDuration) - change,
            ...(base ? { sourceOffset: (base.sourceOffset ?? 0) + change } : {}),
          };
        });
      if (ia.track === 'motion') setMotionBlocks(update);
      else {
        setOverlayBlocks(update);
        setAudioBlocks(update);
        setVideoMediaBlocks(update);
      }
    };
    const onUp = () => {
      if (iaRef.current?.track === 'motion') saveHist(motionBlocks);
      iaRef.current = null;
      document.body.style.cursor = '';
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [pxPerSec, snapEnabled, motionBlocks, saveHist, trackNames.length]);

  // Play
  const playbackTime = useRef(0);
  const [speed, setSpeed] = useState(1);
  const [readyScenes, setReadyScenes] = useState<Record<string, boolean>>({});
  const sceneReady = useCallback(
    (id: string, ready: boolean) =>
      setReadyScenes((previous) =>
        previous[id] === ready ? previous : { ...previous, [id]: ready },
      ),
    [],
  );
  const readyAt = (time: number) =>
    trackNames.every((_, lane) => {
      const laneBlocks = [...motionBlocks, ...overlayBlocks, ...videoMediaBlocks]
        .filter((b) => laneOf(b) === lane)
        .sort((a, b) => a.startTime - b.startTime);
      const b = laneBlocks
        .filter((b) => time >= b.startTime && time < b.startTime + b.duration)
        .at(-1);
      const next =
        b && laneBlocks.find((candidate) => candidate.startTime >= b.startTime + b.duration - 0.04);
      const overlap = b && next ? crossfadeDuration(b, next) : 0;
      const transitionReady =
        !next ||
        !overlap ||
        time < next.startTime - overlap ||
        !!readyScenes[next.id + ('compId' in next ? ':' + (outputFormat ?? 'native') : ':media')];
      return (
        transitionReady &&
        (!b ||
          ('compId' in b
            ? !!readyScenes[b.id + ':' + (outputFormat ?? 'native')]
            : !!readyScenes[b.id + ':media']))
      );
    });
  const readiness = useRef(readyAt);
  readiness.current = readyAt;
  const renderReady = readyAt(currentTime);
  const totalDuration =
    Math.max(
      motionBlocks.reduce((m, b) => Math.max(m, b.startTime + b.duration), 0),
      overlayBlocks.reduce((m, b) => Math.max(m, b.startTime + b.duration), 0),
      audioBlocks.reduce((m, b) => Math.max(m, b.startTime + b.duration), 0),
      videoMediaBlocks.reduce((m, b) => Math.max(m, b.startTime + b.duration), 0),
    ) || 30;

  const seek = useCallback(
    (value: number) => {
      if (!Number.isFinite(value)) return;
      const time = Math.max(0, Math.min(totalDuration, value));
      playbackTime.current = time;
      setCurrentTime(time);
      setPlaying(false);
      setPreviewSource(null);
      const frame = Math.max(0, time - (time === totalDuration ? 1 / FPS : 0));
      setSelectedId(
        [...videoMediaBlocks, ...motionBlocks, ...audioBlocks].find(
          (b) => frame >= b.startTime && frame < b.startTime + b.duration,
        )?.id ?? null,
      );
    },
    [totalDuration, motionBlocks, videoMediaBlocks, audioBlocks],
  );
  const togglePlay = useCallback(() => {
    setPreviewSource(null);
    if (playing) {
      seek(playbackTime.current);
      return;
    }

    if (playbackTime.current >= totalDuration) {
      playbackTime.current = 0;
      setCurrentTime(0);
    }
    setPlaying(true);
  }, [playing, seek, totalDuration, motionBlocks, videoMediaBlocks, audioBlocks, selectedId]);
  const rewind = useCallback(() => seek(0), [seek]);
  useEffect(() => {
    if (!playing) playbackTime.current = currentTime;
  }, [currentTime, playing]);
  useEffect(() => {
    if (!playing) return;
    let frame: number,
      last = performance.now();
    const tick = (now: number) => {
      const elapsed = Math.min((now - last) / 1000, 0.1);
      last = now;
      const candidate = playbackTime.current + elapsed * speed;
      const next = loop ? candidate % totalDuration : candidate;
      if (!readiness.current(next)) {
        frame = requestAnimationFrame(tick);
        return;
      }
      if (next >= totalDuration && !loop) {
        seek(totalDuration);
        return;
      }
      playbackTime.current = loop ? next % totalDuration : next;
      setCurrentTime((t) =>
        Math.floor(t * FPS) === Math.floor(playbackTime.current * FPS) ? t : playbackTime.current,
      );
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, speed, loop, totalDuration, seek, renderReady]);
  useEffect(() => {
    const el = timelineScrollRef.current;
    if (!playing || !el) return;
    const x = 100 + currentTime * pxPerSec;
    if (x < el.scrollLeft + 100 || x > el.scrollLeft + el.clientWidth - 40)
      el.scrollLeft = Math.max(0, x - 140);
  }, [playing, currentTime, pxPerSec]);

  const editSelection = [
    ...motionBlocks,
    ...overlayBlocks,
    ...audioBlocks,
    ...videoMediaBlocks,
  ].find((b) => b.id === selectedId);
  const cutTime = Math.round(currentTime * FPS) / FPS;
  const canSplit =
    !!editSelection &&
    !('compId' in editSelection) &&
    cutTime > editSelection.startTime + 1e-6 &&
    cutTime < editSelection.startTime + editSelection.duration - 1e-6;
  const editSelected = (split: boolean) => {
    if (!editSelection || (split && !canSplit)) return;
    setEditError('');
    try {
      const next = studioCommand(currentProject, LIBRARY, {
        action: split ? 'split' : 'duplicate',
        blockId: selectedId,
        startTime: cutTime,
      });
      const original = new Set(
        [...motionBlocks, ...overlayBlocks, ...audioBlocks, ...videoMediaBlocks].map((b) => b.id),
      );
      const added = [
        ...next.motionBlocks,
        ...next.overlayBlocks,
        ...next.audioBlocks,
        ...next.videoMediaBlocks,
      ].find((b) => !original.has(b.id));
      applyStudioProject(next);
      saveHist(next.motionBlocks);
      if (added) {
        setSelectedId(added.id);
        setCurrentTime(added.startTime);
        playbackTime.current = added.startTime;
      }
    } catch (e) {
      setEditError(e instanceof Error ? e.message : 'Modification impossible.');
    }
  };

  // Keyboard
  useEffect(() => {
    if (!active || batch?.active) return;
    const onKey = (e: KeyboardEvent) => {
      const inEl =
        e.target instanceof HTMLElement &&
        (e.target.isContentEditable ||
          !!e.target.closest(
            'input, textarea, select, button:not(.timeline-fade), summary, [role=separator], dialog[open]',
          ));
      if (e.defaultPrevented || inEl) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        if (!e.repeat) editSelected(false);
        return;
      }
      if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (!e.repeat) editSelected(true);
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) togglePlay();
      }
      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault();
          seek(currentTime + (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 1 : 1 / FPS));
        }
        if (e.key === 'Home' || e.key === 'End') {
          e.preventDefault();
          seek(e.key === 'Home' ? 0 : totalDuration);
        }
        if (e.key.toLowerCase() === 'l' && !e.repeat) setLoop((v) => !v);
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && !inEl) {
        if (selectedFade) {
          e.preventDefault();
          const block = [
            ...motionBlocks,
            ...overlayBlocks,
            ...audioBlocks,
            ...videoMediaBlocks,
          ].find((item) => item.id === selectedFade.id);
          if (block)
            updateFadeEffects(
              block,
              selectedFade.side === 'start'
                ? { fadeIn: 0, blackFadeIn: 0 }
                : { fadeOut: 0, blackFadeOut: 0 },
            );
          setSelectedFade(null);
        } else if (selectedJoin) {
          e.preventDefault();
          clearJoin(selectedJoin.beforeId, selectedJoin.afterId);
        } else if (selectedId) {
          handleDelete(selectedId);
        }
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !inEl) {
        e.preventDefault();
        if (histIdx.current > 0) {
          histIdx.current--;
          setMotionBlocks(histRef.current[histIdx.current].map((b) => ({ ...b })));
          setSelectedId(null);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    active,
    batch?.active,
    togglePlay,
    selectedId,
    selectedJoin,
    selectedFade,
    saveHist,
    seek,
    currentTime,
    totalDuration,
    editSelected,
  ]);

  // Preview wheel zoom
  const handlePreviewWheel = useCallback(
    (e: React.WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 0.9;
      setPreviewScale((s) => {
        const ns = Math.min(8, Math.max(0.1, s * factor));
        if (!previewRef.current) return ns;
        const rect = previewRef.current.getBoundingClientRect();
        const mx = e.clientX - rect.left - rect.width / 2;
        const my = e.clientY - rect.top - rect.height / 2;
        const cx = (mx - previewOffset.x) / s;
        const cy = (my - previewOffset.y) / s;
        setPreviewOffset({ x: mx - cx * ns, y: my - cy * ns });
        return ns;
      });
    },
    [previewOffset],
  );

  // Preview middle-click pan
  const handlePreviewMouseDown = useCallback(
    (e: React.MouseEvent) => {
      if (e.button !== 1) return;
      e.preventDefault();
      const startX = e.clientX - previewOffset.x;
      const startY = e.clientY - previewOffset.y;
      const onMove = (ev: MouseEvent) =>
        setPreviewOffset({ x: ev.clientX - startX, y: ev.clientY - startY });
      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        document.body.style.cursor = '';
      };
      document.body.style.cursor = 'grabbing';
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    },
    [previewOffset],
  );

  const zoomTimeline = (value: number, anchor?: number) => {
    const zoom = Math.max(0.01, Math.min(8, value)),
      el = timelineScrollRef.current;
    const x = anchor ?? (el?.clientWidth ?? 0) / 2;
    const time = el ? Math.max(0, (el.scrollLeft + x - 100) / pxPerSec) : 0;
    setTimelineZoom(zoom);
    requestAnimationFrame(() => {
      if (el) el.scrollLeft = Math.max(0, time * BASE_PX * zoom + 100 - x);
    });
  };
  const handleTimelineWheel = (e: WheelEvent) => {
    const el = timelineScrollRef.current;
    if (!el) return;
    e.preventDefault();
    if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
      el.scrollLeft += e.deltaX || e.deltaY;
      return;
    }
    if (!e.deltaY) return;
    const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientHeight : 1);
    zoomTimeline(
      timelineZoom * Math.exp(-Math.max(-150, Math.min(150, delta)) * 0.002),
      e.clientX - el.getBoundingClientRect().left,
    );
  };

  const laneEnd = (lane: number) =>
    Math.max(
      0,
      ...[...motionBlocks, ...overlayBlocks, ...videoMediaBlocks, ...audioBlocks]
        .filter((b) => laneOf(b) === lane)
        .map((b) => b.startTime + b.duration),
    );
  const handleAddComp = (comp: Composition, time = laneEnd(activeLane), lane = activeLane) => {
    setPreviewSource(null);
    const block: MotionBlock = {
      id: uid(),
      compId: comp.id,
      startTime: Math.max(0, time),
      duration: comp.duration,
      lane,
    };
    const next = [...motionBlocks, block];
    setMotionBlocks(next);
    saveHist(next);
    setSelectedId(block.id);
    setCurrentTime(block.startTime);
    playbackTime.current = block.startTime;
    setPlaying(false);
  };
  const moveLane = (id: string, lane: number) => {
    if (!Number.isInteger(lane) || lane < 0 || lane >= trackNames.length) return;
    try {
      const block = [...motionBlocks, ...overlayBlocks, ...audioBlocks, ...videoMediaBlocks].find(
        (b) => b.id === id,
      );
      if (!block) return;
      applyStudioProject(
        studioCommand(currentProject, LIBRARY, {
          action: 'move',
          blockId: id,
          startTime: block.startTime,
          lane,
        }),
      );
      setSelectedId(id);
      setActiveLane(lane);
    } catch (e) {
      setEditError(e instanceof Error ? e.message : 'Could not move linked clips.');
    }
  };

  const viewportDrop = {
    'data-drop-viewport': true,
    onDragOver: (e: React.DragEvent<HTMLDivElement>) => {
      if (e.dataTransfer.types.includes('comptrack-video')) {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        e.currentTarget.dataset.dropHover = 'true';
      }
    },
    onDragLeave: (e: React.DragEvent<HTMLDivElement>) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null))
        delete e.currentTarget.dataset.dropHover;
    },
    onDrop: (e: React.DragEvent<HTMLDivElement>) => {
      delete e.currentTarget.dataset.dropHover;
      const comp = LIBRARY.find((c) => c.id === e.dataTransfer.getData('compId'));
      if (comp?.target === 'video') {
        e.preventDefault();
        setPlaying(false);
        handleAddComp(comp);
      }
    },
  };
  const handleFieldChange = (blockId: string, fieldId: string, value: string) => {
    const block = motionBlocks.find((b) => b.id === blockId);
    if (!block) return;
    setCompFields((prev) => ({
      ...prev,
      [block.id]: (prev[block.id] ?? LIBRARY.find((c) => c.id === block.compId)?.fields ?? []).map(
        (f) => (f.id === fieldId ? { ...f, value } : f),
      ),
    }));
  };

  const handleDelete = (id = selectedId) => {
    if (!id) return;
    try {
      const next = studioCommand(currentProject, LIBRARY, {
        action: 'remove',
        blockId: id,
      });
      applyStudioProject(next);
      saveHist(next.motionBlocks);
    } catch (e) {
      setEditError(e instanceof Error ? e.message : 'Could not remove clip.');
    }
  };

  const audioAction = (id: string, action: 'unlink' | 'remove_audio' | 'extract_audio') => {
    try {
      applyStudioProject(studioCommand(currentProject, LIBRARY, { action, blockId: id }));
      setSelectedId(id);
      setEditError('');
    } catch (e) {
      setEditError(e instanceof Error ? e.message : 'Could not change audio.');
    }
  };

  const handleDoubleClick = (id: string, _track: Interaction['track']) => {
    handleDelete(id);
  };

  const [mediaError, setMediaError] = useState('');
  const addMedia = (source: Source, time?: number, lane = activeLane) => {
    setPreviewSource(null);
    setSources((current) =>
      current.some((s) => s.id === source.id) ? current : [...current, source],
    );
    const start = time ?? laneEnd(lane);
    const clips = mediaClips(source, start, lane),
      block = clips[0];
    setAudioBlocks((p) => [...p, ...clips.filter((b) => b.track === 'audio')]);
    setVideoMediaBlocks((p) => [...p, ...clips.filter((b) => b.track !== 'audio')]);
    setCurrentTime(start);
    playbackTime.current = start;
    setPlaying(false);
    setSelectedId(block.id);
  };
  const importFiles = async (files: File[], time?: number, lane = activeLane) => {
    try {
      const imported = await importMedia(files);
      setSources((p) => [...p, ...imported]);
      if (time !== undefined) for (const source of imported) addMedia(source, time, lane);
      setMediaError('');
    } catch (e) {
      setMediaError(e instanceof Error ? e.message : 'Could not import.');
    }
  };
  const dropAsset = (e: React.DragEvent, time: number, lane: number) => {
    e.preventDefault();
    e.stopPropagation();
    setActiveLane(lane);
    const comp = LIBRARY.find((c) => c.id === e.dataTransfer.getData('compId'));
    if (comp) {
      handleAddComp(comp, toGrid(time, snapEnabled), lane);
      return;
    }
    const source = availableSources.find((s) => s.id === e.dataTransfer.getData('sourceId'));
    if (source) {
      addMedia(source, toGrid(time, snapEnabled), lane);
      return;
    }
    if (e.dataTransfer.files.length)
      void importFiles(Array.from(e.dataTransfer.files), toGrid(time, snapEnabled), lane);
  };
  const handleAppDrop = (e: React.DragEvent) => {
    if (e.dataTransfer.files.length) {
      e.preventDefault();
      void importFiles(Array.from(e.dataTransfer.files));
    }
  };

  const selectedBlock = motionBlocks.find((b) => b.id === selectedId) ?? null;
  const selectedComp = selectedBlock
    ? {
        ...LIBRARY.find((c) => c.id === selectedBlock.compId)!,
        format: outputFormat,
        fields:
          compFields[selectedBlock.id] ??
          LIBRARY.find((c) => c.id === selectedBlock.compId)?.fields ??
          [],
      }
    : null;

  const selectedMediaBlock = [...overlayBlocks, ...audioBlocks, ...videoMediaBlocks].find(
    (block) => block.id === selectedId,
  );
  const updateMediaEffects = (id: string, patch: Partial<MediaBlock>) => {
    const update = (items: MediaBlock[]) =>
      items.map((item) => (item.id === id ? { ...item, ...patch } : item));
    setOverlayBlocks(update);
    setAudioBlocks(update);
    setVideoMediaBlocks(update);
  };
  const updateMotionEffects = (id: string, patch: Partial<MotionBlock>) => {
    setMotionBlocks((items) =>
      items.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    );
  };
  const updateFadeEffects = (block: MotionBlock | MediaBlock, patch: Partial<MotionBlock>) => {
    if ('compId' in block) updateMotionEffects(block.id, patch);
    else updateMediaEffects(block.id, patch);
  };
  const clearJoin = (beforeId: string, afterId: string) => {
    const blocks = [...motionBlocks, ...overlayBlocks, ...audioBlocks, ...videoMediaBlocks];
    const before = blocks.find((block) => block.id === beforeId);
    const after = blocks.find((block) => block.id === afterId);
    if (before) updateFadeEffects(before, { fadeOut: 0, blackFadeOut: 0 });
    if (after) updateFadeEffects(after, { fadeIn: 0, blackFadeIn: 0 });
    setSelectedJoin(null);
  };
  const resizeJoin = (
    before: MotionBlock | MediaBlock,
    after: MotionBlock | MediaBlock,
    duration: number,
  ) => {
    const value = Math.min(
      before.duration,
      after.duration,
      Math.max(1 / FPS, Math.round(duration * FPS) / FPS),
    );
    if (before.fadeOut) updateFadeEffects(before, { fadeOut: value });
    if (before.blackFadeOut) updateFadeEffects(before, { blackFadeOut: value });
    if (after.fadeIn) updateFadeEffects(after, { fadeIn: value });
    if (after.blackFadeIn) updateFadeEffects(after, { blackFadeIn: value });
  };
  const resizeClipFade = (
    block: MotionBlock | MediaBlock,
    side: 'start' | 'end',
    duration: number,
  ) => {
    const value = Math.min(block.duration, Math.max(1 / FPS, Math.round(duration * FPS) / FPS));
    if (side === 'start') {
      updateFadeEffects(block, {
        ...(block.fadeIn ? { fadeIn: value } : {}),
        ...(block.blackFadeIn ? { blackFadeIn: value } : {}),
      });
    } else {
      updateFadeEffects(block, {
        ...(block.fadeOut ? { fadeOut: value } : {}),
        ...(block.blackFadeOut ? { blackFadeOut: value } : {}),
      });
    }
  };
  const applyClipEffect = (effectId: string, block: MediaBlock, side: 'start' | 'end') => {
    const patch = clipEffectPatch(effectId, block, side);
    if (!patch) {
      setEditError('This effect is not available for the selected clip.');
      return;
    }
    updateMediaEffects(block.id, patch);
    setSelectedJoin(null);
    const fade =
      'fadeIn' in patch || 'fadeOut' in patch || 'blackFadeIn' in patch || 'blackFadeOut' in patch;
    setSelectedFade(fade ? { id: block.id, side } : null);
    setSelectedId(fade ? null : block.id);
    setEditError('');
  };
  const dropOnMedia = (
    event: React.DragEvent,
    block: MotionBlock | MediaBlock,
    side: 'start' | 'end',
  ) => {
    const effectId = event.dataTransfer.getData('application/x-cavalry-clip-effect');
    if (!effectId) return;
    if ('compId' in block) {
      const duration = Math.min(1, block.duration);
      const patch =
        effectId === 'crossfade'
          ? side === 'start'
            ? { fadeIn: duration, blackFadeIn: 0 }
            : { fadeOut: duration, blackFadeOut: 0 }
          : effectId === 'fade-to-black'
            ? side === 'start'
              ? { blackFadeIn: duration, fadeIn: 0 }
              : { blackFadeOut: duration, fadeOut: 0 }
            : effectId === 'fade-from-black'
              ? { blackFadeIn: duration, fadeIn: 0 }
              : null;
      if (!patch) return;
      updateMotionEffects(block.id, patch);
      setSelectedFade({ id: block.id, side });
      setSelectedJoin(null);
      setSelectedId(null);
    } else applyClipEffect(effectId, block, side);
  };
  const dropBetweenMedia = (
    event: React.DragEvent,
    before: MotionBlock | MediaBlock,
    after: MotionBlock | MediaBlock,
  ) => {
    const effectId = event.dataTransfer.getData('application/x-cavalry-clip-effect');
    if (
      ![
        'fade-to-black',
        'fade-from-black',
        'crossfade',
        'audio-fade-in',
        'audio-fade-out',
      ].includes(effectId)
    )
      return;
    const beforePatch = ['fade-from-black', 'audio-fade-in'].includes(effectId)
      ? null
      : 'compId' in before
        ? effectId === 'crossfade'
          ? { fadeOut: Math.min(1, before.duration) }
          : effectId === 'fade-to-black'
            ? { blackFadeOut: Math.min(1, before.duration) }
            : null
        : clipEffectPatch(effectId, before, 'end');
    const afterPatch =
      effectId === 'audio-fade-out'
        ? null
        : 'compId' in after
          ? effectId === 'crossfade'
            ? { fadeIn: Math.min(1, after.duration) }
            : ['fade-to-black', 'fade-from-black'].includes(effectId)
              ? { blackFadeIn: Math.min(1, after.duration) }
              : null
          : clipEffectPatch(effectId, after, 'start');
    if (!beforePatch && !afterPatch) return;
    updateFadeEffects(before, { fadeOut: 0, blackFadeOut: 0, ...beforePatch });
    updateFadeEffects(after, { fadeIn: 0, blackFadeIn: 0, ...afterPatch });
    setSelectedJoin({ beforeId: before.id, afterId: after.id });
    setSelectedFade(null);
    setSelectedId(null);
    setEditError('');
  };
  const hasProperties = !!((selectedComp && selectedBlock) || selectedMediaBlock);

  // Active blocks at currentTime (for playback preview)
  const activeMotion =
    motionBlocks.find(
      (b) => currentTime >= b.startTime && currentTime < b.startTime + b.duration,
    ) ?? null;
  const activeOverlay = overlayBlocks.filter(
    (b) => currentTime >= b.startTime && currentTime < b.startTime + b.duration,
  );
  const activeAudio = audioBlocks.filter(
    (b) => currentTime >= b.startTime && currentTime < b.startTime + b.duration,
  );
  const activeVideoMedia =
    videoMediaBlocks.find(
      (b) => currentTime >= b.startTime && currentTime < b.startTime + b.duration,
    ) ?? null;

  // Deselecting a block must not clear the composition at the playhead.
  const endBlock =
    currentTime >= totalDuration
      ? (motionBlocks.find(
          (b) =>
            currentTime - 1 / FPS >= b.startTime &&
            currentTime - 1 / FPS < b.startTime + b.duration,
        ) ?? null)
      : null;
  const previewMotionBlock = activeMotion ?? endBlock;
  const previewComp = previewMotionBlock
    ? {
        ...LIBRARY.find((c) => c.id === previewMotionBlock.compId)!,
        format: outputFormat,
        fields:
          compFields[previewMotionBlock.id] ??
          LIBRARY.find((c) => c.id === previewMotionBlock.compId)?.fields ??
          [],
      }
    : null;

  const mediaSource = (b: MediaBlock) => b.source ?? sources.find((s) => s.name === b.name);
  const viewTime =
    !playing && currentTime >= totalDuration ? Math.max(0, currentTime - 1 / FPS) : currentTime;
  const crossfadeIn = new Map<string, number>();
  const crossfadeOut = new Set<string>();
  for (const lane of trackNames.keys()) {
    const clips = [...motionBlocks, ...overlayBlocks, ...videoMediaBlocks]
      .filter((b) => laneOf(b) === lane)
      .sort((a, b) => a.startTime - b.startTime);
    for (let i = 1; i < clips.length; i++) {
      const overlap = crossfadeDuration(clips[i - 1], clips[i]);
      if (overlap) {
        crossfadeIn.set(clips[i].id, overlap);
        crossfadeOut.add(clips[i - 1].id);
      }
    }
  }
  const candidates: (MotionBlock | MediaBlock)[] = [
    ...motionBlocks,
    ...overlayBlocks,
    ...videoMediaBlocks,
  ].filter((b) => viewTime >= b.startTime && viewTime < b.startTime + b.duration);

  // One visible clip per lane; the uppermost track is drawn last.
  const visible = trackNames.flatMap((_, lane) => {
    const laneVisuals = [...motionBlocks, ...overlayBlocks, ...videoMediaBlocks]
      .filter((b) => laneOf(b) === lane)
      .sort((a, b) => a.startTime - b.startTime);
    const block = candidates
      .filter((b) => laneOf(b) === lane)
      .sort((a, b) => b.startTime - a.startTime)[0];
    const loadingPrevious =
      block &&
      !readyScenes[block.id + ('compId' in block ? ':' + (outputFormat ?? 'native') : ':media')]
        ? laneVisuals.find(
            (b) =>
              laneOf(b) === lane && Math.abs(b.startTime + b.duration - block.startTime) < 0.04,
          )
        : null;
    if (loadingPrevious) return [loadingPrevious];
    const incoming = laneVisuals.find((b) => {
      const overlap = crossfadeIn.get(b.id) ?? 0;
      return (
        overlap && laneOf(b) === lane && viewTime >= b.startTime - overlap && viewTime < b.startTime
      );
    });
    if (block) return incoming ? [block, incoming] : [block];
    const next = laneVisuals.find((b) => b.startTime > viewTime);
    const previous =
      next &&
      laneVisuals.find(
        (b) =>
          b.startTime + b.duration <= viewTime &&
          next.startTime - b.startTime - b.duration > 0 &&
          next.startTime - b.startTime - b.duration <= 0.04 &&
          viewTime < next.startTime,
      );
    return previous ? (incoming ? [previous, incoming] : [previous]) : [];
  });
  const upcoming = trackNames.flatMap((_, lane) => {
    const block = [...motionBlocks, ...overlayBlocks, ...videoMediaBlocks]
      .filter(
        (b) =>
          laneOf(b) === lane &&
          ((b.startTime > currentTime && b.startTime - currentTime <= 3) ||
            (loop && totalDuration - currentTime <= 3 && b.startTime === 0)),
      )
      .sort((a, b) => a.startTime - b.startTime)[0];
    return block ? [block] : [];
  });
  const prepared = [
    ...visible,
    ...[...candidates, ...upcoming].filter((b) => !visible.some((v) => v.id === b.id)),
  ].filter((b, i, items) => items.findIndex((item) => item.id === b.id) === i);
  const libraryPreview = previewSource ? (
    <div
      className="composition-stack library-canvas-preview"
      style={{
        aspectRatio: ASPECT[resolution].ratio,
        width:
          'min(100%, calc((100cqh - 32px) * ' +
          (resolution === 'portrait' ? 9 / 16 : resolution === 'square' ? 1 : 16 / 9) +
          '))',
      }}
    >
      {previewSource.type === 'music' && (
        <div className="library-canvas-audio">
          <I.Music />
          <span>{previewSource.name}</span>
        </div>
      )}
      <MediaPreview
        key={previewSource.id}
        source={previewSource}
        time={0}
        playing
        speed={1}
        onToggle={() => setPreviewSource(null)}
      />
    </div>
  ) : null;
  const mediaView = prepared.length ? (
    <div
      {...viewportDrop}
      className="composition-stack"
      style={{
        aspectRatio: ASPECT[resolution].ratio,
        width:
          'min(100%, calc((100cqh - 32px) * ' +
          (resolution === 'portrait' ? 9 / 16 : resolution === 'square' ? 1 : 16 / 9) +
          '))',
      }}
    >
      {prepared.map((b) => (
        <div
          className="preview-layer"
          key={b.id}
          style={{
            visibility: visible.some((v) => v.id === b.id) ? 'visible' : 'hidden',
            zIndex: laneOf(b) * 2 + 1 + (!('compId' in b) && viewTime < b.startTime ? 1 : 0),
            opacity:
              viewTime >= b.startTime + b.duration
                ? 1
                : viewTime < b.startTime
                  ? Math.max(
                      0,
                      Math.min(
                        1,
                        (viewTime - b.startTime + (crossfadeIn.get(b.id) ?? 0)) /
                          (crossfadeIn.get(b.id) ?? 1),
                      ),
                    )
                  : fadeLevel(
                      {
                        ...b,
                        fadeIn: crossfadeIn.has(b.id) ? 0 : b.fadeIn,
                        fadeOut: crossfadeOut.has(b.id) ? 0 : b.fadeOut,
                      },
                      viewTime - b.startTime,
                    ),
            filter: `brightness(${('brightness' in b ? (b.brightness ?? 1) : 1) * (viewTime >= b.startTime + b.duration ? 1 : fadeLevel({ fadeIn: b.blackFadeIn, fadeOut: b.blackFadeOut, duration: b.duration }, viewTime - b.startTime))})${'contrast' in b ? ` contrast(${b.contrast ?? 1}) saturate(${b.saturation ?? 1})` : ''}`,
            pointerEvents: visible.at(-1)?.id === b.id ? 'auto' : 'none',
          }}
          aria-hidden={!visible.some((v) => v.id === b.id)}
        >
          {'compId' in b ? (
            (() => {
              const template = LIBRARY.find((c) => c.id === b.compId);
              return template ? (
                <LivePreview
                  onReady={(ready) => sceneReady(b.id + ':' + (outputFormat ?? 'native'), ready)}
                  comp={{
                    ...template,
                    format: outputFormat,
                    fields: compFields[b.id] ?? template.fields,
                  }}
                  time={Math.max(0, Math.min(b.duration, viewTime - b.startTime))}
                  controls={false}
                  onTogglePlay={togglePlay}
                  onPause={() => {
                    if (playing) togglePlay();
                  }}
                  onFieldChange={(id, value) => {
                    setSelectedId(b.id);
                    handleFieldChange(b.id, id, value);
                  }}
                />
              ) : null;
            })()
          ) : (
            <MediaPreview
              onReady={(ready) => sceneReady(b.id + ':media', ready)}
              source={mediaSource(b)}
              time={
                (b.sourceOffset ?? 0) +
                (viewTime >= b.startTime + b.duration
                  ? Math.max(0, b.duration - 0.001)
                  : Math.max(0, viewTime - b.startTime))
              }
              playing={
                playing &&
                renderReady &&
                viewTime >= b.startTime &&
                viewTime < b.startTime + b.duration &&
                visible.some((v) => v.id === b.id)
              }
              muted={b.muted}
              volume={(b.volume ?? 1) * fadeLevel(b, viewTime - b.startTime)}
              speed={speed}
              onToggle={togglePlay}
            />
          )}
        </div>
      ))}
    </div>
  ) : null;
  const audioView = audioBlocks
    .filter((b) => b.source || sources.some((s) => s.name === b.name))
    .map((b) => (
      <MediaPreview
        key={b.id}
        source={mediaSource(b)}
        time={(b.sourceOffset ?? 0) + Math.max(0, currentTime - b.startTime)}
        playing={
          playing &&
          renderReady &&
          currentTime >= b.startTime &&
          currentTime < b.startTime + b.duration
        }
        speed={speed}
        volume={(b.volume ?? 1) * fadeLevel(b, currentTime - b.startTime)}
        audioOnly
      />
    ));
  const ar = ASPECT[resolution];
  const handleImported = (c: Composition) => {
    const block = {
      id: uid(),
      compId: c.id,
      startTime: 0,
      duration: c.duration,
    };
    setMotionBlocks([block]);
    setOverlayBlocks([]);
    setAudioBlocks([]);
    setVideoMediaBlocks([]);
    setCompFields({});
    setSelectedId(block.id);
    histRef.current = [[block]];
    histIdx.current = 0;
    setPlaying(false);
    setCurrentTime(0);
  };
  const openExport = async () => {
    try {
      await workspace.save();
      if (!account.email) {
        account.login();
        return;
      }
      setPlaying(false);
      workspace.openExport(selectedComp);
    } catch {}
  };
  const dialogs = (
    <Fragment key="workspace-dialogs">
      {active && importOpen && (
        <ImportDialog onClose={() => setImportOpen(false)} onImported={handleImported} />
      )}
    </Fragment>
  );
  if (mobile && batch?.active)
    return (
      <>
        <WorkspaceTopbar
          navigation={workspaceBar}
          tabs={
            <WorkspaceNavigation>
              <button aria-label="Home" onClick={() => workspace.navigate('home')}>
                <I.Home />
              </button>
              <button onClick={() => workspace.navigate('files')}>Files</button>
              <button onClick={batch.onStudio}>Studio</button>
              <button
                aria-current={batch.mode === 'batch' ? 'page' : undefined}
                onClick={workspace.openBatch}
              >
                Export
              </button>
            </WorkspaceNavigation>
          }
        >
          {batch.action}
        </WorkspaceTopbar>
        {batch.content}
        {batch.properties}
        {dialogs}
      </>
    );
  if (mobile)
    return (
      <>
        {audioView}
        {active && (mediaError || projectMedia.error || editError || assistant.error) && (
          <Toast message={mediaError || projectMedia.error || editError || assistant.error} />
        )}
        <MobileEditor
          sources={availableSources}
          onImportMedia={(files) => importFiles(files, currentTime, activeLane)}
          onAddSource={(source) => addMedia(source)}
          onAudioAction={audioAction}
          onMediaEffects={updateMediaEffects}
          activeLane={activeLane}
          onSelectLane={setActiveLane}
          onMoveLane={moveLane}
          mediaView={mediaView}
          trackNames={trackNames}
          onRenameTrack={renameTrack}
          previewBlockId={previewMotionBlock?.id}
          speed={speed}
          onSpeed={setSpeed}
          totalDuration={totalDuration}
          overlayBlocks={overlayBlocks}
          audioBlocks={audioBlocks}
          videoMediaBlocks={videoMediaBlocks}
          loop={loop}
          onToggleLoop={() => setLoop((v) => !v)}
          time={currentTime}
          playing={playing}
          preview={previewComp}
          previewTime={Math.max(0, currentTime - (previewMotionBlock?.startTime ?? 0))}
          onSeek={seek}
          onTogglePlay={togglePlay}
          onRewind={rewind}
          format={resolution}
          onFormat={(r) => {
            setResolution(r);
            setOutputFormat(r);
          }}
          name={sessionName}
          onName={setSessionName}
          blocks={motionBlocks}
          selectedId={selectedId}
          onSelect={setSelectedId}
          onDeleteBlock={(id) => handleDelete(id)}
          comp={selectedComp}
          onChange={handleFieldChange}
          onDelete={() => handleDelete()}
          onAdd={handleAddComp}
          onImport={() => setImportOpen(true)}
          onExport={openExport}
        />
        {dialogs}
      </>
    );

  return (
    <>
      {audioView}
      {active && (mediaError || projectMedia.error || editError || assistant.error) && (
        <Toast message={mediaError || projectMedia.error || editError || assistant.error} />
      )}
      <div
        className="studio-shell"
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('Files')) e.preventDefault();
        }}
        onDrop={handleAppDrop}
      >
        {active && (
          <WorkspaceTopbar
            navigation={workspaceBar}
            onImport={() => setImportOpen(true)}
            tabs={
              <WorkspaceNavigation>
                <button aria-label="Home" title="Home" onClick={() => workspace.navigate('home')}>
                  <I.Home />
                </button>
                <button onClick={() => workspace.navigate('files')}>Files</button>
                <button
                  aria-current={!batch?.active ? 'page' : undefined}
                  onClick={batch?.onStudio}
                >
                  Studio
                </button>
                <button
                  aria-current={batch?.active && batch.mode === 'batch' ? 'page' : undefined}
                  onClick={workspace.openBatch}
                >
                  Export
                </button>
              </WorkspaceNavigation>
            }
          >
            <button onClick={() => importInputRef.current?.click()}>
              <I.Upload /> Import
            </button>
            {batch?.active && batch.mode === 'batch' ? (
              batch.action
            ) : (
              <button className="export-primary" onClick={openExport}>
                Render
              </button>
            )}
          </WorkspaceTopbar>
        )}
        {playing && !renderReady && (
          <div className="preview-loading" role="status">
            Preparing compositions…
          </div>
        )}
        {/* Main */}
        <div className="studio-workspace">
          <DockPanel side="left">
            <LibrarySidebar
              importInputRef={importInputRef}
              onAdd={
                batch?.active && batch.mode === 'batch'
                  ? (comp) => batch.addSource(comp.id)
                  : handleAddComp
              }
              onChooseComposition={
                batch?.active && batch.mode === 'batch'
                  ? (id) => batch.addSource('project:' + id)
                  : undefined
              }
              disabled={batch?.active ? batch.locked : false}
              sources={availableSources}
              canDeleteSource={(id) => sources.some((s) => s.id === id)}
              onImportSources={(ss) => setSources((p) => [...p, ...ss])}
              onDeleteSource={(id) => {
                const usedElsewhere = workspace.compositions.some(
                  (c) =>
                    c.id !== workspace.activeComposition &&
                    [...c.overlayBlocks, ...c.audioBlocks, ...c.videoMediaBlocks].some(
                      (b) => b.source?.id === id,
                    ),
                );
                if (usedElsewhere) {
                  setEditError(
                    'This media is used in another composition. Remove its clips there first.',
                  );
                  return;
                }
                setSources((p) => p.filter((s) => s.id !== id));
              }}
              onAddSource={(s) => addMedia(s)}
              onPreviewSource={(s) => {
                setPlaying(false);
                setPreviewSource((current) => (current?.id === s.id ? null : s));
              }}
              previewSourceId={previewSource?.id}
              onApplyClipEffect={(id) =>
                selectedMediaBlock
                  ? applyClipEffect(id, selectedMediaBlock, 'end')
                  : setEditError('Select a video or audio clip, or drag the effect onto one.')
              }
            />
          </DockPanel>

          <div className="studio-center-panel" data-batch={batch?.active || undefined}>
            <AnimatedSelection className="desktop-format-bar" label="Project format">
              {(['landscape', 'portrait', 'square'] as Resolution[]).map((r) => (
                <button
                  key={r}
                  aria-pressed={resolution === r}
                  aria-label={
                    r === 'landscape'
                      ? 'Landscape 16:9'
                      : r === 'portrait'
                        ? 'Portrait 9:16'
                        : 'Square 1:1'
                  }
                  title={r === 'landscape' ? 'Landscape' : r === 'portrait' ? 'Portrait' : 'Square'}
                  onClick={() => {
                    setResolution(r);
                    setOutputFormat(r);
                  }}
                >
                  <span className="format-ratio">
                    {r === 'landscape' ? '16:9' : r === 'portrait' ? '9:16' : '1:1'}
                  </span>
                </button>
              ))}
            </AnimatedSelection>
            {libraryPreview || mediaView || !previewComp || previewComp.imported ? (
              <div
                className="desktop-live viewport-drop-host"
                ref={previewRef}
                onWheel={handlePreviewWheel}
                onMouseDown={handlePreviewMouseDown}
                onAuxClick={(e) => e.preventDefault()}
              >
                <div
                  className="viewport-scene"
                  style={{
                    transform: `translate(${previewOffset.x}px, ${previewOffset.y}px) scale(${previewScale})`,
                  }}
                >
                  {libraryPreview ||
                    mediaView ||
                    (previewComp ? (
                      <LivePreview
                        dropTarget={viewportDrop}
                        key={previewComp.id}
                        comp={previewComp}
                        onTogglePlay={togglePlay}
                        onPause={() => {
                          if (playing) togglePlay();
                        }}
                        onFieldChange={
                          previewMotionBlock
                            ? (id, value) => {
                                setSelectedId(previewMotionBlock.id);
                                handleFieldChange(previewMotionBlock.id, id, value);
                              }
                            : undefined
                        }
                        controls={false}
                        time={Math.max(0, currentTime - (previewMotionBlock?.startTime ?? 0))}
                      />
                    ) : (
                      <div
                        {...viewportDrop}
                        className="viewport-empty"
                        style={{
                          aspectRatio: ar.ratio,
                          width: `min(100%, calc((100cqh - 32px) * ${
                            resolution === 'portrait'
                              ? 9 / 16
                              : resolution === 'square'
                                ? 1
                                : 16 / 9
                          }))`,
                        }}
                      >
                        <p>Add media or a composition to the timeline</p>
                      </div>
                    ))}
                </div>
              </div>
            ) : (
              <>
                {/* Preview */}
                <div
                  className="viewport-drop-host"
                  ref={previewRef}
                  style={{
                    flex: 1,
                    background: 'var(--color-background)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    overflow: 'hidden',
                    position: 'relative',
                    cursor: 'default',
                  }}
                  onWheel={handlePreviewWheel}
                  onMouseDown={handlePreviewMouseDown}
                >
                  <div
                    {...viewportDrop}
                    style={{
                      width: ar.maxW,
                      aspectRatio: ar.ratio,
                      background: 'var(--color-background)',
                      border: '1px solid var(--color-border)',
                      position: 'relative',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      overflow: 'hidden',
                      transform: `translate(${previewOffset.x}px, ${previewOffset.y}px) scale(${previewScale})`,
                      transformOrigin: 'center',
                      transition: 'width 0.2s',
                    }}
                  >
                    {/* Video / motion layer */}
                    {previewComp ? (
                      <div
                        style={{
                          position: 'absolute',
                          inset: 0,
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          justifyContent: 'center',
                          padding: 24,
                          textAlign: 'center',
                        }}
                      >
                        <div
                          style={{
                            display: 'inline-block',
                            padding: '3px 10px',
                            borderRadius: 3,
                            background: previewComp.color + '22',
                            border: `1px solid ${previewComp.color}44`,
                            color: previewComp.color,
                            fontFamily: 'var(--font-mono)',
                            fontSize: 10,
                            marginBottom: 14,
                          }}
                        >
                          {previewComp.category} · {previewComp.name}
                        </div>
                        {previewComp.fields
                          .filter((f) => f.type === 'text')
                          .map((f) => {
                            const isTitle = f.label.toLowerCase().includes('title');
                            const fs = isTitle ? 24 : 14;
                            const fw = isTitle ? 600 : 400;
                            return previewMotionBlock && !playing ? (
                              <div
                                key={f.id}
                                contentEditable
                                suppressContentEditableWarning
                                onBlur={(e) =>
                                  handleFieldChange(
                                    previewMotionBlock.id,
                                    f.id,
                                    e.currentTarget.textContent ?? '',
                                  )
                                }
                                onMouseDown={(e) => e.stopPropagation()}
                                style={{
                                  color: '#fff',
                                  fontSize: fs,
                                  fontWeight: fw,
                                  lineHeight: 1.4,
                                  opacity: 0.9,
                                  marginBottom: 4,
                                  outline: 'none',
                                  cursor: 'text',
                                  minWidth: 60,
                                  borderBottom: '1px dashed #ffffff44',
                                  padding: '0 2px',
                                }}
                              >
                                {f.value}
                              </div>
                            ) : (
                              <div
                                key={f.id}
                                style={{
                                  color: '#e2e4ea',
                                  fontSize: fs,
                                  fontWeight: fw,
                                  lineHeight: 1.4,
                                  opacity: 0.9,
                                  marginBottom: 4,
                                }}
                              >
                                {f.value || <span style={{ opacity: 0.3 }}>{f.label}</span>}
                              </div>
                            );
                          })}
                      </div>
                    ) : activeVideoMedia ? (
                      <div
                        style={{
                          position: 'absolute',
                          inset: 0,
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 8,
                        }}
                      >
                        <I.Img />
                        <span
                          style={{
                            fontSize: 13,
                            color: 'var(--color-text-dim)',
                          }}
                        >
                          {activeVideoMedia.name}
                        </span>
                      </div>
                    ) : (
                      <div
                        style={{
                          color: 'var(--color-text-muted)',
                          fontSize: 13,
                          textAlign: 'center',
                        }}
                      >
                        <div
                          style={{
                            fontSize: 20,
                            marginBottom: 8,
                            opacity: 0.1,
                          }}
                        >
                          ▶
                        </div>
                        {playing ? 'No content at this time' : 'Select a block in the timeline'}
                      </div>
                    )}

                    {/* Overlay / transition layer — shown on top during playback */}
                    {(playing ? activeOverlay : []).map((b) => (
                      <div
                        key={b.id}
                        style={{
                          position: 'absolute',
                          bottom: 0,
                          left: 0,
                          right: 0,
                          padding: '16px 24px',
                          background: 'linear-gradient(transparent, #000000cc)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 4,
                        }}
                      >
                        <div
                          style={{
                            fontFamily: 'var(--font-mono)',
                            fontSize: 9,
                            color: '#ffffff66',
                            letterSpacing: '0.08em',
                            textTransform: 'uppercase',
                          }}
                        >
                          {b.name}
                        </div>
                        <div
                          style={{
                            fontSize: 15,
                            fontWeight: 600,
                            color: '#fff',
                          }}
                        >
                          {b.name}
                        </div>
                      </div>
                    ))}

                    {/* Audio indicator */}
                    {(playing ? activeAudio : []).map((b) => (
                      <div
                        key={b.id}
                        style={{
                          position: 'absolute',
                          top: 10,
                          right: 10,
                          display: 'flex',
                          alignItems: 'center',
                          gap: 5,
                          background: '#00000088',
                          borderRadius: 4,
                          padding: '3px 8px',
                        }}
                      >
                        <I.Music />
                        <span
                          style={{
                            fontSize: 10,
                            color: '#7a7f93',
                            fontFamily: 'var(--font-mono)',
                          }}
                        >
                          {b.name}
                        </span>
                      </div>
                    ))}
                    <div
                      style={{
                        position: 'absolute',
                        inset: 0,
                        backgroundImage:
                          'linear-gradient(#ffffff04 1px,transparent 1px),linear-gradient(90deg,#ffffff04 1px,transparent 1px)',
                        backgroundSize: '10% 10%',
                        pointerEvents: 'none',
                      }}
                    />
                    {previewScale !== 1 && (
                      <div
                        style={{
                          position: 'absolute',
                          top: 8,
                          right: 8,
                          fontFamily: 'var(--font-mono)',
                          fontSize: 10,
                          color: 'var(--color-text-muted)',
                          background: '#00000066',
                          borderRadius: 3,
                          padding: '2px 6px',
                        }}
                      >
                        {Math.round(previewScale * 100)}%
                      </div>
                    )}
                  </div>
                  {/* Reset zoom hint */}
                  {previewScale !== 1 && (
                    <button
                      onClick={() => {
                        setPreviewScale(1);
                        setPreviewOffset({ x: 0, y: 0 });
                      }}
                      style={{
                        position: 'absolute',
                        bottom: 10,
                        right: 10,
                        fontFamily: 'var(--font-mono)',
                        fontSize: 10,
                        color: 'var(--color-text-muted)',
                        background: 'var(--color-surface-2)',
                        border: '1px solid var(--color-border)',
                        borderRadius: 4,
                        padding: '3px 8px',
                        cursor: 'pointer',
                      }}
                    >
                      Reset view
                    </button>
                  )}
                </div>
              </>
            )}
            {/* Play controls */}
            <div
              hidden={batch?.active}
              className="timeline-resize-handle"
              role="separator"
              aria-label="Timeline height"
              aria-orientation="horizontal"
              aria-valuemin={0}
              aria-valuemax={Math.max(140, window.innerHeight - 200)}
              aria-valuenow={timelineHeight}
              tabIndex={0}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                e.preventDefault();
                timelineResize.current = {
                  y: e.clientY,
                  height: timelineHeight,
                  max: Math.max(240, window.innerHeight - 260),
                };
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onPointerMove={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId))
                  resizeTimeline(
                    timelineResize.current.height + timelineResize.current.y - e.clientY,
                  );
              }}
              onPointerUp={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId))
                  e.currentTarget.releasePointerCapture(e.pointerId);
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                  e.preventDefault();
                  resizeTimeline(timelineHeight + (e.key === 'ArrowUp' ? 24 : -24));
                }
              }}
              onDoubleClick={() =>
                resizeTimeline(timelineHeight === 0 ? DEFAULT_TIMELINE_HEIGHT : 0)
              }
            >
              <span />
            </div>
            <div className="studio-timeline-card" hidden={batch?.active}>
              <PlayControls
                tools={
                  <div
                    className="timeline-tools"
                    data-collapsed={timelineHeight === 0}
                    role="group"
                    aria-label="Timeline tools"
                  >
                    <button
                      aria-label="Split media"
                      title="Split media at the playhead (S) — Cavalry compositions remain whole"
                      disabled={!canSplit}
                      onClick={() => editSelected(true)}
                    >
                      <I.Scissors />
                    </button>
                    <button
                      aria-label="Duplicate selection"
                      title="Duplicate at the end of the track (Ctrl+D)"
                      disabled={!editSelection}
                      onClick={() => editSelected(false)}
                    >
                      <I.Copy />
                    </button>
                    <button
                      title="Snapping"
                      aria-label="Snapping"
                      aria-pressed={snapEnabled}
                      onClick={() => setSnapEnabled((s) => !s)}
                    >
                      <I.Snap />
                    </button>
                    <AddTrackMenu onAdd={addTrack} />
                  </div>
                }
                speed={speed}
                onSpeed={setSpeed}
                time={currentTime}
                tcMode={tcMode}
                playing={playing}
                loop={loop}
                zoom={previewScale}
                totalDuration={totalDuration}
                onSeek={seek}
                onToggleTcMode={() => setTcMode((m) => (m === 'time' ? 'frame' : 'time'))}
                onTogglePlay={togglePlay}
                onRewind={rewind}
                onToggleLoop={() => setLoop((l) => !l)}
                onZoom={(z) => {
                  setPreviewScale(z);
                  if (z === 1) setPreviewOffset({ x: 0, y: 0 });
                }}
                onZoomFit={() => {
                  setPreviewScale(1);
                  setPreviewOffset({ x: 0, y: 0 });
                }}
              />
              <nav className="composition-navigation" aria-label="Project compositions">
                <div className="composition-tabs">
                  {workspace.compositions
                    .filter(
                      (composition) => !workspace.closedCompositionIds.includes(composition.id),
                    )
                    .map((composition) => (
                      <div
                        className="composition-tab-item"
                        data-active={composition.id === workspace.activeComposition}
                        key={composition.id}
                      >
                        <button
                          aria-pressed={composition.id === workspace.activeComposition}
                          title={composition.name}
                          disabled={workspace.busy}
                          onClick={() => workspace.openComposition(composition.id)}
                          ref={(element) => {
                            if (element && composition.id === workspace.activeComposition)
                              element.scrollIntoView({ block: 'nearest', inline: 'nearest' });
                          }}
                        >
                          <I.Composition />
                          <span>{composition.name}</span>
                        </button>
                        <IconButton
                          className="composition-tab-close"
                          label={'Close ' + composition.name}
                          disabled={workspace.busy}
                          onClick={() => workspace.closeComposition(composition.id)}
                        >
                          <I.Close />
                        </IconButton>
                      </div>
                    ))}
                </div>
                <IconButton
                  className="new-composition"
                  label="New composition"
                  disabled={workspace.busy}
                  onClick={workspace.createComposition}
                >
                  <I.Plus />
                </IconButton>
              </nav>

              {/* Timeline */}
              <div
                className="desktop-timeline-panel"
                inert={timelineHeight === 0}
                style={{ height: timelineHeight }}
              >
                <Timeline
                  trackCounts={trackCounts}
                  onAddTrack={addTrack}
                  onRemoveTrack={removeTrack}
                  trackNames={trackNames}
                  onRenameTrack={renameTrack}
                  activeLane={activeLane}
                  onSelectLane={setActiveLane}
                  onMoveLane={moveLane}
                  motionBlocks={motionBlocks}
                  overlayBlocks={overlayBlocks}
                  audioBlocks={audioBlocks}
                  videoMediaBlocks={videoMediaBlocks}
                  currentTime={currentTime}
                  selectedId={selectedId}
                  selectedJoin={selectedJoin}
                  selectedFade={selectedFade}
                  pxPerSec={pxPerSec}
                  onSeek={seek}
                  onStartInteraction={handleStartInteraction}
                  onSelectBlock={(id) => {
                    setSelectedJoin(null);
                    setSelectedFade(null);
                    setSelectedId(id);
                  }}
                  onSelectJoin={(before, after) => {
                    setSelectedJoin({ beforeId: before.id, afterId: after.id });
                    setSelectedFade(null);
                    setSelectedId(null);
                  }}
                  onResizeJoin={resizeJoin}
                  onSelectFade={(block, side) => {
                    setSelectedFade({ id: block.id, side });
                    setSelectedJoin(null);
                    setSelectedId(null);
                  }}
                  onResizeFade={resizeClipFade}
                  onDoubleClickBlock={handleDoubleClick}
                  onDropAsset={dropAsset}
                  onDropOnMedia={dropOnMedia}
                  onDropBetweenMedia={dropBetweenMedia}
                  onWheelZoom={handleTimelineWheel}
                  scrollRef={timelineScrollRef}
                />
                <div
                  className="timeline-zoom-tools"
                  inert={timelineHeight === 0}
                  role="group"
                  aria-label="Timeline zoom"
                >
                  <button
                    aria-label="Reset timeline zoom to show all clips"
                    title="Show all clips"
                    onClick={() => {
                      zoomTimeline(
                        ((timelineScrollRef.current?.clientWidth ?? 600) - 160) /
                          (Math.max(30, totalDuration + 4) * BASE_PX),
                      );
                      requestAnimationFrame(() => {
                        if (timelineScrollRef.current) timelineScrollRef.current.scrollLeft = 0;
                      });
                    }}
                  >
                    Reset
                  </button>
                </div>
              </div>
            </div>
            {batch && (
              <div className="studio-batch-panel" hidden={!batch.active}>
                {batch.content}
              </div>
            )}
          </div>
          {(hasProperties || (batch?.active && batch.properties)) && (
            <DockPanel side="right">
              {batch?.active && batch.properties ? (
                batch.properties
              ) : selectedComp && selectedBlock ? (
                <BlockEditor
                  block={selectedBlock}
                  comp={selectedComp}
                  onFieldChange={handleFieldChange}
                  onClose={() => setSelectedId(null)}
                  onDelete={() => handleDelete()}
                />
              ) : selectedMediaBlock ? (
                <InspectorPanel
                  className="media-properties"
                  title="Properties"
                  actions={
                    <IconButton label="Close properties" onClick={() => setSelectedId(null)}>
                      <I.Close />
                    </IconButton>
                  }
                >
                  <div>
                    <h3>{selectedMediaBlock.name}</h3>
                    <p>Start · {selectedMediaBlock.startTime.toFixed(2)} s</p>
                    <p>Duration · {selectedMediaBlock.duration.toFixed(2)} s</p>
                    <label>
                      Track
                      <select
                        value={laneOf(selectedMediaBlock)}
                        onChange={(e) => moveLane(selectedMediaBlock.id, Number(e.target.value))}
                      >
                        {trackNames.map((name, i) => (
                          <option key={i} value={i}>
                            {name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <ClipEffects
                      block={selectedMediaBlock}
                      onChange={(patch) => updateMediaEffects(selectedMediaBlock.id, patch)}
                    />
                    <AudioProperties
                      block={selectedMediaBlock}
                      source={mediaSource(selectedMediaBlock)}
                      onAction={(action) => audioAction(selectedMediaBlock.id, action)}
                    />
                    <button onClick={() => handleDelete(selectedMediaBlock.id)}>Remove clip</button>
                  </div>
                </InspectorPanel>
              ) : null}
            </DockPanel>
          )}
        </div>
      </div>
      {dialogs}
    </>
  );
}
