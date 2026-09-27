import ClipEffects from '../editor/ClipEffects';
import { AppHeader } from '../UI';
import Brand from '../Brand';
import { laneOf } from '../editor/utils';
import AudioWaveform from '../editor/AudioWaveform';
import AudioProperties from '../editor/AudioProperties';
import TrackName from '../editor/TrackName';
import { FPS } from '../editor/library';
import { PlayerOptions, PlaybackSpeed } from '../editor/PlaybackControls';
import { fmtTime } from '../editor/utils';
import PreviewPlayButton from '../player/PreviewPlayButton';
import SettingsMenu from '../templates/SettingsMenu';
import LivePreview from '../player/LivePreview';
import { useState, useRef, useEffect } from 'react';
import type { Composition, MotionBlock, MediaBlock, Resolution, Source } from '../editor/types';
import { useCatalog } from '../templates/Catalog';
import Dialog from '../templates/Dialog';
import AnimatedSelection from '../workspace/AnimatedSelection';
type Props = {
  onMediaEffects: (id: string, patch: Partial<MediaBlock>) => void;
  sources: Source[];
  onImportMedia: (files: File[]) => Promise<void>;
  onAddSource: (source: Source) => void;
  onAudioAction: (id: string, action: 'unlink' | 'remove_audio' | 'extract_audio') => void;
  activeLane: number;
  onSelectLane: (lane: number) => void;
  onMoveLane: (id: string, lane: number) => void;
  mediaView?: React.ReactNode;
  trackNames: string[];
  onRenameTrack: (index: number, name: string) => void;
  previewBlockId?: string;
  speed: number;
  onSpeed: (speed: number) => void;
  totalDuration: number;
  overlayBlocks: MediaBlock[];
  audioBlocks: MediaBlock[];
  videoMediaBlocks: MediaBlock[];
  loop: boolean;
  onToggleLoop: () => void;
  time: number;
  playing: boolean;
  preview: Composition | null;
  previewTime: number;
  onSeek: (t: number) => void;
  onTogglePlay: () => void;
  onRewind: () => void;
  format: Resolution;
  onFormat: (r: Resolution) => void;
  name: string;
  onName: (name: string) => void;
  blocks: MotionBlock[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  comp: Composition | null;
  onChange: (blockId: string, fieldId: string, value: string) => void;
  onDelete: () => void;
  onDeleteBlock: (id: string) => void;
  onAdd: (comp: Composition) => void;
  onImport: () => void;
  onExport: () => void;
};
export default function MobileEditor(p: Props) {
  const { library, error, retry } = useCatalog();
  const [adding, setAdding] = useState(false);
  const mediaInput = useRef<HTMLInputElement>(null),
    [importing, setImporting] = useState(false);
  const [zoom, setZoom] = useState(1);
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef({ distance: 0, zoom: 1, used: false });
  const distance = () => {
    const [a, b] = [...touches.current.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  function touchDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerType !== 'touch' || (e.target as HTMLElement).closest('button')) return;
    if (!touches.current.size) pinch.current.used = false;
    touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.current.size === 2) pinch.current = { distance: distance(), zoom, used: true };
  }
  function touchMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!touches.current.has(e.pointerId)) return;
    touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.current.size === 2 && pinch.current.distance)
      setZoom(
        Math.max(0.1, Math.min(8, (pinch.current.zoom * distance()) / pinch.current.distance)),
      );
  }
  const ratio = p.preview?.format
    ? { landscape: 16 / 9, portrait: 9 / 16, square: 1 }[p.preview.format]
    : p.preview?.metadata
      ? p.preview.metadata.width / p.preview.metadata.height
      : { landscape: 16 / 9, portrait: 9 / 16, square: 1 }[p.format];
  const zoomLabel = Math.round(zoom * 100) + ' %';
  const resetView = (
    <button
      className="viewport-percent"
      aria-label={zoomLabel + ' — Reset la vue'}
      title="Recentrer la vue"
      onClick={() => setZoom(1)}
    >
      {zoomLabel}
    </button>
  );
  const templates = library.filter((c) => c.imported);
  const timeline = useRef<HTMLDivElement>(null);
  const propertyClick = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(propertyClick.current), []);
  const [propertiesOpen, setPropertiesOpen] = useState(false);
  const activeLayer = p.activeLane,
    setActiveLayer = p.onSelectLane;
  const swipe = useRef({
    x: 0,
    y: 0,
    moved: false,
    axis: '',
    lastY: 0,
    lastTime: 0,
    velocity: 0,
  });
  const [layerDrag, setLayerDrag] = useState<number | null>(null);
  const layerPosition = activeLayer + (layerDrag ?? 0);
  const openness = (index: number) => Math.max(0, 1 - Math.abs(index - layerPosition));
  function moveLayer(e: React.TouchEvent) {
    if (e.touches.length !== 1) return;
    const t = e.touches[0],
      dx = t.clientX - swipe.current.x,
      dy = t.clientY - swipe.current.y;
    if (Math.hypot(dx, dy) < 6) return;
    swipe.current.moved = true;
    swipe.current.axis ||= Math.abs(dy) > Math.abs(dx) ? 'y' : 'x';
    const now = performance.now(),
      elapsed = now - swipe.current.lastTime;
    if (elapsed > 0) swipe.current.velocity = (swipe.current.lastY - t.clientY) / elapsed;
    swipe.current.lastY = t.clientY;
    swipe.current.lastTime = now;
    if (swipe.current.axis === 'y')
      setLayerDrag(
        Math.max(-Math.min(1, activeLayer), Math.min(Math.min(1, 3 - activeLayer), -dy / 100)),
      );
  }
  function finishLayer() {
    if (layerDrag !== null) {
      const velocity =
        performance.now() - swipe.current.lastTime < 100 ? swipe.current.velocity : 0;
      setActiveLayer(
        Math.max(
          0,
          Math.min(
            layers.length - 1,
            activeLayer + Math.round(Math.max(-1, Math.min(1, layerDrag + velocity * 0.18))),
          ),
        ),
      );
    }
    setLayerDrag(null);
  }
  const allBlocks: (MotionBlock | MediaBlock)[] = [
    ...p.blocks,
    ...p.overlayBlocks,
    ...p.videoMediaBlocks,
    ...p.audioBlocks,
  ];
  const layers = p.trackNames.map((name, index) => ({
    name,
    color: ['#ad82ef', '#75a7ff', '#e6aa62', '#62caa6'][index],
    blocks: allBlocks.filter((b) => laneOf(b) === index),
  }));
  const selected = allBlocks.find((b) => b.id === p.selectedId);
  const lanePicker = selected && (
    <label>
      Piste
      <select
        aria-label="Track du bloc"
        value={laneOf(selected)}
        onChange={(e) => p.onMoveLane(selected.id, Number(e.target.value))}
      >
        {p.trackNames.map((name, index) => (
          <option key={index} value={index}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
  const pixelsPerSecond = Math.max(
    32,
    ...allBlocks.filter((b) => b.duration > 0).map((b) => 44 / b.duration),
  );
  const duration = Math.max(0, ...allBlocks.map((b) => b.startTime + b.duration));
  useEffect(() => {
    if (timeline.current) timeline.current.scrollLeft = p.time * pixelsPerSecond;
  }, [p.time, pixelsPerSecond]);
  function scrollTimeline() {
    if (p.playing) return;
    const time = Math.min(duration, (timeline.current?.scrollLeft || 0) / pixelsPerSecond);
    if (Math.abs(time - p.time) >= 0.02) p.onSeek(time);
  }
  return (
    <main className="mobile-editor">
      <div className="mobile-screen">
        <AppHeader className="mobile-header">
          <Brand markOnly />
          <SettingsMenu onImport={p.onImport} showProjectActions />
          <button className="primary" onClick={p.onExport}>
            Export
          </button>
        </AppHeader>
        <div className="mobile-session-row">
          <label className="session-label">
            My project
            <input
              aria-label="Project name"
              value={p.name}
              onChange={(e) => p.onName(e.target.value)}
            />
          </label>
          <AnimatedSelection className="mobile-format-bar" label="Project format">
            {(['landscape', 'portrait', 'square'] as Resolution[]).map((r) => (
              <button
                key={r}
                aria-label={
                  r === 'landscape'
                    ? 'Landscape 16:9'
                    : r === 'portrait'
                      ? 'Portrait 9:16'
                      : 'Square 1:1'
                }
                aria-pressed={p.format === r}
                onClick={() => p.onFormat(r)}
              >
                {r === 'landscape' ? '16:9' : r === 'portrait' ? '9:16' : '1:1'}
              </button>
            ))}
          </AnimatedSelection>
        </div>
        {error && (
          <div role="alert">
            Catalog unavailable: {error} <button onClick={retry}>Retry</button>
          </div>
        )}
        <div
          className="desktop-live mobile-stage"
          onPointerDown={touchDown}
          onPointerMove={touchMove}
          onPointerUp={(e) => touches.current.delete(e.pointerId)}
          onPointerCancel={(e) => touches.current.delete(e.pointerId)}
          onClickCapture={(e) => {
            if (pinch.current.used && !(e.target as HTMLElement).closest('button'))
              e.stopPropagation();
          }}
        >
          <div
            className="viewport-scene"
            style={{
              width: `min(100%, calc(100cqh * ${ratio}))`,
              transform: 'scale(' + zoom + ')',
            }}
          >
            {p.mediaView ||
              (p.preview ? (
                <LivePreview
                  key={p.preview.id}
                  comp={p.preview}
                  onTogglePlay={p.onTogglePlay}
                  onPause={() => {
                    if (p.playing) p.onTogglePlay();
                  }}
                  overlay={resetView}
                  controls={false}
                  time={p.previewTime}
                  onFieldChange={(id, value) =>
                    p.previewBlockId && p.onChange(p.previewBlockId, id, value)
                  }
                />
              ) : (
                <div
                  className="viewport-empty"
                  style={{
                    aspectRatio: String(ratio),
                    width: '100%',
                    position: 'relative',
                  }}
                >
                  <p>Add media or a composition to the timeline</p>
                  {resetView}
                </div>
              ))}
          </div>
        </div>

        <section className="mobile-timeline">
          <div className="section-heading">
            <PlaybackSpeed speed={p.speed} onSpeed={p.onSpeed} />
            <span className="timeline-time" aria-label="Temps de lecture">
              {fmtTime(p.time)}
            </span>
          </div>
          <div
            className={
              'mobile-track mobile-layer-stack' + (layerDrag !== null ? ' dragging-layers' : '')
            }
            onTouchStart={(e) => {
              const t = e.touches[0];
              swipe.current = {
                x: t.clientX,
                y: t.clientY,
                moved: false,
                axis: '',
                lastY: t.clientY,
                lastTime: performance.now(),
                velocity: 0,
              };
              setLayerDrag(null);
              if (p.playing) p.onTogglePlay();
            }}
            onTouchMove={moveLayer}
            onTouchEnd={finishLayer}
            onTouchCancel={() => setLayerDrag(null)}
            onClickCapture={(e) => {
              if (swipe.current.moved) {
                e.stopPropagation();
                swipe.current.moved = false;
              }
            }}
          >
            <div className="mobile-playhead" aria-hidden="true" />
            <div
              ref={timeline}
              className="layer-scroll"
              aria-label="Multitrack timeline"
              tabIndex={0}
              onScroll={scrollTimeline}
              onPointerDown={(e) => {
                if (e.pointerType === 'mouse') swipe.current.moved = false;
                if (p.playing) p.onTogglePlay();
              }}
            >
              <div
                className="layer-content"
                style={{
                  width: 'calc(100% + ' + duration * pixelsPerSecond + 'px)',
                }}
              >
                {layers.map((layer, index) => (
                  <div
                    key={index}
                    className={'mobile-layer' + (index === activeLayer ? ' active' : '')}
                    style={
                      {
                        color: layer.color,
                        height: 22 + 86 * openness(index),
                        '--layer-open': openness(index),
                      } as React.CSSProperties
                    }
                  >
                    <div
                      className="layer-blocks"
                      style={{
                        left: 'calc(50% - ' + (duration * pixelsPerSecond) / 2 + 'px)',
                        width: duration * pixelsPerSecond,
                      }}
                    >
                      {layer.blocks.map((b) => (
                        <button
                          key={b.id}
                          className="layer-block"
                          tabIndex={index === activeLayer ? 0 : -1}
                          aria-pressed={p.selectedId === b.id}
                          style={{
                            left: b.startTime * pixelsPerSecond,
                            width: b.duration * pixelsPerSecond,
                          }}
                          onClick={() => {
                            clearTimeout(propertyClick.current);
                            setActiveLayer(index);
                            p.onSelect(b.id);
                            propertyClick.current = setTimeout(() => setPropertiesOpen(true), 280);
                          }}
                          onDoubleClick={() => {
                            clearTimeout(propertyClick.current);
                            setPropertiesOpen(false);
                            p.onDeleteBlock(b.id);
                          }}
                        >
                          {'track' in b && b.track === 'audio' && (
                            <AudioWaveform
                              source={b.source ?? p.sources.find((s) => s.name === b.name)}
                              offset={b.sourceOffset ?? 0}
                              duration={b.duration}
                            />
                          )}
                          <span>
                            {'linkId' in b && b.linkId ? '↔ ' : ''}
                            {'compId' in b ? library.find((c) => c.id === b.compId)?.name : b.name}
                          </span>
                          <small>{b.duration}s</small>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="layer-labels">
              {layers.map((layer, index) => (
                <div
                  key={index}
                  className={index === activeLayer ? 'active' : ''}
                  style={
                    {
                      height: 22 + 86 * openness(index),
                      '--layer-open': openness(index),
                    } as React.CSSProperties
                  }
                  onClick={() => setActiveLayer(index)}
                >
                  <span>
                    <TrackName
                      name={layer.name}
                      onRename={(name) => p.onRenameTrack(index, name)}
                    />
                  </span>
                </div>
              ))}
            </div>
          </div>
          <div className="mobile-timeline-actions">
            <PreviewPlayButton
              onPrevious={() => p.onSeek((Math.round(p.time * FPS) - 1) / FPS)}
              playing={p.playing}
              loop={p.loop}
              onToggle={p.onTogglePlay}
              onRewind={p.onRewind}
              onLoop={p.onToggleLoop}
            />
            <PlayerOptions time={p.time} duration={p.totalDuration} onSeek={p.onSeek} />
            <button
              className="add-sequence"
              aria-label="Add a clip"
              onClick={() => setAdding(true)}
            >
              +
            </button>
          </div>
        </section>
      </div>
      {propertiesOpen && p.comp && (
        <Dialog title={'Properties · ' + p.comp.name} onClose={() => setPropertiesOpen(false)}>
          <div className="mobile-fields">
            {lanePicker}
            {p.comp?.fields.map((f) => (
              <label key={p.selectedId + f.id}>
                {f.label}
                <textarea
                  aria-label={f.label}
                  maxLength={5000}
                  value={f.value}
                  onChange={(e) => p.selectedId && p.onChange(p.selectedId, f.id, e.target.value)}
                />
              </label>
            ))}
            {p.comp && p.comp.fields.length === 0 && (
              <p>No exposed fields. This template is locked.</p>
            )}
            {p.comp && (
              <button
                className="danger"
                onClick={() => {
                  setPropertiesOpen(false);
                  p.onDelete();
                }}
              >
                Remove clip
              </button>
            )}
          </div>
        </Dialog>
      )}
      {propertiesOpen && !p.comp && allBlocks.find((b) => b.id === p.selectedId) && (
        <Dialog title="Media properties" onClose={() => setPropertiesOpen(false)}>
          {lanePicker}
          <p>{allBlocks.find((b) => b.id === p.selectedId)?.duration} s</p>
          {selected && 'track' in selected && (
            <>
              <ClipEffects
                block={selected}
                onChange={(patch) => p.onMediaEffects(selected.id, patch)}
              />
              <AudioProperties
                block={selected}
                source={selected.source ?? p.sources.find((s) => s.name === selected.name)}
                onAction={(action) => p.onAudioAction(selected.id, action)}
              />
            </>
          )}{' '}
          <button
            onClick={() => {
              setPropertiesOpen(false);
              p.onDelete();
            }}
          >
            Remove clip
          </button>
        </Dialog>
      )}
      <input
        ref={mediaInput}
        type="file"
        hidden
        multiple
        accept="audio/*,video/*,image/*"
        onChange={async (e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = '';
          if (!files.length) return;
          setImporting(true);
          try {
            await p.onImportMedia(files);
            setAdding(false);
          } finally {
            setImporting(false);
          }
        }}
      />
      {adding && (
        <Dialog title="Add a clip" onClose={() => setAdding(false)}>
          <button
            className="template-choice"
            disabled={importing}
            onClick={() => mediaInput.current?.click()}
          >
            {importing ? 'Importing…' : 'Import music, video or image'}
          </button>
          {p.sources.map((source) => (
            <button
              className="template-choice"
              key={source.id}
              onClick={() => {
                p.onAddSource(source);
                setAdding(false);
              }}
            >
              {source.name}
              <small>
                {source.type === 'music' ? 'Audio' : source.type} · {source.duration?.toFixed(1)} s
              </small>
            </button>
          ))}
          {templates.length ? (
            templates.map((c) => (
              <button
                className="template-choice"
                key={c.id}
                onClick={() => {
                  p.onAdd(c);
                  setAdding(false);
                }}
              >
                {c.name}
                <small>
                  {c.folder ? c.folder + ' · ' : ''}
                  {c.duration}s · {c.fields.length} fields
                </small>
              </button>
            ))
          ) : (
            <p>No Motion templates have been assigned yet.</p>
          )}
          <p>Administrators can upload templates from Settings.</p>
        </Dialog>
      )}
    </main>
  );
}
