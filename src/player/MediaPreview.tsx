import { useEffect, useRef, useState } from 'react';
import type { Source } from '../editor/types';
export default function MediaPreview({
  source,
  time,
  playing,
  speed,
  onToggle,
  onReady,
  audioOnly = false,
  muted = false,
  volume = 1,
}: {
  source?: Source;
  time: number;
  playing: boolean;
  speed: number;
  onToggle?: () => void;
  onReady?: (ready: boolean) => void;
  audioOnly?: boolean;
  muted?: boolean;
  volume?: number;
}) {
  useEffect(() => {
    if (media.current) media.current.volume = Math.max(0, Math.min(1, volume));
  }, [volume, source]);
  const readiness = useRef(onReady);
  readiness.current = onReady;
  const [url, setUrl] = useState(''),
    [error, setError] = useState('');
  const media = useRef<HTMLVideoElement | HTMLAudioElement | null>(null);
  const latest = useRef({ time, playing, speed });
  latest.current = { time, playing, speed };
  useEffect(() => {
    readiness.current?.(false);
    setError('');
    setUrl('');
    if (!source?.file) {
      if (source?.url) setUrl(source.url);
      return;
    }
    const next = URL.createObjectURL(source.file);
    setUrl(next);
    return () => {
      readiness.current?.(false);
      media.current?.pause();
      URL.revokeObjectURL(next);
    };
  }, [source?.file, source?.url]);
  const sync = () => {
    const el = media.current;
    if (!el || !el.readyState) return;
    const p = latest.current,
      target = Math.max(
        0,
        Math.min(p.time, Number.isFinite(el.duration) ? Math.max(0, el.duration - 0.001) : p.time),
      );
    if (Math.abs(el.currentTime - target) > (p.playing ? 0.25 : 0.015) && !el.seeking)
      el.currentTime = target;
    el.playbackRate = p.speed;
    el.volume = Math.max(0, Math.min(1, volume));
  };
  const start = () => {
    sync();
    if (latest.current.playing)
      void media.current?.play().catch((e) => {
        if (e.name !== 'AbortError') setError('Playback blocked. Click Play again.');
      });
  };
  useEffect(() => {
    sync();
  }, [time, speed]);
  useEffect(() => {
    if (playing) start();
    else media.current?.pause();
  }, [playing, url]);
  if (!source?.file && !source?.url)
    return <p role="status">Import this media again to relink its file.</p>;
  const shared = {
    src: url || undefined,
    preload: 'auto',
    onLoadedMetadata: sync,
    onCanPlay: () => {
      readiness.current?.(true);
      start();
    },
    onError: () => setError('This browser cannot play this media.'),
  };
  return (
    <div className={audioOnly ? 'media-audio' : 'media-preview'}>
      {source.type === 'image' ? (
        <img
          onLoad={() => readiness.current?.(true)}
          src={url || undefined}
          alt={source.name}
          draggable={false}
          onClick={onToggle}
          onError={() => setError('Could not load the image.')}
        />
      ) : audioOnly || source.type === 'music' ? (
        <audio
          ref={(el) => {
            media.current = el;
          }}
          {...shared}
        />
      ) : (
        <video
          ref={(el) => {
            media.current = el;
          }}
          {...shared}
          muted={muted}
          playsInline
          onClick={onToggle}
          aria-label={'Video : ' + source.name}
        />
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
