const test=require('node:test'),assert=require('node:assert/strict'),C=require('../extension/core.js');
test('Pin ID is canonical across Pinterest domains and tracking',()=>{
 const a=C.pin('https://br.pinterest.com/pin/123/?utm_source=test'),b=C.pin('https://www.pinterest.com.br/pin/123/');
 assert.equal(a.id,b.id);assert.equal(a.url,'https://br.pinterest.com/pin/123/');
 let q=C.change([],'toggle',a.url);assert.equal(q.queue.length,1);assert.equal(C.change(q.queue,'toggle',b.url).queue.length,0);
});
test('URL restrictions fail closed',()=>{
 for(const url of ['http://www.pinterest.com/pin/1','https://pinterest.com.evil.invalid/pin/1','https://user@pinterest.com/pin/1','https://pinterest.com:444/pin/1','https://pinterest.com/pin/1/other','https://127.0.0.1/pin/1'])assert.equal(C.pin(url),null,url);
 for(const url of ['https://pinimg.com.evil.invalid/a.mp4','https://pinimg.com:444/a.mp4','https://user@pinimg.com/a.mp4','http://pinimg.com/a.mp4','https://pinimg.com/a.m3u8','blob:https://pinimg.com/a.mp4'])assert.equal(C.media(url),null,url);
 assert.equal(C.media('https://v1.pinimg.com/a.mp4?token=fictitious'),'https://v1.pinimg.com/a.mp4?token=fictitious');
});
test('queue normalization deduplicates, removes stale media and respects cap',()=>{
 let q=C.normalize([{pin:'https://www.pinterest.com/pin/1',media:'https://v1.pinimg.com/a.mp4'},{pin:'https://br.pinterest.com/pin/1/'},{pin:'https://evil.invalid/pin/1'}]);
 assert.equal(q.length,1);assert.equal(q[0].media,undefined);
 assert.equal(C.change(q,'remove','https://www.pinterest.com/pin/2').queue.length,1);
 assert.equal(C.change(q,'clear').queue.length,0);
 q=Array.from({length:50},(_,i)=>({pin:'https://www.pinterest.com/pin/'+i}));
 assert.throws(()=>C.change(q,'toggle','https://www.pinterest.com/pin/51'),/Limite/);
});
test('page extraction rejects mismatched canonical and unassociated recommendations',()=>{
 const target='https://www.pinterest.com/pin/123/';
 const wrong='https://www.pinterest.com/pin/999/';
 const src='https://v1.pinimg.com/selected.mp4',rec='https://v1.pinimg.com/recommendation.mp4';
 function element(tagName,links=[],parentElement=null,media=''){
  return {tagName,href:'',parentElement,currentSrc:media,src:media,matches:()=>false,querySelectorAll:s=>s==='source'?[]:links.map(href=>({href}))};
 }
 const primary=element('DIV',[target]),other=element('DIV',[wrong]);
 const v=element('VIDEO',[],primary,src),r=element('VIDEO',[],other,rec);
 function doc(canonical,meta,vids){return {querySelectorAll:s=>s.startsWith('link')?canonical.map(href=>({href})):s.startsWith('meta')?meta.map(content=>({content})):s==='video'?vids:[]}}
 assert.deepEqual([...new Set(C.extractCandidates('123',doc([target],[],[v,r]),target))],[src]);
 assert.deepEqual(C.extractCandidates('123',doc([wrong],[rec],[v]),target),[]);
 assert.deepEqual(C.extractCandidates('123',doc([target],[],[r]),target),[]);
 assert.deepEqual([...new Set(C.extractCandidates('123',doc([target],[src],[v,r]),target))],[src]);
 assert.deepEqual(C.extractCandidates('123',doc([target],[src],[v]),wrong),[]);
});
test('descriptive Pin links and exact VideoObject identity',()=>{
 const url='https://br.pinterest.com/pin/123/',slug='https://www.pinterest.com/pin/example-video--123/';
 const src='https://v1.pinimg.com/selected.mp4',other='https://v1.pinimg.com/other.mp4';
 assert.equal(C.pin(slug).id,'123');
 function page(canonical,videoId,media){
  const snippet={'@type':'VideoObject','@id':videoId,contentUrl:src};
  const state={initialReduxState:{pins:{123:{id:'123',videos:{video_list:{V_720P:{url:media}}}}}}};
  return {querySelectorAll:s=>s.startsWith('link')?[{href:canonical}]:s.startsWith('script')?[{textContent:JSON.stringify(s.includes('video-snippet')?snippet:state)}]:[]};
 }
 const original=slug.replace('123','999');
 assert.deepEqual(C.extractCandidates('123',page(slug,slug),url),[src]);
 assert.deepEqual(C.extractCandidates('123',page(original,original,src),url),[src]);
 assert.deepEqual(C.extractCandidates('123',page(original,original,other),url),[]);
 assert.deepEqual(C.extractCandidates('123',page(slug,original),url),[]);
});
test('queue connects even without a preloaded editor script',async()=>{
 const vm=require('node:vm'),fs=require('node:fs');
 const src=fs.readFileSync(require.resolve('../extension/queue.js'),'utf8');
 const code=src.slice(src.indexOf('async function issueTicket'),src.indexOf('function busy'));
 const id='a'.repeat(32),LOCAL='http://127.0.0.1:8765';
 let opened=0, tabs=[],calls=0;
 const ctx={AbortSignal,LOCAL,location:new URL(LOCAL),chrome:{runtime:{id},tabs:{
  query:async()=>tabs,
  create:async options=>{opened++;assert.equal(options.url,LOCAL+'/');return {id:12}},
  get:async n=>({id:n,status:'complete',url:LOCAL+'/'})
 },scripting:{executeScript:async ({target,func,world})=>{
  assert.equal(target.tabId,12);assert.equal(world,'ISOLATED');return [{result:await func()}];
 }}},fetch:async(path,options)=>{
  calls++;
  if(path==='/api/session')return {ok:true,json:async()=>({token:'ui-only'})};
  assert.equal(path,'/api/pair-ticket');
  assert.equal(options.headers['X-PinStudio-Token'],'ui-only');
  assert.equal(options.headers['X-PinStudio-Extension'],id);
  return {ok:true,json:async()=>({ticket:'one-use'})};
 }};
 vm.runInNewContext(code,ctx);
 const signal=new AbortController().signal;
 assert.equal(await ctx.editorTicket(signal),'one-use');
 tabs=[{id:12,url:LOCAL+'/?from=chrome'}];
 assert.equal(await ctx.editorTicket(signal),'one-use');
 assert.equal(opened,1);
 ctx.location=new URL('https://www.pinterest.com/');
 assert.equal((await ctx.issueTicket()).error,'page');
 assert.equal(calls,4);
});
test('clicking Import pairs, downloads and uploads without a manual token',async()=>{
 const vm=require('node:vm'),fs=require('node:fs');
 const src=fs.readFileSync(require.resolve('../extension/queue.js'),'utf8');
 const pin={pin:'https://br.pinterest.com/pin/123/'},events=[];
 const ui={};
 function element(){return {append(){},replaceChildren(){},checked:true}}
 const ctx={
  document:{getElementById:id=>ui[id]??=element(),createElement:element},
  navigator:{locks:{request:async(name,options,run)=>run({})}},
  PinStudioCore:C,AbortController,AbortSignal,URLSearchParams,Blob,DOMException,
  setTimeout:fn=>queueMicrotask(fn),clearTimeout(){},location:{search:''},
  chrome:{runtime:{sendMessage:async()=>({queue:[pin]})},storage:{onChanged:{addListener(){}}},
   permissions:{request:async()=>true,contains:async()=>true,remove:async()=>true},
   tabs:{query:async()=>[{id:1,url:'http://127.0.0.1:8765/'}],create:async()=>({id:2}),
    get:async id=>({status:'complete',url:id===1?'http://127.0.0.1:8765/':pin.pin}),remove:async()=>{}},
   scripting:{executeScript:async({target})=>[{result:target.tabId===1?{ticket:'once'}:['https://v1.pinimg.com/example.mp4']}]}
  },
  fetch:async(url,options)=>{
   events.push(new URL(url).pathname);
   if(url.endsWith('/api/pair')){
    assert.equal(options.headers['X-PinStudio-Token'],'once');
    return Response.json({token:'video-only'});
   }
   if(url.endsWith('example.mp4')){
    assert.equal(options.credentials,'omit');assert.equal(options.headers,undefined);
    return new Response('test',{headers:{'Content-Type':'video/mp4'}});
   }
   assert.equal(options.headers['X-PinStudio-Token'],'video-only');
   assert.equal(await options.body.text(),'test');
   return Response.json({id:'ok'});
  }
 };
 vm.runInNewContext(src,ctx);
 await ctx.load();
 await ui.import.onclick();
 assert.deepEqual(events,['/api/pair','/example.mp4','/api/import'],ui.status.textContent);
 assert.match(ui.status.textContent,/1 de 1/);
});
