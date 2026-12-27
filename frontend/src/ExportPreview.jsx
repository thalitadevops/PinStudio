import React,{useEffect,useRef,useState} from 'react';

export default function ExportPreview({output,busy,trim,time,stop,restore}){
 const video=useRef(null),section=useRef(null),frame=useRef(null);
 const duration=output.duration_ms;
 const [start,setStart]=useState(0),[end,setEnd]=useState(duration),[playing,setPlaying]=useState(false);
 const changed=start!==0||end!==duration;
 useEffect(()=>{
  section.current.scrollIntoView({block:'center'});
  return ()=>cancelAnimationFrame(frame.current);
 },[]);
 function pause(){
  cancelAnimationFrame(frame.current);
  video.current.pause();setPlaying(false);
 }
 function mark(first,t){
  pause();
  const value=first?Math.max(0,Math.min(t,end-100)):Math.min(duration,Math.max(t,start+100));
  if(first)setStart(value);else setEnd(value);
  video.current.currentTime=(first?value:value-33)/1000;
 }
 function play(){
  if(playing){pause();return}
  const v=video.current;
  stop();v.currentTime=start/1000;setPlaying(true);
  function tick(){
   if(v.paused||v.currentTime*1000>=end){pause();return}
   frame.current=requestAnimationFrame(tick);
  }
  v.play().then(tick).catch(()=>setPlaying(false));
 }
 return <section ref={section} className="result">
  <div className="sectionHead"><h2>{output.original?'Cópia recortada':'Vídeo exportado'}</h2><span>{time(duration)}</span></div>
  <video ref={video} controls playsInline src={output.preview_url} className="resultVideo" onPlay={stop} onPause={()=>{cancelAnimationFrame(frame.current);setPlaying(false)}}/>
  <div className="finalTrim">
   <div className="sectionHead"><h3>Recortar vídeo pronto</h3><strong>Trecho · {time(end-start)}</strong></div>
   <div className="cutRail"><div style={{marginLeft:start/duration*100+'%',width:(end-start)/duration*100+'%'}}/></div>
   {[true,false].map(first=>{
    const name=first?'Início':'Fim',value=first?start:end;
    return <div key={name} className="cutRow">
     <label>{name} · {time(value)}</label>
     <input type="range" aria-label={name+' do vídeo final'} disabled={busy} min={0} max={duration} step={1} value={value} onChange={e=>mark(first,+e.target.value)}/>
     <button disabled={busy} onClick={()=>mark(first,Math.round(video.current.currentTime*1000))}>Marcar {name.toLowerCase()} aqui</button>
    </div>
   })}
   <div className="cutButtons">
    <button disabled={busy} onClick={play}>{playing?'■ Parar':'▶ Ver trecho'}</button>
    <button disabled={busy||!changed} onClick={()=>{pause();setStart(0);setEnd(duration);video.current.currentTime=0}}>Redefinir</button>
    {output.original&&<button disabled={busy} onClick={()=>restore(output.original)}>Voltar ao original</button>}
    <button className="primary" disabled={busy||!changed} onClick={()=>{pause();trim({id:output.id,start_ms:start,end_ms:end})}}>Salvar cópia recortada</button>
   </div>
   <p className="hint">Arraste os controles ou pause o vídeo e marque os pontos. A cópia mantém o áudio e o formato. O MP4 original e a timeline permanecem intactos.</p>
  </div>
 </section>
}
