import test from 'node:test';
import assert from 'node:assert/strict';
import {clean,loadProjects} from '../frontend/src/project.mjs';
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
