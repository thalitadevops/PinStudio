import test from 'node:test';
import assert from 'node:assert/strict';
import {clean,loadProjects,appendVideos} from '../frontend/src/project.mjs';
test('music selection survives project reload and rejects inverted times',()=>{
 const project=clean({soundtrack:'b'.repeat(32),musicRange:[5000,15500]});
 assert.deepEqual(loadProjects(JSON.stringify({projects:[project]})).projects[0].musicRange,[5000,15500]);
 assert.equal(clean({musicRange:[4000,3000]}).musicRange,null);
});
test('append whole videos in order, preserve edits and persist long timelines',()=>{
 const videos=Array.from({length:35},(_,i)=>({id:i.toString(16).padStart(32,'0'),duration_ms:47000}));
 const edit={id:'cut',asset_id:videos[3].id,start_ms:200,end_ms:700};
 const next=appendVideos([edit],videos);
 assert.equal(next[0],edit);
 assert.deepEqual(next.slice(1).map(c=>c.asset_id),videos.filter((_,i)=>i!==3).map(v=>v.id));
 assert.ok(next.slice(1).every(c=>c.start_ms===0&&c.end_ms===47000));
 assert.deepEqual(clean({clips:next}).clips,next);
 assert.equal(appendVideos(next,videos),next);
 assert.throws(()=>appendVideos(next,[{id:'f'.repeat(32),duration_ms:300000}]));
 assert.throws(()=>appendVideos([],Array.from({length:81},(_,i)=>({id:String(i),duration_ms:1000}))));
});
test('corrupt localStorage never crashes the editor',()=>{
 for(const raw of ['{broken','null','[]','{"projects":[null,1]}']){
  const p=loadProjects(raw);assert.equal(p.projects.length,1);assert.equal(p.active,p.projects[0].id);assert.deepEqual(p.projects[0].clips,[]);
 }
});
test('saved cuts and projects are validated and deduplicated',()=>{
 const id='a'.repeat(32),clip={id:'one',asset_id:id,start_ms:100,end_ms:500};
 const p=clean({id:'project',clips:[clip,clip,{...clip,id:'bad',asset_id:'../../oops'}],format:'bad',volume:999});
 assert.deepEqual(p.clips,[clip]);assert.equal(p.format,'vertical');assert.equal(p.volume,70);
 const loaded=loadProjects(JSON.stringify({projects:[p,p],active:'missing'}));
 assert.equal(loaded.projects.length,1);assert.equal(loaded.active,'project');
});
import {trimClip} from '../frontend/src/project.mjs';
test('thumbnail trims preserve source, project limits and minimum duration',()=>{
 const c={id:'x',asset_id:'a'.repeat(32),start_ms:0,end_ms:10000};
 const cut=trimClip(trimClip(c,'start',2000,10000,10000),'end',4500,10000,10000);
 assert.equal(cut.end_ms-cut.start_ms,2500);
 assert.equal(c.end_ms,10000);
 assert.equal(trimClip(cut,'start',5000,10000,10000).start_ms,4400);
 assert.equal(trimClip(cut,'end',12000,10000,10000).end_ms,10000);
 assert.equal(trimClip(cut,'end',12000,10000,3000).end_ms,5000);
 assert.equal(trimClip(cut,'start',0,10000,3000).start_ms,1500);
 assert.deepEqual(clean({clips:[cut]}).clips,[cut]);
});
test('old projects use music alone and saved explicit mixes survive reload',()=>{
 const reload=p=>loadProjects(JSON.stringify({projects:[p]})).projects[0];
 const old={soundtrack:'a'.repeat(32),original:true,volume:0};
 const fixed=reload(old);
 assert.equal(fixed.original,false);
 assert.equal(fixed.volume,70);
 assert.equal(reload({...fixed,original:true}).original,true);
 assert.equal(reload({...fixed,volume:0}).volume,0);
 assert.equal(reload({...old,soundtrack:''}).original,true);
});
