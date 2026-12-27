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
test('only the extension queue gets a one-use ticket, never the editor token',async()=>{
 const vm=require('node:vm'),fs=require('node:fs');
 let listener;
 const id='a'.repeat(32),base='chrome-extension://'+id+'/';
 const context={
  document:{documentElement:{dataset:{}},addEventListener(){}},
  location:{origin:'http://127.0.0.1:8765'}, AbortSignal,
  chrome:{runtime:{id,getURL:p=>base+p,onMessage:{addListener:f=>listener=f}}},
  fetch:async(path,options)=>{
   if(path==='/api/session')return {ok:true,json:async()=>({token:'ui-only'})};
   assert.equal(path,'/api/pair-ticket');
   assert.equal(options.headers['X-PinStudio-Token'],'ui-only');
   assert.equal(options.headers['X-PinStudio-Extension'],id);
   return {ok:true,json:async()=>({ticket:'one-use'})};
  }
 };
 vm.runInNewContext(fs.readFileSync(require.resolve('../extension/editor.js'),'utf8'),context);
 const m={type:'pair-ticket'};
 assert.equal(listener(m,{id,url:'https://www.pinterest.com/'},assert.fail),undefined);
 assert.equal(listener(m,{id:'b'.repeat(32),url:base+'queue.html'},assert.fail),undefined);
 const result=await new Promise(reply=>listener(m,{id,url:base+'queue.html?editor=1'},reply));
 assert.equal(result.ticket,'one-use');
 assert.equal(result.token,undefined);
});
