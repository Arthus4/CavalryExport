/* No media cache and no fallback to the hosted server for local requests. */
const connections=new Map();
const waiting=new Map();
function configured(id){waiting.get(id)?.();waiting.delete(id);}
const privateRoute=path=>path==='/api/deployment'||/^\/api\/(projects|exports|sequences)(\/|$)/.test(path)||['/api/montage-exports','/api/account/bots','/api/hermes/studio','/api/hermes/mcp','/api/hermes/runtime'].includes(path);
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('message',event=>{
 if(!event.source?.id||new URL(event.source.url).origin!==self.location.origin)return;
 const data=event.data;
 if(data?.type!=='cavalry-connection')return;
 if(data.mode==='remote'){connections.set(event.source.id,{mode:'remote'});configured(event.source.id);event.ports[0]?.postMessage({ok:true});return;}
 if(data.mode==='hosted'){connections.set(event.source.id,{mode:'hosted'});configured(event.source.id);event.ports[0]?.postMessage({ok:true});return;}
 if(data.mode==='local'&&/^http:\/\/127\.0\.0\.1:\d+$/.test(data.url)&&/^[a-f0-9]{64}$/.test(data.token)){
  connections.set(event.source.id,{mode:'local',url:data.url,token:data.token});configured(event.source.id);event.ports[0]?.postMessage({ok:true});
 }
});
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url);
 if(url.origin!==self.location.origin||!privateRoute(url.pathname))return;
 event.respondWith((async()=>{
  if(event.clientId&&!connections.has(event.clientId)){
   const client=await self.clients.get(event.clientId);
   if(client)await new Promise(resolve=>{const timer=setTimeout(resolve,3000);waiting.set(event.clientId,()=>{clearTimeout(timer);resolve();});client.postMessage({type:'cavalry-restore'});});
  }
  const connection=connections.get(event.clientId);
  if(connection?.mode==='hosted')return url.pathname==='/api/hermes/runtime'?Response.json({error:'Connect Desktop to configure Hermes.'},{status:503}):fetch(event.request);
  if(connection?.mode==='remote'){
   const client=await self.clients.get(event.clientId);if(!client)return Response.json({error:'Reconnect Desktop.'},{status:503});
   const body=['GET','HEAD'].includes(event.request.method)?undefined:await event.request.arrayBuffer();
   return new Promise(resolve=>{
    const channel=new MessageChannel(),timer=setTimeout(()=>{channel.port1.close();resolve(Response.json({error:'Desktop did not respond.'},{status:503}));},120000);
    channel.port1.onmessage=({data})=>{clearTimeout(timer);channel.port1.close();resolve(data.error?Response.json({error:data.error},{status:503}):new Response(data.text??data.body,{status:data.status,headers:data.headers}));};
    client.postMessage({type:'cavalry-peer-fetch',path:url.pathname+url.search,method:event.request.method,headers:Object.fromEntries(event.request.headers),body},[channel.port2,...(body?[body]:[])]);
   });
  }
  if(!connection)return Response.json({error:'Reconnect the local workspace before continuing.'},{status:503});
  try{
   const headers=new Headers({Authorization:'Bearer '+connection.token});
   for(const key of ['content-type','range','if-range','x-file-name','x-media-type'])if(event.request.headers.has(key))headers.set(key,event.request.headers.get(key));
   const response=await fetch(connection.url+url.pathname+url.search,{method:event.request.method,headers,credentials:'omit',redirect:'error',cache:'no-store',body:['GET','HEAD'].includes(event.request.method)?undefined:await event.request.blob()});
   return new Response(response.body,{status:response.status,headers:response.headers});
  }catch{return Response.json({error:'Cavalry Desktop is offline. Reopen the app to access your local files.'},{status:503});}
 })());
});
