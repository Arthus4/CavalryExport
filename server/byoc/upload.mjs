import { HttpError } from './http.mjs';
// Only inert raster/media formats; HTML, SVG and executable scripts are refused.
export function mediaSignature(bytes, type) {
  const ascii = (start, end) => bytes.subarray(start, end).toString('ascii'),
    hex = bytes.subarray(0, 8).toString('hex');
  let mime;
  if (type === 'image') {
    if (hex.startsWith('89504e470d0a1a0a')) mime = 'image/png';
    else if (hex.startsWith('ffd8ff')) mime = 'image/jpeg';
    else if (['GIF87a', 'GIF89a'].includes(ascii(0, 6))) mime = 'image/gif';
    else if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') mime = 'image/webp';
    else if (ascii(0, 2) === 'BM') mime = 'image/bmp';
    else if (ascii(4, 8) === 'ftyp' && ['avif', 'avis'].includes(ascii(8, 12))) mime = 'image/avif';
  } else if (type === 'video' || type === 'music') {
    if (ascii(4, 8) === 'ftyp') mime = type === 'music' ? 'audio/mp4' : 'video/mp4';
    else if (hex.startsWith('1a45dfa3')) mime = type === 'music' ? 'audio/webm' : 'video/webm';
    else if (ascii(0, 4) === 'OggS') mime = type === 'music' ? 'audio/ogg' : 'video/ogg';
    else if (type === 'video' && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'AVI ')
      mime = 'video/x-msvideo';
    else if (type === 'music') {
      if (ascii(0, 3) === 'ID3' || (bytes[0] === 255 && (bytes[1] & 224) === 224))
        mime = 'audio/mpeg';
      else if (ascii(0, 4) === 'fLaC') mime = 'audio/flac';
      else if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WAVE') mime = 'audio/wav';
    }
  }
  if (!mime)
    throw new HttpError(
      415,
      'Unsupported media file. Use a raster image or a supported video/audio container.',
    );
  return mime;
}
