import React,{useRef,useState} from 'react';
import ClipPreview from './ClipPreview.jsx';
import {trimClip} from './project.mjs';
const sec=n=>(n/1000).toFixed(3);
export default function TrimClip({c,a,i,busy,room,choose,stop,save,live,liveFrame,preview}){
 const drag=useRef(null),box=useRef(null);
 const [draft,setDraft]=useState(null);
 const d=draft||c,len=c.end_ms-c.start_ms,disabled=busy||!a;
 function begin(e,edge){
  if(disabled||!e.isPrimary||e.button!==0||drag.current)return;
  e.preventDefault();stop();
  const card=box.current.closest('.clip');
  e.currentTarget.setPointerCapture(e.pointerId);
  card.draggable=false;
  drag.current={edge,x:e.clientX,width:box.current.clientWidth-32,card,next:c};
  setDraft(c);
 }
 function move(e){
  const g=drag.current;
  if(!g||disabled)return;
  const delta=(e.clientX-g.x)*len/g.width;
  g.next=trimClip(c,g.edge,c[g.edge+'_ms']+delta,a.duration_ms,room);
  setDraft(g.next);
 }
 function end(commit){
  const g=drag.current;
  if(!g)return;
  drag.current=null;g.card.draggable=!busy;setDraft(null);
  if(commit&&!disabled&&(g.next.start_ms!==c.start_ms||g.next.end_ms!==c.end_ms))save(g.next);
 }
 function grip(edge){
  const left=edge==='start',value=d[edge+'_ms'];
  const low=left?Math.max(0,c.end_ms-room):c.start_ms+100;
  const high=left?c.end_ms-100:Math.min(a?.duration_ms||c.end_ms,c.start_ms+room);
  const label=left?'Ajustar início':'Ajustar fim';
  const offset=Math.max(0,left?d.start_ms-c.start_ms:c.end_ms-d.end_ms)/len;
  return <button className="trimGrip" disabled={disabled} role="slider" title={label+' · Arraste ou use as setas'}
   aria-label={label+' do corte '+(i+1)} aria-valuemin={low} aria-valuemax={high} aria-valuenow={value} aria-valuetext={sec(value)+' segundos'}
   style={{[left?'left':'right']:'calc('+offset*100+'% - '+offset*32+'px)'}}
   onPointerDown={e=>begin(e,edge)} onPointerMove={move} onPointerUp={()=>end(true)}
   onLostPointerCapture={()=>end(false)} onPointerCancel={()=>end(false)}
   onKeyDown={e=>{
    const step=e.shiftKey?1000:100;
    const target={ArrowLeft:value-step,ArrowRight:value+step,Home:low,End:high}[e.key];
    if(target===undefined||drag.current)return;
    e.preventDefault();save(trimClip(c,edge,target,a.duration_ms,room));
   }}>Ⅱ</button>
 }
 return <div ref={box} className="trimBox">
  <button className="clipName" disabled={disabled} onClick={()=>choose(a,c)}>
   <ClipPreview clip={c}/>
   <b>{i+1}. {a?.name||'Arquivo ausente'}</b>
   <small>{sec(d.start_ms)} → {sec(d.end_ms)} s</small>
  </button>
  {live&&<canvas className="liveCut" ref={liveFrame} width="400" height="220" aria-hidden="true"/>}
  <button type="button" className="playCut" disabled={disabled} onClick={preview} title={live?'Parar trecho':'Ver apenas este trecho'} aria-label={(live?'Parar trecho ':'Ver trecho ')+(i+1)}>{live?'■':'▶'}</button>
  <span className="trimTime">{sec(d.end_ms-d.start_ms)} s</span>
  {grip('start')}{grip('end')}
 </div>
}
