import { prepareVideoAssets, videoFrames, localAssetURL } from './local-assets.js';
let factoryPromise;
async function getModule() {
  factoryPromise ||= import('/cavalry/wasm-lib/CavalryWasm.js').then(module=>module.default).catch(error=>{factoryPromise=null;throw error;});
  const create=await factoryPromise;
  // ponytail: isolate GL state per live composition; at most one upcoming scene per track is preloaded.
  return create({locateFile:p=>'/cavalry/wasm-lib/'+p,print:()=>{},printErr:()=>{}});
}
const bytes = source => Uint8Array.from(atob(source), c => c.charCodeAt(0));
export async function openScene(canvas, scene) {
  const module = await getModule();
  const filename = 'scene-' + crypto.randomUUID() + '.cv';
  let source = bytes(scene.source);
  const documentSource = JSON.parse(new TextDecoder().decode(source));
  const videoRecords = prepareVideoAssets(documentSource);
  if (videoRecords.length) source = new TextEncoder().encode(JSON.stringify(documentSource));
  if (scene.format !== undefined) {
    const sizes = {landscape:{x:1920,y:1080},portrait:{x:1080,y:1920},square:{x:1080,y:1080}};
    if (!Object.hasOwn(sizes, scene.format)) throw new Error('Format non autorisé.');
    const document = JSON.parse(new TextDecoder().decode(source));
    const comp = document.nodes.find(n => n.nodeId === (scene.compositionId || document.activeComp) && n.nodeType === 'compNode');
    if (!comp) throw new Error('Composition introuvable.');
    comp.attributes.resolution = {value:sizes[scene.format],varType:'int2'};
    source = new TextEncoder().encode(JSON.stringify(document));
  }
  module.FS.writeFile(filename, source);
  let player, surface, renderCanvas, videos;
  let renderQueue = Promise.resolve(), renderRevision = 0;
  try {
    player = module.Cavalry.MakeWithPath(filename);
    if (!player) throw new Error('Fichier Cavalry illisible.');
    if (scene.compositionId) player.setActiveComp(scene.compositionId);
    const {width, height} = player.getSceneResolution();
    const fps = player.getFPS(), start = player.getStartFrame(), end = player.getEndFrame();
    if (![width,height,fps,start,end].every(Number.isFinite) || width < 2 || height < 2 || width * height > 8_294_400 || fps < 1 || fps > 60 || end < start || end-start > 18_000) throw new Error('Scène hors limites : maximum 4K, 60 images/s et 18 001 images.');
    videos = await videoFrames(module, player, videoRecords, scene);
    const missing = [];
    for (const pending of module.pendingAssets || []) {
      if (videoRecords.some(v => v.id === pending.assetId)) continue;
      const asset = (scene.assets || []).find(a => a.filename === pending.filename);
      let data;
      if (asset) data = bytes(asset.source);
      else {
        const response = await fetch(localAssetURL(pending.filename), { redirect: 'error' });
        if (!response.ok) { missing.push(pending.filename); continue; }
        data = new Uint8Array(await response.arrayBuffer());
      }
      module.FS.writeFile(pending.filename, data);
      if (pending.type === 'font') { module.loadFont(pending.filename, pending.assetId); player.replaceFontAsset(pending.filename, pending.assetId); }
      else if (pending.type === 'image') player.replaceImageAsset(pending.filename, pending.assetId);
      else if (pending.type === 'svg') player.replaceSVGAsset(pending.filename, pending.assetId);
      else if (pending.type === 'csv') player.replaceCSVAsset(pending.filename, pending.assetId);
      else missing.push(pending.filename + ' (type non pris en charge)');
    }
    if (missing.length) throw new Error('Ressources manquantes : ' + missing.join(', '));
    // Extra font files may not appear in pendingAssets but are needed by family name.
    for (const asset of scene.assets || []) if (/\.(ttf|otf|woff2?)$/i.test(asset.filename)) { module.FS.writeFile(asset.filename, bytes(asset.source)); module.loadFont(asset.filename); }
    const inputs = scene.inputs || [];
    for (const f of inputs) if (typeof player.getAttribute(f.node, 'text') !== 'string') throw new Error('Texte introuvable : ' + f.node);
    canvas.width = width; canvas.height = height;
    renderCanvas=document.createElement('canvas');renderCanvas.id='cavalry-'+crypto.randomUUID();renderCanvas.width=width;renderCanvas.height=height;renderCanvas.style.cssText='position:fixed;left:-100000px;top:0;pointer-events:none';document.body.append(renderCanvas);
    const display=canvas.getContext('2d');if(!display)throw new Error('Canvas de présentation indisponible.');
    module.specialHTMLTargets[renderCanvas.id]=renderCanvas;
    module.specialHTMLTargets['#'+renderCanvas.id]=renderCanvas;
    surface = module.makeWebGLSurface(renderCanvas.id, width, height);
    if (!surface) throw new Error('WebGL 2 est nécessaire à la lecture Cavalry.');
    // Keep a stable presentation image between Cavalry frames and while other layers render.
    const draw=()=>{player.render(surface);display.clearRect(0,0,width,height);display.drawImage(renderCanvas,0,0);};
    let picking=false, closing=false;
    const dispose=()=>{videos?.dispose();surface?.delete();player?.delete();if(renderCanvas){delete module.specialHTMLTargets[renderCanvas.id];delete module.specialHTMLTargets['#'+renderCanvas.id];renderCanvas.remove();}module.FS.unlink(filename);};
    const metadata = { width, height, fps, start, end, duration: (end-start+1)/fps };
    return {
      metadata,
      setValues(values) {
        if (!values || Object.keys(values).some(id => !inputs.some(f => f.id === id))) throw new Error('Champ non exposé.');
        for (const f of inputs) { const value = Object.hasOwn(values, f.id) ? values[f.id] : f.default; if (typeof value !== 'string' || value.length > 5000) throw new Error('Texte invalide.'); player.setAttribute(f.node, 'text', value); }
      },
      render(frame) {
        if (closing) return;
        const next = Math.max(start, Math.min(end, frame));
        if (!videoRecords.length) { player.setFrame(next); draw(); return; }
        const revision = ++renderRevision;
        const job = renderQueue.catch(() => {}).then(async () => {
          if (closing || revision !== renderRevision) return;
          player.setFrame(next);
          await videos.update(next, fps);
          if (!closing) draw();
        });
        renderQueue = job;
        return job;
      },
      // ponytail: hit testing renders once per exposed text; use native picking when the SDK offers it.
      async pickText(x,y,radius=3) {
        if(picking||closing)return null;
        picking=true;
        const cover=new Image();
        const gl=renderCanvas.getContext('webgl2');
        const size=radius*2+1;
        const read=async()=>{const frame=player.getFrame();player.setFrame(frame+0.001);player.setFrame(frame);draw();const pixels=new Uint8Array(size*size*4);gl.readPixels(Math.round(x)-radius,height-Math.round(y)-radius,size,size,gl.RGBA,gl.UNSIGNED_BYTE,pixels);return pixels;};
        let best=null,score=0;
        try {
          const original=await read();
          const rect=canvas.getBoundingClientRect();cover.src=canvas.toDataURL();
          Object.assign(cover.style,{position:'fixed',left:rect.left+'px',top:rect.top+'px',width:rect.width+'px',height:rect.height+'px',pointerEvents:'none',zIndex:'2147483646'});
          document.body.append(cover);
          for(const f of inputs){
            const opacity=player.getAttribute(f.node,'opacity');if(typeof opacity!=='number'||opacity<=0)continue;
            let pixels;
            try{player.setAttribute(f.node,'opacity',0);pixels=await read();}
            finally{player.setAttribute(f.node,'opacity',opacity);}
            const difference=pixels.reduce((sum,v,i)=>sum+Math.abs(v-original[i]),0);
            if(difference>score+20){score=difference;best=f.id;}
          }
          return best;
        }finally{player.setFrame(player.getFrame());draw();await new Promise(requestAnimationFrame);cover.remove();picking=false;if(closing)dispose();}
      },
      readText(node) { return player.getAttribute(node, 'text'); },
      dispose() { closing=true; if(videoRecords.length) void renderQueue.catch(()=>{}).then(dispose); else if(!picking) dispose(); },
    };
  } catch (e) { videos?.dispose();surface?.delete(); player?.delete(); renderCanvas?.remove(); module.FS.unlink(filename); throw e; }
}
