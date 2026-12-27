import React,{useEffect,useRef,useState} from 'react';
const fmt=n=>Math.floor(n/60000)+':'+((n%60000)/1000).toFixed(3).padStart(6,'0');
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export default function MusicRange({track,range,change,busy,listen,listening,audio}){
 const d=track.duration_ms, min=Math.min(d,100);
 const [a,b]=range||[0,d], drag=useRef(), cursor=useRef();
 const [wave,setWave]=useState('');
 useEffect(()=>{
  const abort=new AbortController();
  (async()=>{
   const r=await fetch('/media/'+track.id,{signal:abort.signal});
   if(!r.ok)throw Error();
   const buf=await new OfflineAudioContext(1,1,8000).decodeAudioData(await r.arrayBuffer());
   const x=buf.getChannelData(0), bars=[];
   for(let i=0;i<640;i++){
    let peak=0;
    for(let j=Math.floor(i*x.length/640);j<(i+1)*x.length/640;j++)peak=Math.max(peak,Math.abs(x[j]));
    bars.push(peak);
   }
   const scale=29/Math.max(.001,...bars);
   if(!abort.signal.aborted)setWave(bars.map((v,i)=>'M'+i+' '+(31-v*scale)+'v'+(2+v*scale*2)).join(''));
  })().catch(()=>{if(!abort.signal.aborted)setWave('error')});
  return ()=>abort.abort();
 },[track.id]);
 useEffect(()=>{
  const el=audio.current;
  const update=()=>{cursor.current.style.left=clamp(el.currentTime*1000/d,0,1)*100+'%';cursor.current.hidden=el.paused};
  const events=['timeupdate','play','pause','seeked'];
  events.forEach(e=>el.addEventListener(e,update));
  return ()=>events.forEach(e=>el.removeEventListener(e,update));
 },[audio,d]);
 function set(x,y){if(!busy)change(x===0&&y===d?null:[x,y])}
 function point(e){
  const box=e.currentTarget.getBoundingClientRect();
  return clamp(Math.round((e.clientX-box.left)*d/box.width),0,d);
 }
 function move(e){
  const g=drag.current;
  if(!g||busy)return;
  const x=point(e);
  if(g.mode==='start')set(Math.min(x,g.b-min),g.b);
  else if(g.mode==='end')set(g.a,Math.max(x,g.a+min));
  else if(g.mode==='slide'){
   const from=clamp(g.a+x-g.x,0,d-(g.b-g.a));set(from,from+g.b-g.a);
  }else if(Math.abs(x-g.x)>=min)set(Math.min(g.x,x),Math.max(g.x,x));
 }
 function handle(start){
  const val=start?a:b,low=start?0:a+min,high=start?b-min:d;
  return <button className={'grip '+(start?'left':'right')} role="slider" aria-label={start?'Início da música':'Fim da música'} aria-valuemin={low} aria-valuemax={high} aria-valuenow={val} aria-valuetext={fmt(val)} disabled={busy} data-mode={start?'start':'end'} onKeyDown={e=>{
   const step=e.shiftKey?1000:100;
   const v={ArrowLeft:val-step,ArrowRight:val+step,Home:low,End:high}[e.key];
   if(v===undefined)return;
   e.preventDefault();const n=clamp(v,low,high);start?set(n,b):set(a,n);
  }}>Ⅱ</button>
 }
 return <div className="musicRange">
  <div className="rangeBar"><b>{fmt(a)} → {fmt(b)}</b><span>Duração {fmt(b-a)}</span>
  <button disabled={busy} onClick={listen}>{listening?'■ Parar':'▶ Ouvir trecho'}</button>
  <button disabled={busy||!range} onClick={()=>change(null)}>Música inteira</button></div>
  <div className="wave" onPointerDown={e=>{
   if(busy||e.button!==0||!e.isPrimary)return;
   e.currentTarget.setPointerCapture(e.pointerId);
   drag.current={a,b,x:point(e),mode:e.target.dataset.mode};
  }} onPointerMove={move} onLostPointerCapture={()=>drag.current=null}>
   {wave&&wave!=='error'?<svg viewBox="0 0 640 64" preserveAspectRatio="none"><path d={wave} stroke="currentColor" strokeWidth=".75"/></svg>:<small>{wave?'Forma de onda indisponível':'Carregando áudio…'}</small>}
   <div className="windowMusic" data-mode={range?'slide':'draw'} style={{left:a/d*100+'%',width:(b-a)/d*100+'%'}}>{handle(true)}{handle(false)}</div>
   <i hidden ref={cursor}/>
  </div>
  <div className="rangeBar"><span>0:00</span><span>Arraste as pontas para cortar ou o centro do recorte para movê-lo. {range?'O trecho toca uma vez.':'A música inteira se repete.'}</span><span>{fmt(d)}</span></div>
 </div>
}
