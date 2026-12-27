import Rhythm from './Rhythm.jsx';
import React,{useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import './style.css';
const secs=ms=>(ms/1000).toFixed(3);
const time=ms=>{let s=Math.floor(ms/1000);return String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0')+'.'+String(ms%1000).padStart(3,'0')};
import {KEY,clean,loadProjects} from './project.mjs';
const initial=()=>{try{return loadProjects(localStorage.getItem(KEY))}catch{return loadProjects(null)}};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function App(){
 const [loaded]=useState(initial); const [projects,setProjects]=useState(loaded.projects);const [saved]=useState(()=>loaded.projects.find(p=>p.id===loaded.active)||loaded.projects[0]);const [projectId,setProjectId]=useState(saved.id),[projectName,setProjectName]=useState(saved.name);const tokenRef=useRef(''),busyRef=useRef(false);
 const [token,setToken]=useState(''),[connected,setConnected]=useState(false),[assets,setAssets]=useState([]),[selected,setSelected]=useState(''),[clips,setClips]=useState(saved.clips||[]),[start,setStart]=useState('0.000'),[end,setEnd]=useState('0.000'),[format,setFormat]=useState(saved.format||'vertical'),[soundtrack,setSoundtrack]=useState(saved.soundtrack||''),[original,setOriginal]=useState(saved.original??true),[volume,setVolume]=useState(saved.volume??70),[busy,setBusy]=useState(''),[message,setMessage]=useState(''),[output,setOutput]=useState(null),[edit,setEdit]=useState(null),[playing,setPlaying]=useState(false),[playIndex,setPlayIndex]=useState(-1),[progress,setProgress]=useState(null);
 const music=useRef(null),autoClips=useRef(null),player=useRef(null), videoInput=useRef(null),audioInput=useRef(null), drag=useRef(null), playback=useRef(null); const item=assets.find(a=>a.id===selected), videos=assets.filter(a=>a.kind==='video'), audios=assets.filter(a=>a.kind==='audio');
 const total=clips.reduce((s,c)=>s+c.end_ms-c.start_ms,0);
 async function commit(ids,spacing,analyze,montage){
  if(!lock('Analisando picos da música…'))throw Error('Editor ocupado.');
  stop();
  try{
   const library=await api('/api/assets');setAssets(library);
   const track=library.find(a=>a.kind==='audio'&&a.id===soundtrack);
   const sources=ids?ids.map(id=>library.find(a=>a.id===id&&a.kind==='video')).filter(Boolean):library.filter(a=>a.kind==='video');
   const peaks=await analyze(track,spacing);
   const next=montage(sources,peaks,track.duration_ms);
   if(!next.length)throw Error('Sem trechos utilizáveis.');
   if(clips.length&&clips!==autoClips.current&&!confirm('Substituir os cortes atuais por '+next.length+' cortes automáticos?'))return 'Montagem mantida. Os vídeos estão na biblioteca.';
   autoClips.current=next;setOriginal(false);setClips(next);setOutput(null);choose(sources.find(a=>a.id===next[0].asset_id));
   const length=next.reduce((sum,c)=>sum+c.end_ms-c.start_ms,0);
   return next.length+' trechos · '+secs(length)+' s'+(length<track.duration_ms?' · montagem parcial.':' · confira a sincronização no MP4 exportado.');
  }finally{unlock()}
 }
 async function session(){const r=await fetch('/api/session',{cache:'no-store',signal:AbortSignal.timeout(5000)}),d=await r.json();if(!r.ok||!d.token)throw Error(d.error||'Editor indisponível.');tokenRef.current=d.token;setToken(d.token);return d.token}
 async function api(path,options={},retry=true){
  let t=tokenRef.current||await session();const r=await fetch(path,{signal:AbortSignal.timeout(path.startsWith('/api/import')?1900000:10000),...options,headers:{...options.headers,'X-PinStudio-Token':t}});
  if(r.status===403&&retry){await session();return api(path,options,false)}
  const data=await r.json();if(!r.ok)throw Error(data.error||'Erro na operação');return data;
 }
 async function refresh(){try{setAssets(await api('/api/assets'));setConnected(true)}catch(e){setConnected(false);setMessage(e.message)}}
 useEffect(()=>{let alive=true;let timer;async function poll(){if(!alive)return;await refresh();if(alive)timer=setTimeout(poll,2500)}poll();return()=>{alive=false;clearTimeout(timer)}},[]);
 useEffect(()=>{setProjects(old=>old.map(p=>p.id===projectId?clean({id:projectId,name:projectName,clips,format,soundtrack,original,volume}):p))},[projectId,projectName,clips,format,soundtrack,original,volume]);
 useEffect(()=>{try{localStorage.setItem(KEY,JSON.stringify({projects,active:projectId}))}catch{setMessage('Não foi possível salvar os projetos no navegador.')}},[projects,projectId]);
 function openProject(p){if(busyRef.current)return;stop();setProjectId(p.id);setProjectName(p.name);setClips(p.clips);setFormat(p.format);setSoundtrack(p.soundtrack);setOriginal(p.original);setVolume(p.volume);setEdit(null);setOutput(null);setMessage('Projeto aberto.')}
 function newProject(){if(busyRef.current||projects.length>=30)return;const p=clean({name:'Projeto '+(projects.length+1)});setProjects(old=>[...old,p]);openProject(p)}
 function deleteProject(){if(busyRef.current||projects.length<=1||!confirm('Remover somente este projeto? Os vídeos permanecem na biblioteca.'))return;const rest=projects.filter(p=>p.id!==projectId);setProjects(rest);openProject(rest[0])}
 function lock(label){if(busyRef.current)return false;busyRef.current=true;setBusy(label);return true}
 function unlock(){busyRef.current=false;setBusy('');setProgress(null)}
 function stop(){music.current?.pause();playback.current=null;setPlaying(false);setPlayIndex(-1);player.current?.pause()}
 function choose(a,c=null){stop();setSelected(a.id);setStart(secs(c?.start_ms??0));setEnd(secs(c?.end_ms??a.duration_ms));setEdit(c?.id??null)}
 function seek(ms){if(player.current&&Number.isFinite(ms))player.current.currentTime=Math.max(0,ms/1000)}
 function range(){const a=Math.round(Number(start)*1000),b=Math.round(Number(end)*1000);if(!item||start.trim()===''||end.trim()===''||!Number.isFinite(a)||!Number.isFinite(b)||a<0||b>item.duration_ms||b-a<100){setMessage('Informe um intervalo válido de pelo menos 0,100 segundo.');return null}return {asset_id:item.id,start_ms:a,end_ms:b}}
 function add(){if(busyRef.current)return;const c=range();if(!c)return;const previous=clips.find(x=>x.id===edit);if((!edit&&clips.length>=80)||total-(previous?previous.end_ms-previous.start_ms:0)+(c.end_ms-c.start_ms)>600000){setMessage('Limite: 80 cortes e 10 minutos.');return;}stop();setClips(old=>edit?old.map(x=>x.id===edit?{...c,id:edit}:x):[...old,{...c,id:crypto.randomUUID()}]);setEdit(null);setMessage('Corte salvo na timeline.');setOutput(null)}
 function move(a,b){if(busyRef.current||b<0||b>=clips.length||a===b)return;stop();setClips(old=>{let copy=[...old];let [c]=copy.splice(a,1);copy.splice(b,0,c);return copy});setOutput(null)}
 async function upload(files,kind){if(!files.length||!lock('Importando mídia…'))return;let ok=0,fail=[];try{for(const [i,f] of files.entries()){setProgress({done:i,total:files.length,phase:'Importando '+f.name});try{let a=await api('/api/import?kind='+kind,{method:'POST',headers:{'Content-Type':'application/octet-stream','X-Filename':encodeURIComponent(f.name)},body:f});ok++;if(kind==='audio'){stop();setSoundtrack(a.id);}else if(!selected&&i===0){setSelected(a.id);setStart('0.000');setEnd(secs(a.duration_ms))}}catch(e){fail.push(f.name+': '+e.message)}}await refresh();setOutput(null);setMessage(ok+' arquivo(s) importado(s). '+fail.join(' | '))}finally{unlock()}}
 useEffect(()=>{if(!selected&&videos.length)choose(videos[0]);else if(item&&end==='0.000')setEnd(secs(item.duration_ms))},[assets,selected]);
 async function exportVideo(){
  if(!clips.length||!lock('Renderizando seu vídeo…'))return;
  stop();setOutput(null);
  try{
   const d=await api('/api/render',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({clips:clips.map(({asset_id,start_ms,end_ms})=>({asset_id,start_ms,end_ms})),format,soundtrack:soundtrack||null,original_audio:original,music_volume:volume})});
   for(;;){
    await sleep(700);
    const job=await api('/api/jobs/'+d.job_id);
    setProgress(job);
    if(job.state==='error')throw Error(job.error);
    if(job.state==='done'){setOutput(job.result);setMessage('Exportação concluída · '+time(job.result.duration_ms));break}
   }
  }catch(e){setMessage(e.message)}finally{unlock()}
 }
 useEffect(()=>{if(music.current)music.current.volume=volume/100},[volume]);
 function preview(){
  if(!soundtrack){playClip(0);return}
  const audio=music.current;
  audio.currentTime=0;
  audio.volume=volume/100;
  let elapsed=0,previous=0;
  const run={};
  playback.current=run;
  setPlaying(true);
  player.current?.pause();
  function frame(){
   if(playback.current!==run)return;
   const now=audio.currentTime;
   if(now<previous && Number.isFinite(audio.duration))elapsed+=audio.duration;
   previous=now;
   let t=(elapsed+now)*1000,index=0;
   while(index<clips.length && t>=clips[index].end_ms-clips[index].start_ms){
    t-=clips[index].end_ms-clips[index].start_ms;index++;
   }
   const c=clips[index];
   if(!c){stop();return}
   if(run.index!==index){
    run.index=index;setPlayIndex(index);setSelected(c.asset_id);setEdit(null);
    setStart(secs(c.start_ms));setEnd(secs(c.end_ms));
   }
   const v=player.current;
   if(v?.dataset.id===c.asset_id && v.readyState>=1 && !v.seeking){
    const target=(c.start_ms+t)/1000;
    if(Math.abs(v.currentTime-target)>.085)v.currentTime=target;
    if(v.paused&&!v.ended)v.play().catch(()=>{});
   }
   requestAnimationFrame(frame);
  }
  audio.play().then(frame).catch(()=>{if(playback.current===run){stop();setMessage('Não foi possível tocar a música.')}});
 }
 function playClip(index){let c=clips[index],a=assets.find(a=>a.id===c?.asset_id);if(!a){stop();return} playback.current={index,end:c.end_ms,start:c.start_ms,id:a.id};setPlaying(true);setPlayIndex(index);setSelected(a.id);setStart(secs(c.start_ms));setEnd(secs(c.end_ms));setEdit(null);if(player.current?.dataset.id===a.id){seek(c.start_ms);player.current.play().catch(()=>stop())}}
 function onLoaded(){let p=playback.current;if(p&&p.id===selected){seek(p.start);player.current.play().catch(()=>stop())}}
 function advance(){const p=playback.current;if(!p)return;if(p.index+1<clips.length)playClip(p.index+1);else stop()}
 function onTime(){const p=playback.current,v=player.current;if(p&&v&&v.dataset.id===p.id&&!v.seeking&&v.currentTime*1000>=p.end)advance()}
 return <div className="shell"><header><div className="brand"><span className="logo">P</span><div>PinStudio<small>EDITOR LOCAL</small></div></div><div className="headerRight"><select aria-label="Projeto" value={projectId} disabled={!!busy} onChange={e=>{const p=projects.find(x=>x.id===e.target.value);if(p)openProject(p)}}>{projects.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select><button disabled={!!busy||projects.length>=30} onClick={newProject}>＋ Projeto</button><span className="status"><i style={{background:connected?"#79d9a9":"#de7777"}}/>{connected?"Local · conectado":"Servidor indisponível"}</span><button className="primary" disabled={!clips.length||!!busy||!token||!connected} onClick={exportVideo}>Exportar MP4 ↗</button></div></header>
 <main><aside className="library"><label>Nome do projeto<input maxLength="80" disabled={!!busy} value={projectName} onChange={e=>setProjectName(e.target.value)}/></label><button className="secondary full" disabled={!!busy||projects.length<=1} onClick={deleteProject}>Remover projeto</button><Rhythm key={projectId} {...{clips,projectId,soundtrack,videos,connected,commit}} track={audios.find(a=>a.id===soundtrack)} busy={!!busy} importMusic={()=>audioInput.current.click()}/><div className="sectionHead"><h2>Biblioteca</h2><span>{videos.length} vídeos</span></div><button className="secondary full" disabled={!!busy||!token||!connected} onClick={()=>videoInput.current.click()}>＋ Importar vídeos</button><input hidden ref={videoInput} type="file" accept="video/*,.mkv" multiple onChange={e=>{upload([...e.target.files],'video');e.target.value=''}}/><p className="hint">Os vídeos enviados pela extensão aparecem aqui automaticamente.</p><div className="assetList">{videos.map(a=><button key={a.id} className={'asset '+(selected===a.id?'active':'')} disabled={!!busy} onClick={()=>choose(a)}><video src={'/media/'+a.id+'#t=0.1'} preload="metadata" muted/><span><strong>{a.name}</strong><small>{time(a.duration_ms)}</small></span></button>)}{!videos.length&&<div className="empty">Sua biblioteca está vazia.<br/>Importe os primeiros vídeos.</div>}</div></aside>
 <section className="preview"><div className="sectionHead"><h2>Pré-visualização</h2><span>{item?item.name:'Sem vídeo selecionado'}</span></div><div className="stage">{item?<video key={item.id} data-id={item.id} ref={player} src={'/media/'+item.id} controls={!playing} playsInline muted={!original} onLoadedMetadata={onLoaded} onTimeUpdate={onTime} onEnded={()=>{if(!soundtrack)advance()}}/>:<div className="placeholder"><span>▶</span><p>Escolha um vídeo na biblioteca</p></div>}</div><audio ref={music} src={soundtrack?"/media/"+soundtrack:undefined} loop preload="metadata"/><div className="transport"><button onClick={()=>playing?stop():preview()} disabled={!clips.length||!!busy}>{playing?'■ Parar montagem':'▶ Prévia da montagem'}</button><span>{playing?'Corte '+(playIndex+1)+' de '+clips.length:'Prévia da timeline'}</span></div></section>
 <aside className="inspector"><div className="sectionHead"><h2>Recorte</h2><span>Precisão em ms</span></div><div className="inputs"><label>Início (segundos)<input type="number" disabled={!!busy} min="0" step=".001" value={start} onChange={e=>setStart(e.target.value)} onBlur={()=>seek(Number(start)*1000)}/></label><button disabled={!item||!!busy} onClick={()=>setStart(secs(Math.round((player.current?.currentTime||0)*1000)))}>Usar posição atual</button><label>Fim (segundos)<input type="number" disabled={!!busy} min="0" step=".001" value={end} onChange={e=>setEnd(e.target.value)} onBlur={()=>seek(Number(end)*1000)}/></label><button disabled={!item||!!busy} onClick={()=>setEnd(secs(Math.round((player.current?.currentTime||0)*1000)))}>Usar posição atual</button>{item&&<><label>Marcador inicial<input type="range" disabled={!!busy} min="0" max={item.duration_ms} step="1" value={Math.max(0,Math.min(item.duration_ms,Number(start)*1000||0))} onChange={e=>{setStart(secs(+e.target.value));seek(+e.target.value)}}/></label><label>Marcador final<input type="range" disabled={!!busy} min="0" max={item.duration_ms} step="1" value={Math.max(0,Math.min(item.duration_ms,Number(end)*1000||0))} onChange={e=>{setEnd(secs(+e.target.value));seek(+e.target.value)}}/></label></>}<div className="duration">Duração <strong>{Math.max(0,Number(end)-Number(start)||0).toFixed(3)} s</strong></div><button className="primary full" disabled={!item||!!busy} onClick={add}>{edit?'Salvar alterações':'＋ Adicionar à timeline'}</button>{edit&&<button disabled={!!busy} onClick={()=>setEdit(null)}>Cancelar edição</button>}</div><hr/><h2>Exportação</h2><label>Formato<select disabled={!!busy} value={format} onChange={e=>{setFormat(e.target.value);setOutput(null)}}><option value="vertical">9:16 · 1080 × 1920</option><option value="vertical720">9:16 · 720 × 1280</option><option value="horizontal">16:9 · 1920 × 1080</option><option value="square">1:1 · 1080 × 1080</option></select></label></aside>
 <section className="timeline"><div className="sectionHead"><h2>Timeline <span className="count">{clips.length}</span></h2><strong>{time(total)}</strong></div><div className="ruler"><span>00:00</span><span>{time(total)}</span></div><div className="track">{clips.length?clips.map((c,i)=><div draggable={!busy} onDragStart={()=>drag.current=i} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(drag.current!==null)move(drag.current,i);drag.current=null}} key={c.id} className={'clip '+(playIndex===i?'playing':'')} style={{flexGrow:Math.max(1,(c.end_ms-c.start_ms)/1000)}}><button className="clipName" disabled={!!busy} onClick={()=>{let a=assets.find(a=>a.id===c.asset_id);if(a)choose(a,c)}}><b>{i+1}. {assets.find(a=>a.id===c.asset_id)?.name||'Arquivo ausente'}</b><small>{secs(c.start_ms)} → {secs(c.end_ms)} s</small></button><div className="clipActions"><button aria-label="Mover para esquerda" disabled={!!busy||i===0} onClick={()=>move(i,i-1)}>←</button><button aria-label="Mover para direita" disabled={!!busy||i===clips.length-1} onClick={()=>move(i,i+1)}>→</button><button aria-label="Remover corte" disabled={!!busy} onClick={()=>{if(busyRef.current)return;stop();setClips(old=>old.filter(x=>x.id!==c.id));setOutput(null);if(edit===c.id)setEdit(null)}}>×</button></div></div>):<div className="emptyTrack">Os cortes aparecerão aqui. Arraste para reorganizar.</div>}</div><div className="audioTrack"><div><b>♫ Trilha sonora</b><button disabled={!!busy||!token||!connected} onClick={()=>audioInput.current.click()}>＋ Importar áudio</button><input type="file" hidden ref={audioInput} accept="audio/*" onChange={e=>{upload([...e.target.files],'audio');e.target.value=''}}/></div><select disabled={!!busy} value={soundtrack} onChange={e=>{stop();setSoundtrack(e.target.value);setOutput(null)}}><option value="">Sem trilha</option>{audios.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}</select><label className="inline">Volume {volume}%<input type="range" disabled={!!busy} min="0" max="100" value={volume} onChange={e=>{setVolume(+e.target.value);setOutput(null)}}/></label><label className="inline"><input type="checkbox" disabled={!!busy} checked={original} onChange={e=>{setOriginal(e.target.checked);setOutput(null)}}/> Manter áudio original</label></div></section>{output&&<section className="result"><div className="sectionHead"><h2>Resultado exportado</h2><span>{time(output.duration_ms)}</span></div><video controls playsInline src={output.preview_url} className="resultVideo"/><p className="hint">Este é o MP4 real, com o formato e a trilha final.</p></section>}</main><footer><div role="status">{busy||message||'Pronto para editar'}{progress&&<div className="progress"><progress max={progress.total+1} value={progress.done}/><small>{progress.phase} · {progress.done}/{progress.total}</small></div>}</div>{output&&<a className="primary" href={output.url} download="pinstudio.mp4">Salvar vídeo MP4 ↓</a>}</footer></div>
}
createRoot(document.getElementById('root')).render(<App/>);


