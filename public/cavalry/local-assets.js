const videoExtension = /\.(mp4|mov|webm|m4v|avi)$/i;
export const localAssetURL = filename => '/api/projects/motion-assets/' + encodeURIComponent(filename);

// The WASM API accepts image assets, not video decoders. Keep the original
// shader/transform graph and supply its decoded video frame as an image.
export function prepareVideoAssets(document) {
  const videos = [];
  for (const asset of document.assets || []) {
    if (asset.type !== 'file' || asset.data?.assetType === 2) continue;
    const filename = String(asset.data?.filePath || '').split(/[\\/]/).at(-1);
    if (!videoExtension.test(filename)) continue;
    const image = 'video-' + videos.length + '.png';
    const shader = document.connections?.find(c => c.from === asset.nodeId + '.id' && c.to.endsWith('.image'))?.to.split('.')[0];
    videos.push({ id: asset.nodeId, filename, image, shader });
    asset.data = { ...asset.data, filePath: image };
    delete asset.data.assetType;
  }
  return videos;
}

function waitFor(video, event, action) {
  return new Promise((resolve, reject) => {
    const cleanup = () => { clearTimeout(timer); video.removeEventListener(event, ready); video.removeEventListener('error', failed); };
    const ready = () => { cleanup(); resolve(); };
    const failed = () => { cleanup(); reject(Error('Video could not be decoded. Use an MP4/H.264 or WebM file.')); };
    const timer = setTimeout(failed, 15000);
    video.addEventListener(event, ready, { once: true });
    video.addEventListener('error', failed, { once: true });
    action();
  });
}

export async function videoFrames(module, player, records, { inspection = false } = {}) {
  const loaded = [];
  const dispose = () => {
    for (const item of loaded) {
      item.video?.pause();
      item.video?.removeAttribute('src');
      item.video?.load();
    }
  };
  const paint = item => {
    if (item.video) item.context.drawImage(item.video, 0, 0);
    const bytes = Uint8Array.from(atob(item.canvas.toDataURL('image/png').split(',')[1]), c => c.charCodeAt(0));
    module.FS.writeFile(item.image, bytes);
    player.replaceImageAsset(item.image, item.id);
  };
  try {
    for (const record of records) {
      const canvas = document.createElement('canvas'), item = { ...record, canvas, context: canvas.getContext('2d'), last: -1 };
      loaded.push(item);
      if (!inspection) {
        item.video = document.createElement('video');
        item.video.muted = true;
        item.video.preload = 'auto';
        try {
          await waitFor(item.video, 'loadeddata', () => { item.video.src = localAssetURL(record.filename); });
        } catch { throw Error('Place “' + record.filename + '” in the companion’s Template folder, using MP4/H.264 or WebM.'); }
        if (!Number.isFinite(item.video.duration) || item.video.videoWidth * item.video.videoHeight > 8_294_400) throw Error('Motion video exceeds the player limits.');
        canvas.width = item.video.videoWidth; canvas.height = item.video.videoHeight;
      } else { canvas.width = 2; canvas.height = 2; }
      paint(item);
    }
    return {
      dispose,
      async update(frame, fps) {
        for (const item of loaded) {
          if (!item.video) continue;
          const shaderTime = item.shader ? player.getAttribute(item.shader, 'time') : frame;
          const shaderFps = item.shader ? player.getAttribute(item.shader, 'fps') : fps;
          const time = Math.max(0, Math.min(item.video.duration - 0.001, (Number.isFinite(shaderTime) ? shaderTime : frame) / (shaderFps > 0 ? shaderFps : fps)));
          if (Math.abs(time - item.last) < 0.00001) continue;
          if (Math.abs(item.video.currentTime - time) > 0.00001)
            await waitFor(item.video, 'seeked', () => { item.video.currentTime = time; });
          paint(item); item.last = time;
        }
      },
    };
  } catch (error) { dispose(); throw error; }
}
