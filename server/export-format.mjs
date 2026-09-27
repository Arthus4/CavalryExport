const resolutions = ['landscape', 'portrait', 'square'];

export function outputFormat(value) {
  if (typeof value !== 'string') return null;
  const alpha = value.endsWith('-alpha');
  const resolution = alpha ? value.slice(0, -6) : value;
  return resolutions.includes(resolution) ? { resolution, alpha } : null;
}

export const outputExtension = (format) =>
  format === 'zip' ? 'zip' : outputFormat(format)?.alpha ? 'mov' : 'mp4';
