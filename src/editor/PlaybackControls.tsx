import { useRef, useState, type ReactNode } from 'react';
import type { TimecodeMode } from './types';
import { FPS } from './library';
import { fmtTime, parseTime } from './utils';
import I from './Icons';
function TimecodeDisplay({
  time,
  mode,
  onSeek,
  onToggleMode,
}: {
  time: number;
  mode: TimecodeMode;
  onSeek: (t: number) => void;
  onToggleMode: () => void;
}) {
  const [editing, setEditing] = useState(false),
    [draft, setDraft] = useState('');
  const cancelled = useRef(false);
  const display = mode === 'time' ? fmtTime(time) : String(Math.round(time * FPS));
  function commit() {
    setEditing(false);
    if (cancelled.current) return;
    const value = mode === 'frame' ? Number(draft) / FPS : parseTime(draft);
    if (value !== null && Number.isFinite(value)) onSeek(Math.max(0, value));
  }
  return (
    <input
      className="player-timecode"
      aria-label="Playhead position"
      title="Click to enter a position · Double-click to switch time / frames"
      value={editing ? draft : display}
      onFocus={(e) => {
        cancelled.current = false;
        setDraft(display);
        setEditing(true);
        e.currentTarget.select();
      }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onDoubleClick={(e) => {
        cancelled.current = true;
        setEditing(false);
        e.currentTarget.blur();
        onToggleMode();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') {
          cancelled.current = true;
          e.currentTarget.blur();
        }
      }}
    />
  );
}
export default function PlayControls({
  time,
  tcMode,
  playing,
  loop,
  zoom,
  totalDuration,
  onSeek,
  onToggleTcMode,
  onTogglePlay,
  onRewind,
  onToggleLoop,
  onZoomFit,
  compact = false,
  tools,
}: {
  speed: number;
  onSpeed: (speed: number) => void;
  compact?: boolean;
  tools?: ReactNode;
  time: number;
  tcMode: TimecodeMode;
  playing: boolean;
  loop: boolean;
  zoom: number;
  totalDuration: number;
  onSeek: (t: number) => void;
  onToggleTcMode: () => void;
  onTogglePlay: () => void;
  onRewind: () => void;
  onToggleLoop: () => void;
  onZoom: (z: number) => void;
  onZoomFit: () => void;
}) {
  return (
    <div
      className={
        'play-controls' +
        (compact ? ' compact-play-controls' : '') +
        (tools ? ' has-timeline-tools' : '')
      }
      aria-label="Commandes de lecture"
    >
      <div className="player-position">
        <TimecodeDisplay
          time={time}
          mode={tcMode}
          onSeek={(t) => onSeek(Math.min(totalDuration, t))}
          onToggleMode={onToggleTcMode}
        />
        {tools}
        <button
          className="player-icon"
          title="Loop"
          aria-label="Loop"
          aria-pressed={loop}
          onClick={onToggleLoop}
        >
          <I.Loop />
        </button>
      </div>
      <div className="player-transport">
        <button
          className="player-icon"
          title="Go to start"
          aria-label="Go to start"
          onClick={onRewind}
        >
          <I.Rewind />
        </button>
        <button
          className="player-icon"
          title="Previous frame"
          aria-label="Previous frame"
          onClick={() => onSeek((Math.round(time * FPS) - 1) / FPS)}
        >
          <I.PreviousFrame />
        </button>
        <button
          className="player-play"
          title={playing ? 'Pause' : 'Lire'}
          aria-label={playing ? 'Pause' : 'Lire'}
          onClick={onTogglePlay}
        >
          {playing ? <I.Pause /> : <I.Play />}
        </button>

        <PlayerOptions time={time} duration={totalDuration} onSeek={onSeek} />
      </div>
      {!compact && (
        <div className="player-zoom" aria-label="Échelle du viewport">
          <button
            className="player-percent"
            title="Fit to window"
            aria-label="Fit composition to window"
            onClick={onZoomFit}
          >
            {Math.round(zoom * 100)}%
          </button>
        </div>
      )}
    </div>
  );
}

export function PlayerOptions({
  time,
  duration,
  onSeek,
}: {
  time: number;
  duration: number;
  onSeek: (time: number) => void;
}) {
  return (
    <div className="player-extra-controls" role="group" aria-label="Navigation image par image">
      <button
        className="player-icon"
        title="Next frame"
        aria-label="Next frame"
        onClick={() => onSeek((Math.round(time * FPS) + 1) / FPS)}
      >
        <I.NextFrame />
      </button>
      <button
        className="player-icon"
        title="Go to end"
        aria-label="Go to end"
        onClick={() => onSeek(duration)}
      >
        <I.End />
      </button>
    </div>
  );
}

export function PlaybackSpeed({
  speed,
  onSpeed,
}: {
  speed: number;
  onSpeed: (speed: number) => void;
}) {
  return (
    <button
      className="playback-speed"
      aria-label="Vitesse de lecture"
      title="Changer la vitesse de lecture"
      onClick={() => onSpeed(speed === 1 ? 2 : 1)}
    >
      x{speed}
    </button>
  );
}
