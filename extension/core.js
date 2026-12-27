/* Pure URL/queue utilities, shared by the worker and the queue. No network. */
(function (root) {
 'use strict';
 function pinterest(value) {
  try {
   const u = new URL(value);
   if (u.protocol !== 'https:' || !/^(?:[a-z0-9-]+\.)?pinterest\.com(?:\.br)?$/i.test(u.hostname) || u.username || u.password || u.port) return null;
   return u;
  } catch { return null; }
 }
 function pin(value) {
  const u = pinterest(value), m = u && /^\/pin\/(?:[^/]+--)?(\d{1,32})\/?$/.exec(u.pathname);
  return m ? {id:m[1],url:u.origin+'/pin/'+m[1]+'/'} : null;
 }
 function media(value) {
  try {
   const u=new URL(value);
   return u.protocol==='https:' && (u.hostname==='pinimg.com'||u.hostname.endsWith('.pinimg.com')) &&
    !u.username&&!u.password&&!u.port&&/\.mp4$/i.test(u.pathname) ? u.href : null;
  } catch { return null; }
 }
 function normalize(queue) {
  const result = [], seen = new Set();
  for (const x of Array.isArray(queue) ? queue : []) {
   const p = pin(x?.pin||x?.url);
   if (p && !seen.has(p.id) && result.length<50) {
    seen.add(p.id);result.push({id:p.id,pin:p.url,title:'Pin '+p.id});
   }
  }
  return result;
 }
 function change(queue, action, value) {
  const q=normalize(queue);
  if(action==='clear') return {queue:[],selected:false};
  const p=pin(value);
  if(!p) throw Error('Pin inválido.');
  const index=q.findIndex(x=>x.id===p.id);
  if(index>=0){q.splice(index,1);return {queue:q,selected:false}}
  if(action==='remove')return {queue:q,selected:false};
  if(q.length>=50)throw Error('Limite de 50 Pins por lote.');
  q.push({id:p.id,pin:p.url,title:'Pin '+p.id});return {queue:q,selected:true};
 }
 function extractCandidates(id,doc=globalThis.document,href=globalThis.location?.href){
      const idFor=value=>{try{const u=new URL(value,href);return u.protocol==='https:'&&/^(?:[a-z0-9-]+\.)?pinterest\.com(?:\.br)?$/i.test(u.hostname)&&!u.username&&!u.password&&!u.port?/^\/pin\/(?:[^/]+--)?(\d+)\/?$/.exec(u.pathname)?.[1]:null}catch{return null}};
      if(idFor(href)!==id)return [];
      const canonical=[...doc.querySelectorAll('link[rel="canonical"],meta[property="og:url"]')].map(e=>e.href||e.content).filter(Boolean);
      // Chrome serializes this function without its module scope.
      const read=node=>{try{return JSON.parse(node.textContent)}catch{return null}};
      const snippets=[...doc.querySelectorAll('script[data-test-id="video-snippet"][type="application/ld+json"]')]
       .map(read).filter(x=>x?.['@type']==='VideoObject'&&typeof x.contentUrl==='string');
      const state=read(doc.querySelectorAll('script#__PWS_INITIAL_PROPS__[type="application/json"]')[0]);
      const selected=state?.initialReduxState?.pins?.[id];
      const direct=selected?.id===id?Object.values(selected.videos?.video_list||{})
       .map(v=>v?.url).filter(url=>typeof url==='string'&&/\.mp4(?:[?#]|$)/i.test(url)):[];
      if(canonical.some(value=>idFor(value)!==id)){
       // A repin can point at the original. Require independent exact media agreement.
       const original=idFor(canonical[0]);
       if(!original||canonical.some(value=>idFor(value)!==original)||snippets.length!==1)return [];
       const video=snippets[0];
       return idFor(video['@id'])===original&&direct.includes(video.contentUrl)?[video.contentUrl]:[];
      }
      const declared=snippets.filter(x=>idFor(x['@id'])===id).map(x=>x.contentUrl);
      if(declared.length)return declared;
      if(direct.length)return direct;
      // Page-level MP4 metadata is accepted only when the canonical identity agrees.
      const meta=canonical.length?[...doc.querySelectorAll('meta[property="og:video"],meta[property="og:video:url"],meta[property="og:video:secure_url"]')].map(m=>m.content):[];
      const attached=[];
      for(const video of doc.querySelectorAll('video')){
       for(let n=video,depth=0;n&&depth<7&&!['MAIN','BODY','HTML'].includes(n.tagName);n=n.parentElement,depth++){
        const ids=new Set([...n.querySelectorAll('a[href*="/pin/"]'),...(n.matches('a[href*="/pin/"]')?[n]:[])].map(a=>idFor(a.href)).filter(Boolean));
        if(ids.size>1)break;
        if(ids.size===1){
         if(ids.has(id))attached.push(video);
         break;
        }
       }
      }
      // Multiple different videos are ambiguous: fail closed, rather than importing a recommendation.
      const videos=[...new Set(attached)];
      return [...meta,...(videos.length===1?[videos[0].currentSrc,videos[0].src,...[...videos[0].querySelectorAll('source')].map(s=>s.src)]:[])].filter(Boolean);
 }
 const api={pinterest,pin,media,normalize,change,extractCandidates};
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.PinStudioCore=api;
})(globalThis);

