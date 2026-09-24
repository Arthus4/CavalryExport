import { useEffect, useState } from 'react';
import type { MediaBlock, Source } from './types';
import AudioWaveform from './AudioWaveform';
export default function AudioProperties({
  block,
  source,
  onAction,
}: {
  block: MediaBlock;
  source?: Source;
  onAction: (action: 'unlink' | 'remove_audio' | 'extract_audio') => void;
}) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    setUrl('');
    if (!source?.file) {
      setUrl(source?.url ?? '');
      return;
    }
    const next = URL.createObjectURL(source.file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [source?.file, source?.url]);
  if (block.track !== 'audio' && source?.type !== 'video') return null;
  return (
    <section className="audio-properties" aria-label="Clip audio">
      {block.track === 'audio' && (
        <>
          <AudioWaveform
            source={source}
            offset={block.sourceOffset ?? 0}
            duration={block.duration}
          />
          {url && (
            <audio
              key={url + block.id}
              controls
              preload="metadata"
              src={url}
              aria-label={'Preview audio: ' + block.name}
              onLoadedMetadata={(e) => {
                e.currentTarget.currentTime = block.sourceOffset ?? 0;
              }}
              onPlay={(e) => {
                const el = e.currentTarget,
                  start = block.sourceOffset ?? 0;
                if (el.currentTime < start || el.currentTime >= start + block.duration)
                  el.currentTime = start;
              }}
              onTimeUpdate={(e) => {
                const el = e.currentTarget,
                  start = block.sourceOffset ?? 0;
                if (el.currentTime >= start + block.duration) {
                  el.pause();
                  el.currentTime = start;
                }
              }}
            />
          )}
        </>
      )}
      {block.linkId && (
        <>
          <p>Video and audio are linked.</p>
          <button onClick={() => onAction('unlink')}>Unlink audio and video</button>
        </>
      )}
      {block.track !== 'audio' && !block.muted && (
        <button onClick={() => onAction('extract_audio')}>Separate audio track</button>
      )}
      {(block.track === 'audio' || block.linkId || !block.muted) && (
        <button onClick={() => onAction('remove_audio')}>Remove audio</button>
      )}
      {block.track !== 'audio' && block.muted && !block.linkId && (
        <p>Video audio is off. Detached audio remains independent.</p>
      )}
    </section>
  );
}
