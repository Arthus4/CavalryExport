import I from '../editor/Icons';
export default function PreviewPlayButton({
  playing,
  loop,
  onToggle,
  onRewind,
  onLoop,
  onPrevious,
}: {
  playing: boolean;
  loop: boolean;
  onToggle: () => void;
  onRewind: () => void;
  onLoop: () => void;
  onPrevious?: () => void;
}) {
  return (
    <div
      className="preview-transport"
      role="group"
      aria-label="Video playback"
      onClick={(e) => e.stopPropagation()}
    >
      <button aria-label="Go to video start" title="Go to start" onClick={onRewind}>
        <I.Rewind />
      </button>
      {onPrevious && (
        <button title="Previous frame" aria-label="Previous frame" onClick={onPrevious}>
          <I.PreviousFrame />
        </button>
      )}
      <button
        className="preview-play"
        data-playing={playing}
        aria-label={playing ? 'Pause video' : 'Play video'}
        title={playing ? 'Pause' : 'Playback'}
        onClick={onToggle}
      >
        {playing ? <I.Pause /> : <I.Play />}
      </button>
      <button aria-label="Loop video" title="Loop" aria-pressed={loop} onClick={onLoop}>
        <I.Loop />
      </button>
    </div>
  );
}
