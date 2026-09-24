import Dialog from '../templates/Dialog';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Composition } from '../editor/types';
import { api } from '../templates/Catalog';
type Metadata = {
  width: number;
  height: number;
  fps: number;
  start: number;
  end: number;
  duration: number;
};
type Session = {
  metadata: Metadata;
  setValues: (values: Record<string, string>) => void;
  render: (frame: number) => void | Promise<void>;
  dispose: () => void;
  pickText: (x: number, y: number, radius?: number) => Promise<string | null>;
};
declare global {
  interface Window {
    cavalrySession: Promise<{
      openScene: (canvas: HTMLCanvasElement | null, scene: unknown) => Promise<Session>;
    }>;
  }
}
export default function LivePreview({
  comp,
  time,
  controls = true,
  onFieldChange,
  overlay,
  onTogglePlay,
  onPause,
  dropTarget,
  onReady,
}: {
  onReady?: (ready: boolean) => void;
  dropTarget?: React.HTMLAttributes<HTMLDivElement>;
  comp: Composition;
  time?: number;
  controls?: boolean;
  overlay?: React.ReactNode;
  onTogglePlay?: () => void;
  onPause?: () => void;
  onFieldChange?: (id: string, value: string) => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const field = comp.fields.find((f) => f.id === editing);
  const readiness = useRef(onReady);
  readiness.current = onReady;
  const clickTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(clickTimer.current), []);
  const canvas = useRef<HTMLCanvasElement>(null),
    session = useRef<Session | null>(null);
  const values = Object.fromEntries(comp.fields.map((f) => [f.id, f.value]));
  const latest = useRef(values);
  latest.current = values;
  const requestedTime = useRef(time);
  requestedTime.current = time;
  const rendered = useRef<{ frame: number; values: string } | null>(null);
  const valuesKey = JSON.stringify(values);
  const [error, setError] = useState(''),
    [metadata, setMetadata] = useState<Metadata | null>(null),
    [frame, setFrame] = useState(0),
    [playing, setPlaying] = useState(false);
  useEffect(() => {
    let disposed = false,
      loaded: Session | undefined;
    readiness.current?.(false);
    setError('');
    setMetadata(null);
    setPlaying(false);
    setEditing(null);
    Promise.all([api(`/api/templates/${comp.id}/scene`), window.cavalrySession])
      .then(async ([scene, module]) => {
        if (disposed) return;
        loaded = await module.openScene(canvas.current, {
          ...(scene as object),
          format: comp.format,
        });
        if (disposed) {
          loaded!.dispose();
          return;
        }
        session.current = loaded!;
        loaded!.setValues(latest.current);
        const m = loaded!.metadata,
          next = Math.max(
            m.start,
            Math.min(m.end, m.start + Math.floor((requestedTime.current ?? 0) * m.fps)),
          );
        await loaded!.render(next);
        if (disposed) return;
        rendered.current = {
          frame: next,
          values: JSON.stringify(latest.current),
        };
        setFrame(next);
        setMetadata(m);
        readiness.current?.(true);
      })
      .catch((e) => {
        if (!disposed) {
          setError(e.message || 'Could not play the Cavalry scene.');
          readiness.current?.(false);
        }
      });
    return () => {
      disposed = true;
      readiness.current?.(false);
      loaded?.dispose();
      session.current = null;
      rendered.current = null;
    };
  }, [comp.id, comp.format, comp.versionDate]);
  useLayoutEffect(() => {
    const active = session.current;
    if (!active || !metadata) return;
    const next = Math.max(
      metadata.start,
      Math.min(
        metadata.end,
        time === undefined ? frame : metadata.start + Math.floor(time * metadata.fps),
      ),
    );
    try {
      const changed = rendered.current?.values !== valuesKey;
      if (changed) active.setValues(values);
      if (changed || rendered.current?.frame !== next) {
        void Promise.resolve(active.render(next)).catch((e) =>
          setError(e.message || 'Could not decode motion video.'),
        );
        rendered.current = { frame: next, values: valuesKey };
        if (controls) setFrame(next);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not play the Cavalry scene.');
    }
  }, [time, metadata, valuesKey, controls]);
  useEffect(() => {
    if (!playing || !metadata) return;
    let request = 0;
    const started = performance.now(),
      initial = frame;
    const tick = (now: number) => {
      const next = initial + Math.floor(((now - started) * metadata.fps) / 1000);
      if (next > metadata.end) {
        setPlaying(false);
        return;
      }
      void Promise.resolve(session.current?.render(next)).catch((e) =>
        setError(e.message || 'Could not decode motion video.'),
      );
      rendered.current = { frame: next, values: valuesKey };
      setFrame(next);
      request = requestAnimationFrame(tick);
    };
    request = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(request);
  }, [playing, metadata]);
  function seek(next: number) {
    setPlaying(false);
    setFrame(next);
    void Promise.resolve(session.current?.render(next)).catch((e) =>
      setError(e.message || 'Could not decode motion video.'),
    );
    rendered.current = { frame: next, values: valuesKey };
  }
  async function editText(e: React.MouseEvent<HTMLCanvasElement>) {
    if (!onFieldChange || !metadata || !session.current) return;
    const rect = e.currentTarget.getBoundingClientRect(),
      active = session.current;
    try {
      setPlaying(false);
      const picked = await active.pickText(
        ((e.clientX - rect.left) * metadata.width) / rect.width,
        ((e.clientY - rect.top) * metadata.height) / rect.height,
        Math.max(2, Math.ceil((3 * metadata.width) / rect.width)),
      );
      if (session.current === active) setEditing(picked);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not select.');
    }
  }
  return (
    <section className="live-preview" aria-label="Live Cavalry preview">
      <div
        {...dropTarget}
        className="composition-frame"
        style={{
          width:
            !controls && metadata
              ? `min(100%, calc((100cqh - 32px) * ${metadata.width / metadata.height}))`
              : '100%',
        }}
      >
        <canvas
          ref={canvas}
          onClick={() => {
            clearTimeout(clickTimer.current);
            clickTimer.current = setTimeout(() => onTogglePlay?.(), 250);
          }}
          onDoubleClick={(e) => {
            clearTimeout(clickTimer.current);
            onPause?.();
            void editText(e);
          }}
          title={
            onFieldChange
              ? 'Clic : lecture / pause · Double-clic sur un texte : modifier'
              : undefined
          }
          aria-label="Animation Cavalry"
          style={{
            aspectRatio: metadata ? `${metadata.width}/${metadata.height}` : '16/9',
          }}
        />
        {overlay}
      </div>
      {field && onFieldChange && (
        <Dialog title={'Edit: ' + field.label} onClose={() => setEditing(null)}>
          <label className="direct-text-label">
            {field.label}
            <textarea
              autoFocus
              aria-label="Viewport text"
              maxLength={5000}
              value={field.value}
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => onFieldChange(field.id, e.target.value)}
            />
          </label>
          <button className="primary" onClick={() => setEditing(null)}>
            Done
          </button>
        </Dialog>
      )}
      {!metadata && !error && <p role="status">Loading Cavalry scene…</p>}
      {error && <p role="alert">{error}</p>}
      {metadata && controls && (
        <>
          <div className="live-controls">
            <button
              onClick={() => {
                if (frame >= metadata.end) seek(metadata.start);
                setPlaying((p) => !p);
              }}
            >
              {playing ? 'Pause' : 'Lire'}
            </button>
            <button onClick={() => seek(metadata.start)}>Start</button>
            <span>
              {((frame - metadata.start) / metadata.fps).toFixed(1)} /{' '}
              {metadata.duration.toFixed(1)} s
            </span>
          </div>
          <input
            aria-label="Position dans l’animation"
            type="range"
            min={metadata.start}
            max={metadata.end}
            value={frame}
            onChange={(e) => seek(Number(e.target.value))}
          />
          <small>
            {metadata.width} × {metadata.height} · {metadata.fps} images/s
          </small>
        </>
      )}
    </section>
  );
}
