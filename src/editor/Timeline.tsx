import { AddTrackActions } from './AddTrackMenu';
import AudioWaveform from './AudioWaveform';
import { detectMediaType } from './media';
import TrackName from './TrackName';
import { Fragment, useState, useEffect, useLayoutEffect, useRef } from 'react';
import type { Composition, MotionBlock, MediaBlock, Interaction } from './types';
import I from './Icons';
import { useCatalog } from '../templates/Catalog';
import { laneOf } from './utils';
function FadeHandles({
  block,
  selected,
  pxPerSec,
  onSelect,
  onResize,
}: {
  block: MotionBlock | MediaBlock;
  selected: 'start' | 'end' | null;
  pxPerSec: number;
  onSelect: (side: 'start' | 'end') => void;
  onResize: (side: 'start' | 'end', duration: number) => void;
}) {
  return (['start', 'end'] as const).map((side) => {
    const black = side === 'start' ? block.blackFadeIn : block.blackFadeOut;
    const fade = side === 'start' ? block.fadeIn : block.fadeOut;
    const duration = Math.max(black ?? 0, fade ?? 0);
    if (!duration) return null;
    const direction = side === 'start' ? 'in' : 'out';
    const blackLabel = side === 'start' ? 'From black' : 'To black';
    const label = black ? blackLabel : 'Fade ' + direction;
    return (
      <button
        key={side}
        type="button"
        className={'timeline-fade timeline-fade-' + direction}
        data-selected={selected === side || undefined}
        style={{ width: Math.min(duration, block.duration) * pxPerSec }}
        title={label + ': ' + duration.toFixed(2) + 's'}
        aria-label={'Select and resize fade ' + direction}
        onMouseDown={(event) => {
          event.preventDefault();
          event.stopPropagation();
          onSelect(side);
          const startX = event.clientX;
          const move = (moveEvent: MouseEvent) =>
            onResize(
              side,
              duration + ((moveEvent.clientX - startX) / pxPerSec) * (side === 'start' ? 1 : -1),
            );
          const stop = () => {
            window.removeEventListener('mousemove', move);
            window.removeEventListener('mouseup', stop);
          };
          window.addEventListener('mousemove', move);
          window.addEventListener('mouseup', stop);
        }}
        onClick={(event) => {
          event.stopPropagation();
          onSelect(side);
        }}
        onKeyDown={(event) => {
          if (event.key === ' ' || event.key === 'Enter') {
            event.preventDefault();
            event.stopPropagation();
            onSelect(side);
          }
        }}
      />
    );
  });
}

function MotionTLBlock({
  block,
  comp,
  selected,
  selectedFade,
  isPlaying,
  pxPerSec,
  onMouseDown,
  onDoubleClick,
  onSelectFade,
  onResizeFade,
}: {
  block: MotionBlock;
  comp: Composition;
  selected: boolean;
  selectedFade: 'start' | 'end' | null;
  isPlaying?: boolean;
  pxPerSec: number;
  onMouseDown: (e: React.MouseEvent, type: Interaction['type']) => void;
  onDoubleClick: () => void;
  onSelectFade: (side: 'start' | 'end') => void;
  onResizeFade: (side: 'start' | 'end', duration: number) => void;
}) {
  const w = Math.max(block.duration * pxPerSec - 4, 20);
  return (
    <div
      className="timeline-clip"
      onMouseDown={(e) => {
        e.stopPropagation();
        onMouseDown(e, 'move');
      }}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onDoubleClick();
      }}
      style={{
        position: 'absolute',
        left: block.startTime * pxPerSec + 2,
        top: 'var(--space-1)',
        bottom: 'var(--space-1)',
        width: w,
        borderRadius: 'var(--radius-compact)',
        boxSizing: 'border-box',
        background: selected
          ? comp.color + '88'
          : isPlaying
            ? comp.color + '99'
            : comp.color + '55',
        border: `1px solid ${comp.color}${selected || isPlaying ? '' : '88'}`,
        boxShadow: selected ? `inset 0 0 0 1px ${comp.color}` : 'none',
        cursor: 'grab',
        userSelect: 'none',
        display: 'flex',
        alignItems: 'stretch',
        overflow: 'hidden',
        transition: 'background 0.07s',
      }}
    >
      <FadeHandles
        block={block}
        selected={selectedFade}
        pxPerSec={pxPerSec}
        onSelect={onSelectFade}
        onResize={onResizeFade}
      />
      <div
        style={{
          flex: 1,
          display: 'flex',
          alignItems: 'center',
          overflow: 'hidden',
          padding: '0 var(--space-2)',
          minWidth: 0,
        }}
      >
        <span
          style={{
            fontSize: 11,
            fontWeight: 500,
            color: selected ? '#fff' : comp.color,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {comp.name}
        </span>
        {w > 90 && (
          <span
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: 9,
              color: selected ? '#fff8' : comp.color + '88',
              marginLeft: 5,
              flexShrink: 0,
            }}
          >
            {block.duration.toFixed(1)}s
          </span>
        )}
      </div>
      <div
        onMouseDown={(e) => {
          e.stopPropagation();
          onMouseDown(e, 'resize-right');
        }}
        className="clip-handle"
        style={{
          width: 16,
          flexShrink: 0,
          cursor: 'ew-resize',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          opacity: selected ? 1 : 0.5,
        }}
      >
        <div
          style={{
            width: 3,
            height: 20,
            borderRadius: 3,
            background: '#ffffff88',
          }}
        />
      </div>
    </div>
  );
}

function MediaTLBlock({
  block,
  color,
  icon,
  selected,
  selectedFade,
  isPlaying,
  pxPerSec,
  onMouseDown,
  onDoubleClick,
  onSelectFade,
  onResizeFade,
}: {
  block: MediaBlock;
  color: string;
  icon: React.ReactNode;
  selected: boolean;
  selectedFade: 'start' | 'end' | null;
  isPlaying?: boolean;
  pxPerSec: number;
  onMouseDown: (e: React.MouseEvent, type: Interaction['type']) => void;
  onDoubleClick: () => void;
  onSelectFade: (side: 'start' | 'end') => void;
  onResizeFade: (side: 'start' | 'end', duration: number) => void;
}) {
  return (
    <div
      className="timeline-clip"
      onMouseDown={(e) => {
        e.stopPropagation();
        onMouseDown(e, 'move');
      }}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onDoubleClick();
      }}
      style={{
        position: 'absolute',
        left: block.startTime * pxPerSec + 2,
        top: 'var(--space-1)',
        bottom: 'var(--space-1)',
        width: Math.max(block.duration * pxPerSec - 4, 20),
        borderRadius: 'var(--radius-compact)',
        boxSizing: 'border-box',
        background: selected ? color + 'aa' : isPlaying ? color + '77' : color + '44',
        border: `1px solid ${color}${selected || isPlaying ? '' : '77'}`,
        boxShadow: selected ? `inset 0 0 0 1px ${color}` : 'none',
        cursor: 'grab',
        userSelect: 'none',
        display: 'flex',
        alignItems: 'stretch',
        overflow: 'hidden',
      }}
    >
      <FadeHandles
        block={block}
        selected={selectedFade}
        pxPerSec={pxPerSec}
        onSelect={onSelectFade}
        onResize={onResizeFade}
      />
      {block.track === 'audio' && (
        <AudioWaveform
          source={block.source}
          offset={block.sourceOffset ?? 0}
          duration={block.duration}
        />
      )}
      <div
        style={{
          position: 'relative',
          zIndex: 1,
          flex: 1,
          display: 'flex',
          alignItems: 'center',
          gap: 5,
          alignSelf: block.track === 'audio' ? 'flex-start' : undefined,
          paddingTop: block.track === 'audio' ? 'var(--space-1)' : undefined,
          overflow: 'hidden',
          padding: '0 var(--space-2)',
          minWidth: 0,
        }}
      >
        <span style={{ color: selected ? '#fff' : color, flexShrink: 0 }}>{icon}</span>
        <span
          style={{
            fontSize: 11,
            color: selected ? '#fff' : 'var(--color-text-dim)',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {block.linkId ? '↔ ' : ''}
          {block.name}
        </span>
      </div>
      <div
        onMouseDown={(e) => {
          e.stopPropagation();
          onMouseDown(e, 'resize-right');
        }}
        className="clip-handle"
        style={{
          width: 16,
          flexShrink: 0,
          cursor: 'ew-resize',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          opacity: selected ? 1 : 0.5,
        }}
      >
        <div
          style={{
            width: 3,
            height: 20,
            borderRadius: 3,
            background: '#ffffff88',
          }}
        />
      </div>
    </div>
  );
}

type Block = MotionBlock | MediaBlock;
export default function Timeline({
  trackCounts,
  onAddTrack,
  onRemoveTrack,
  trackNames,
  onRenameTrack,
  motionBlocks,
  overlayBlocks,
  audioBlocks,
  videoMediaBlocks,
  currentTime,
  selectedId,
  selectedJoin,
  selectedFade,
  pxPerSec,
  onSeek,
  onStartInteraction,
  onSelectBlock,
  onDoubleClickBlock,
  onWheelZoom,
  scrollRef,
  onDropAsset,
  onDropOnMedia,
  onDropBetweenMedia,
  onSelectJoin,
  onResizeJoin,
  onSelectFade,
  onResizeFade,
  onSelectLane,
  onMoveLane,
  activeLane,
}: {
  onRemoveTrack: (group: 'video' | 'audio', lane: number) => void;
  trackCounts: { video: number; audio: number };
  onAddTrack: (group: 'video' | 'audio') => void;
  trackNames: string[];
  onRenameTrack: (index: number, name: string) => void;
  motionBlocks: MotionBlock[];
  overlayBlocks: MediaBlock[];
  audioBlocks: MediaBlock[];
  videoMediaBlocks: MediaBlock[];
  currentTime: number;
  selectedId: string | null;
  selectedJoin: { beforeId: string; afterId: string } | null;
  selectedFade: { id: string; side: 'start' | 'end' } | null;
  pxPerSec: number;
  onSeek: (time: number) => void;
  onSelectBlock: (id: string | null) => void;
  onStartInteraction: (ia: Omit<Interaction, 'origMotion' | 'origMedia'>) => void;
  onDoubleClickBlock: (id: string, track: Interaction['track']) => void;
  onWheelZoom: (e: WheelEvent) => void;
  scrollRef: React.RefObject<HTMLDivElement | null>;
  onDropAsset: (e: React.DragEvent, time: number, lane: number) => void;
  onDropOnMedia: (e: React.DragEvent, block: Block, side: 'start' | 'end') => void;
  onDropBetweenMedia: (e: React.DragEvent, before: Block, after: Block) => void;
  onSelectJoin: (before: Block, after: Block) => void;
  onResizeJoin: (before: Block, after: Block, duration: number) => void;
  onSelectFade: (block: Block, side: 'start' | 'end') => void;
  onResizeFade: (block: Block, side: 'start' | 'end', duration: number) => void;
  onSelectLane: (lane: number) => void;
  onMoveLane: (id: string, lane: number) => void;
  activeLane: number;
}) {
  const { library } = useCatalog(),
    root = useRef<HTMLDivElement>(null);
  const [activeGroup, setActiveGroup] = useState<'video' | 'audio'>('video');
  const [scrollLeft, setScrollLeft] = useState(0),
    [hover, setHover] = useState<string | null>(null),
    [hoverBlock, setHoverBlock] = useState<{ id: string; side: 'start' | 'end' } | null>(null);
  const [hoverJoin, setHoverJoin] = useState<string | null>(null);
  const [viewportWidth, setViewportWidth] = useState(0),
    [extent, setExtent] = useState(30);
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const measure = () => setViewportWidth(el.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [scrollRef]);
  const menu = useRef<HTMLDivElement>(null);
  const [context, setContext] = useState<{
    x: number;
    y: number;
    track: { group: 'video' | 'audio'; lane: number } | null;
  } | null>(null);
  const contextTrack = context?.track;
  useLayoutEffect(() => {
    const panel = menu.current;
    if (!panel || !context) return;
    panel.showPopover();
    const { width, height } = panel.getBoundingClientRect();
    panel.style.left = Math.max(8, Math.min(context.x, window.innerWidth - width - 8)) + 'px';
    panel.style.top = Math.max(8, Math.min(context.y, window.innerHeight - height - 8)) + 'px';
    panel.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
  }, [context]);
  const pan = useRef<{
    id: number;
    x: number;
    y: number;
    left: number;
    top: number;
  } | null>(null);
  const [panning, setPanning] = useState(false);
  const blocks: Block[] = [...motionBlocks, ...overlayBlocks, ...videoMediaBlocks, ...audioBlocks];
  const selectedBlock = blocks.find((b) => b.id === selectedId);
  const highlightedGroup = selectedBlock
    ? 'track' in selectedBlock && selectedBlock.track === 'audio'
      ? 'audio'
      : 'video'
    : activeGroup;
  const selectTrack = (group: 'video' | 'audio', lane: number) => {
    setActiveGroup(group);
    onSelectLane(lane);
    onSelectBlock(null);
  };
  const contentEnd = Math.max(30, ...blocks.map((b) => b.startTime + b.duration + 4));
  // Keep a viewport of empty time ahead, without rendering off-screen ruler marks.
  const requiredEnd = Math.max(
    contentEnd,
    currentTime + 4,
    (scrollLeft + viewportWidth * 2) / pxPerSec,
  );
  const end = Math.max(extent, requiredEnd),
    step = Math.max(1, Math.ceil(60 / pxPerSec));
  useLayoutEffect(() => {
    setExtent((previous) => Math.max(previous, requiredEnd));
  }, [requiredEnd]);
  const firstTick = Math.max(0, Math.floor(scrollLeft / pxPerSec / step));
  const tickCount = Math.ceil(viewportWidth / pxPerSec / step) + 2;
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    el.addEventListener('wheel', onWheelZoom, { passive: false });
    return () => el.removeEventListener('wheel', onWheelZoom);
  }, [onWheelZoom]);
  const timeAt = (x: number) =>
    Math.max(
      0,
      (x -
        (scrollRef.current?.getBoundingClientRect().left ?? 0) +
        (scrollRef.current?.scrollLeft ?? 0) -
        100) /
        pxPerSec,
    );
  const scrub = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    onSeek(timeAt(e.clientX));
    const move = (e: MouseEvent) => onSeek(timeAt(e.clientX)),
      up = () => {
        window.removeEventListener('mousemove', move);
        window.removeEventListener('mouseup', up);
      };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  };
  const start = (e: React.MouseEvent, type: Interaction['type'], b: Block) => {
    if (e.button !== 0) return;
    e.preventDefault();
    setActiveGroup('track' in b && b.track === 'audio' ? 'audio' : 'video');
    onSelectBlock(b.id);
    onSelectLane(laneOf(b));
    onStartInteraction({
      type,
      blockId: b.id,
      track: 'compId' in b ? 'motion' : b.track,
      startX: e.clientX,
      origStartTime: b.startTime,
      origDuration: b.duration,
    });
  };
  const accepts = (e: React.DragEvent, group: 'video' | 'audio') => {
    const types = Array.from(e.dataTransfer.types);
    if (types.includes('Files')) {
      const files = Array.from(e.dataTransfer.items).filter((item) => item.kind === 'file');
      return (
        files.length > 0 &&
        files.every((item) => {
          const type = detectMediaType(item.getAsFile() ?? { name: '', type: item.type });
          return group === 'audio' ? type === 'music' : type === 'video' || type === 'image';
        })
      );
    }
    return group === 'audio'
      ? types.includes('sourcetype-music')
      : types.some((type) =>
          ['comptrack-video', 'comptrack-overlay', 'sourcetype-video', 'sourcetype-image'].includes(
            type,
          ),
        );
  };
  const countFor = (group: 'video' | 'audio') =>
    Math.max(
      1,
      trackCounts[group],
      ...blocks
        .filter((b) =>
          group === 'audio'
            ? 'track' in b && b.track === 'audio'
            : !('track' in b) || b.track !== 'audio',
        )
        .map((b) => laneOf(b) + 1),
    );
  return (
    <div
      ref={root}
      className="universal-timeline"
      onContextMenu={(e) => {
        if ((e.target as Element).closest('.timeline-context-menu')) return;
        e.preventDefault();
        e.stopPropagation();
        const row = (e.target as Element).closest<HTMLElement>('[data-media-group]');
        setContext({
          x: e.clientX,
          y: e.clientY,
          track: row
            ? {
                group: row.dataset.mediaGroup as 'video' | 'audio',
                lane: Number(row.dataset.lane),
              }
            : null,
        });
      }}
    >
      <div ref={menu} popover="auto" className="timeline-context-menu" aria-label="Track actions">
        <AddTrackActions
          onAdd={(group) => {
            menu.current?.hidePopover();
            onAddTrack(group);
          }}
        />
        {contextTrack && (
          <>
            <button
              disabled={
                countFor(contextTrack.group) <= 1 ||
                blocks.some(
                  (b) =>
                    laneOf(b) === contextTrack.lane &&
                    (contextTrack.group === 'audio'
                      ? 'track' in b && b.track === 'audio'
                      : !('track' in b) || b.track !== 'audio'),
                )
              }
              onClick={() => {
                menu.current?.hidePopover();
                onRemoveTrack(contextTrack.group, contextTrack.lane);
              }}
            >
              <I.Trash /> Delete {contextTrack.group} track {contextTrack.lane + 1}
            </button>
            <small>
              Remove clips before deleting a track. At least one track of each type is kept.
            </small>
          </>
        )}
      </div>
      <div className="universal-ruler">
        <div className="universal-track-label" aria-hidden="true" />
        <div className="universal-ruler-scale" onMouseDown={scrub}>
          {Array.from({ length: tickCount }, (_, i) => (firstTick + i) * step).map((t) => (
            <span key={t} style={{ left: t * pxPerSec - scrollLeft }}>
              {t}s
            </span>
          ))}
          <i style={{ left: currentTime * pxPerSec - scrollLeft }} />
        </div>
      </div>
      <div
        ref={scrollRef}
        className="universal-track-scroll"
        data-panning={panning || undefined}
        onPointerDown={(e) => {
          if (
            e.button !== 0 ||
            !(e.target instanceof Element) ||
            !e.target.classList.contains('universal-track-content')
          )
            return;
          const el = e.currentTarget;
          pan.current = {
            id: e.pointerId,
            x: e.clientX,
            y: e.clientY,
            left: el.scrollLeft,
            top: el.scrollTop,
          };
          el.setPointerCapture(e.pointerId);
          setPanning(true);
          e.preventDefault();
        }}
        onPointerMove={(e) => {
          const p = pan.current;
          if (!p || p.id !== e.pointerId) return;
          e.currentTarget.scrollLeft = p.left - (e.clientX - p.x);
          e.currentTarget.scrollTop = p.top - (e.clientY - p.y);
        }}
        onPointerUp={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId))
            e.currentTarget.releasePointerCapture(e.pointerId);
          pan.current = null;
          setPanning(false);
        }}
        onPointerCancel={() => {
          pan.current = null;
          setPanning(false);
        }}
        onLostPointerCapture={() => {
          pan.current = null;
          setPanning(false);
        }}
        onScroll={(e) => setScrollLeft(e.currentTarget.scrollLeft)}
      >
        <div className="universal-tracks" style={{ minWidth: end * pxPerSec + 160 }}>
          {(['video', 'audio'] as const).map((group) => (
            <Fragment key={group}>
              {Array.from({ length: countFor(group) }, (_, index) => {
                const lane = group === 'video' ? countFor(group) - 1 - index : index;
                const name = trackNames[lane] ?? 'Track ' + (lane + 1);
                const laneBlocks = blocks
                  .filter(
                    (b) =>
                      laneOf(b) === lane &&
                      (group === 'audio'
                        ? 'track' in b && b.track === 'audio'
                        : !('track' in b) || b.track !== 'audio'),
                  )
                  .sort((a, b) => a.startTime - b.startTime);
                const joins = laneBlocks.slice(1).flatMap((after, i) => {
                  const before = laneBlocks[i];
                  if (Math.abs(before.startTime + before.duration - after.startTime) > 0.04)
                    return [];
                  return [{ before, after }];
                });
                return (
                  <div
                    className="universal-track"
                    key={group + lane}
                    data-media-group={group}
                    data-lane={lane}
                    data-active={lane === activeLane && group === highlightedGroup}
                  >
                    <div className="universal-track-label" onClick={() => selectTrack(group, lane)}>
                      <span className="track-type-badge" aria-hidden="true">
                        {group === 'audio' ? <I.Music /> : <I.Track />}
                      </span>
                      <TrackName name={name} onRename={(name) => onRenameTrack(lane, name)} />
                    </div>
                    <div
                      className="universal-track-content"
                      data-drop-lane={lane}
                      data-drop-track={group === 'audio' ? 'audio' : 'video'}
                      data-drop-hover={hover === group + lane || undefined}
                      onDragOver={(e) => {
                        e.stopPropagation();
                        if (accepts(e, group)) {
                          e.preventDefault();
                          e.dataTransfer.dropEffect = 'copy';
                          setHover(group + lane);
                        } else {
                          e.dataTransfer.dropEffect = 'none';
                          setHover(null);
                        }
                      }}
                      onDragLeave={(e) => {
                        if (!e.currentTarget.contains(e.relatedTarget as Node | null))
                          setHover(null);
                      }}
                      onDrop={(e) => {
                        setHover(null);
                        e.preventDefault();
                        e.stopPropagation();
                        if (accepts(e, group)) onDropAsset(e, timeAt(e.clientX), lane);
                      }}
                      onMouseDown={(e) => {
                        if (e.button === 0 && e.target === e.currentTarget) {
                          selectTrack(group, lane);
                        }
                      }}
                    >
                      {laneBlocks.map((b) => (
                        <div
                          key={b.id}
                          data-block-id={b.id}
                          data-drop-target={hoverBlock?.id === b.id || undefined}
                          data-drop-side={hoverBlock?.id === b.id ? hoverBlock.side : undefined}
                          tabIndex={0}
                          onDragOver={(e) => {
                            const types = Array.from(e.dataTransfer.types);
                            if (
                              !types.includes('application/x-cavalry-clip-effect') ||
                              !types.includes(
                                'clip-effect-' +
                                  ('track' in b && b.track === 'audio' ? 'audio' : 'video'),
                              )
                            )
                              return;
                            e.preventDefault();
                            e.stopPropagation();
                            e.dataTransfer.dropEffect = 'copy';
                            const box = e.currentTarget.firstElementChild?.getBoundingClientRect();
                            const side =
                              box && e.clientX < box.left + box.width / 2 ? 'start' : 'end';
                            setHoverBlock((current) =>
                              current?.id === b.id && current.side === side
                                ? current
                                : { id: b.id, side },
                            );
                          }}
                          onDragLeave={(e) => {
                            if (!e.currentTarget.contains(e.relatedTarget as Node | null))
                              setHoverBlock(null);
                          }}
                          onDrop={(e) => {
                            setHoverBlock(null);
                            const types = Array.from(e.dataTransfer.types);
                            if (
                              !types.includes('application/x-cavalry-clip-effect') ||
                              !types.includes(
                                'clip-effect-' +
                                  ('track' in b && b.track === 'audio' ? 'audio' : 'video'),
                              )
                            )
                              return;
                            e.preventDefault();
                            e.stopPropagation();
                            const box = e.currentTarget.firstElementChild?.getBoundingClientRect();
                            onDropOnMedia(
                              e,
                              b,
                              box && e.clientX < box.left + box.width / 2 ? 'start' : 'end',
                            );
                          }}
                          aria-label={
                            'Bloc : ' +
                            ('compId' in b ? library.find((c) => c.id === b.compId)?.name : b.name)
                          }
                          onKeyDown={(e) => {
                            if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
                              e.preventDefault();
                              e.stopPropagation();
                              onMoveLane(
                                b.id,
                                Math.max(
                                  0,
                                  Math.min(
                                    trackNames.length - 1,
                                    lane +
                                      (e.key === 'ArrowUp' ? -1 : 1) * (group === 'video' ? -1 : 1),
                                  ),
                                ),
                              );
                            }
                          }}
                        >
                          {'compId' in b ? (
                            (() => {
                              const comp = library.find((c) => c.id === b.compId);
                              return comp ? (
                                <MotionTLBlock
                                  block={b}
                                  comp={comp}
                                  selected={selectedId === b.id}
                                  selectedFade={
                                    selectedFade?.id === b.id ? selectedFade.side : null
                                  }
                                  pxPerSec={pxPerSec}
                                  onMouseDown={(e, type) => start(e, type, b)}
                                  onDoubleClick={() => onDoubleClickBlock(b.id, 'motion')}
                                  onSelectFade={(side) => onSelectFade(b, side)}
                                  onResizeFade={(side, duration) => onResizeFade(b, side, duration)}
                                />
                              ) : null;
                            })()
                          ) : (
                            <MediaTLBlock
                              block={b}
                              color={
                                b.source?.type === 'music' || b.track === 'audio'
                                  ? '#62caa6'
                                  : '#e6aa62'
                              }
                              icon={b.track === 'audio' ? <I.Music /> : <I.Vid />}
                              selected={selectedId === b.id}
                              selectedFade={selectedFade?.id === b.id ? selectedFade.side : null}
                              pxPerSec={pxPerSec}
                              onMouseDown={(e, type) => start(e, type, b)}
                              onDoubleClick={() => onDoubleClickBlock(b.id, b.track)}
                              onSelectFade={(side) => onSelectFade(b, side)}
                              onResizeFade={(side, duration) => onResizeFade(b, side, duration)}
                            />
                          )}
                        </div>
                      ))}
                      {joins.map(({ before, after }) => {
                        const key = before.id + ':' + after.id;
                        const hasFade = !!(
                          before.fadeOut ||
                          before.blackFadeOut ||
                          after.fadeIn ||
                          after.blackFadeIn
                        );
                        const duration = Math.max(
                          before.fadeOut ?? 0,
                          before.blackFadeOut ?? 0,
                          after.fadeIn ?? 0,
                          after.blackFadeIn ?? 0,
                        );
                        const selected =
                          selectedJoin?.beforeId === before.id && selectedJoin.afterId === after.id;
                        const label =
                          before.blackFadeOut && after.blackFadeIn
                            ? 'Fade through black'
                            : before.blackFadeOut
                              ? 'Fade to black'
                              : after.blackFadeIn
                                ? 'Fade from black'
                                : before.fadeOut && after.fadeIn
                                  ? group === 'audio'
                                    ? 'Audio crossfade'
                                    : 'Crossfade'
                                  : before.fadeOut
                                    ? 'Fade out'
                                    : 'Fade in';
                        const startResize = (event: React.MouseEvent, edge: 'left' | 'right') => {
                          event.preventDefault();
                          event.stopPropagation();
                          onSelectJoin(before, after);
                          const startX = event.clientX;
                          const move = (moveEvent: MouseEvent) =>
                            onResizeJoin(
                              before,
                              after,
                              duration +
                                ((moveEvent.clientX - startX) / pxPerSec) *
                                  (edge === 'left' ? -1 : 1),
                            );
                          const stop = () => {
                            window.removeEventListener('mousemove', move);
                            window.removeEventListener('mouseup', stop);
                          };
                          window.addEventListener('mousemove', move);
                          window.addEventListener('mouseup', stop);
                        };
                        return (
                          <div
                            key={key}
                            className="timeline-join-target"
                            data-drop-target={hoverJoin === key || undefined}
                            data-has-effect={hasFade || undefined}
                            data-selected={selected || undefined}
                            style={
                              {
                                left: after.startTime * pxPerSec,
                                '--join-half-width': Math.max(12, duration * pxPerSec) + 'px',
                              } as React.CSSProperties
                            }
                            title={
                              hasFade
                                ? `${label} · ${duration.toFixed(2)} s · Delete to remove`
                                : 'Drop effect between clips'
                            }
                            role={hasFade ? 'button' : undefined}
                            tabIndex={hasFade ? 0 : -1}
                            aria-label={
                              hasFade
                                ? `${label} between clips, ${duration.toFixed(2)} seconds`
                                : undefined
                            }
                            onMouseDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (hasFade) onSelectJoin(before, after);
                            }}
                            onKeyDown={(e) => {
                              if (hasFade && (e.key === 'Enter' || e.key === ' ')) {
                                e.preventDefault();
                                onSelectJoin(before, after);
                              }
                            }}
                            onDragOver={(e) => {
                              const types = Array.from(e.dataTransfer.types);
                              if (
                                !types.includes('clip-effect-transition') ||
                                !types.includes('clip-effect-' + group)
                              )
                                return;
                              e.preventDefault();
                              e.stopPropagation();
                              e.dataTransfer.dropEffect = 'copy';
                              setHoverJoin(key);
                              setHoverBlock(null);
                            }}
                            onDragLeave={(e) => {
                              if (!e.currentTarget.contains(e.relatedTarget as Node | null))
                                setHoverJoin(null);
                            }}
                            onDrop={(e) => {
                              setHoverJoin(null);
                              const types = Array.from(e.dataTransfer.types);
                              if (
                                !types.includes('clip-effect-transition') ||
                                !types.includes('clip-effect-' + group)
                              )
                                return;
                              e.preventDefault();
                              e.stopPropagation();
                              onDropBetweenMedia(e, before, after);
                            }}
                          >
                            {hasFade && (
                              <>
                                <span className="timeline-join-band" aria-hidden="true">
                                  {label} · {duration.toFixed(1)}s
                                </span>
                                <span
                                  className="timeline-join-handle timeline-join-handle-left"
                                  onMouseDown={(e) => startResize(e, 'left')}
                                  aria-hidden="true"
                                />
                                <span
                                  className="timeline-join-handle timeline-join-handle-right"
                                  onMouseDown={(e) => startResize(e, 'right')}
                                  aria-hidden="true"
                                />
                              </>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </Fragment>
          ))}
          <div className="universal-playhead" style={{ left: 100 + currentTime * pxPerSec }} />
        </div>
      </div>
    </div>
  );
}
