import { audioPeaks } from './audio.ts';
import type { Source } from './types';

export function detectMediaType(file: Pick<File, 'name' | 'type'>): Source['type'] | null {
  if (file.type.startsWith('image/')) return 'image';
  if (file.type.startsWith('audio/')) return 'music';
  if (file.type.startsWith('video/')) return 'video';

  const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (/^(png|jpe?g|webp|gif|avif|bmp)$/.test(extension)) return 'image';
  if (/^(mp3|wav|m4a|aac|flac|ogg|opus)$/.test(extension)) return 'music';
  if (/^(mp4|mov|webm|m4v)$/.test(extension)) return 'video';
  return null;
}

export async function importMedia(files: FileList | File[]): Promise<Source[]> {
  return Promise.all(
    Array.from(files).map(async (file) => {
      const type = detectMediaType(file);
      if (!type) throw Error('Format non reconnu : ' + file.name);
      let duration = 10;
      if (type !== 'image') {
        const url = URL.createObjectURL(file),
          media = document.createElement(type === 'music' ? 'audio' : 'video');
        try {
          duration = await new Promise<number>((resolve, reject) => {
            const timer = setTimeout(() => {
              cleanup();
              reject(Error('Lecture impossible : ' + file.name));
            }, 15000);
            const cleanup = () => {
              clearTimeout(timer);
              media.onloadedmetadata = null;
              media.onerror = null;
            };
            media.onloadedmetadata = () => {
              cleanup();
              if (Number.isFinite(media.duration) && media.duration > 0) resolve(media.duration);
              else reject(Error('Invalid duration: ' + file.name));
            };
            media.onerror = () => {
              cleanup();
              reject(Error('Codec non pris en charge : ' + file.name));
            };
            media.preload = 'metadata';
            media.src = url;
          });
        } finally {
          media.removeAttribute('src');
          media.load();
          URL.revokeObjectURL(url);
        }
      }
      const waveform = type !== 'image' && duration <= 600 ? await audioPeaks(file) : undefined;
      return {
        id: crypto.randomUUID(),
        name: file.name,
        type,
        file,
        duration,
        hasAudio: type === 'music' || waveform ? true : undefined,
        waveform,
      };
    }),
  );
}
