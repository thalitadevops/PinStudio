import test from 'node:test';
import assert from 'node:assert/strict';
import {detectPeaks,montage} from '../frontend/src/ritmo.mjs';
const videos=[{id:'a',duration_ms:2800},{id:'b',duration_ms:1500}];
test('onsets, spacing and silence',()=>{
 const pcm=new Float32Array(32000);
 assert.deepEqual(detectPeaks(pcm,8000),[]);
 for(const i of [1000,1500,2000,3000])pcm.fill(.8,i*8,i*8+160);
 assert.deepEqual(detectPeaks(pcm,8000,500),[1000,1500,2000,3000]);
 assert.deepEqual(detectPeaks(pcm,8000,1000),[1000,2000,3000]);
});
test('cuts follow peaks in batch order',()=>{
 const cuts=montage(videos,[1100,2100],3400);
 assert.deepEqual(cuts.map(c=>[c.asset_id,c.start_ms,c.end_ms]),[['a',0,1100],['b',0,1000],['a',1100,2400]]);
});
test('short files, long gaps and clip limit',()=>{
 for(const t of [150,500,1501,1510,2600,30000,600000]){
  const cuts=montage(videos,[],t);
  assert.ok(cuts.length<=80);
  for(const c of cuts){
   assert.ok(c.end_ms<=videos.find(v=>v.id===c.asset_id).duration_ms);
   assert.ok(c.end_ms-c.start_ms>=100);
  }
  if(t<600000)assert.equal(cuts.reduce((n,c)=>n+c.end_ms-c.start_ms,0),t);
 }
});
