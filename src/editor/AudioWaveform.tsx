import { useEffect, useRef, useState } from 'react';
import type { Source } from './types';
import { audioPeaks } from './audio';
export default function AudioWaveform({
  source,
  offset = 0,
  duration,
}: {
  source?: Source;
  offset?: number;
  duration: number;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(288);
  const [decoded, setDecoded] = useState<number[] | undefined>();
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!host.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(host.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    let active = true;
    setDecoded(undefined);
    const decode =
      source?.file &&
      (!source.waveform || source.waveform.length <= 512) &&
      (source.duration ?? 0) <= 600;
    setLoading(!!decode);
    if (decode && source?.file)
      void audioPeaks(source.file).then((peaks) => {
        if (active) {
          setDecoded(peaks);
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [source?.file, source?.waveform, source?.duration]);
  const peaks = decoded ?? source?.waveform;
  const total = source?.duration ?? duration;
  const bars = Math.max(1, Math.min(2048, Math.ceil(width / 2)));
  const path =
    peaks && total > 0
      ? Array.from({ length: bars }, (_, i) => {
          const from = Math.max(
            0,
            Math.floor(((offset + (i * duration) / bars) / total) * peaks.length),
          );
          const to = Math.min(
            peaks.length,
            Math.max(
              from + 1,
              Math.ceil(((offset + ((i + 1) * duration) / bars) / total) * peaks.length),
            ),
          );
          const peak = from < peaks.length ? Math.max(0, ...peaks.slice(from, to)) : 0;
          const height = Math.min(1, peak) * 14;
          return 'M' + (i + 0.5) + ' ' + (16 - height) + 'V' + (16 + height);
        }).join(' ')
      : '';
  return (
    <div ref={host} className="audio-waveform">
      {peaks ? (
        <svg
          width="100%"
          height="100%"
          viewBox={'0 0 ' + bars + ' 32'}
          preserveAspectRatio="none"
          role="img"
          aria-label="Audio waveform"
        >
          <path d={path} stroke="currentColor" strokeWidth=".75" />
        </svg>
      ) : (
        <span className="audio-waveform-unavailable">
          {loading ? 'Analyzing audio…' : 'Waveform unavailable'}
        </span>
      )}
    </div>
  );
}
