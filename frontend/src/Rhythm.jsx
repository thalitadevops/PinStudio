import React,{useState,useRef,useEffect} from 'react';
import {analyze,montage} from './ritmo.mjs';

export default function Rhythm({projectId,soundtrack,track,videos,busy,connected,importMusic,commit,clips,cleared}){
 const [spacing,setSpacing]=useState(1000),pending=useRef(null);
 const [notice,setNotice]=useState('');
 const [fallback,setFallback]=useState(false);
 const [linked,setLinked]=useState(()=>!!document.documentElement.dataset.pinStudio);
 useEffect(()=>{
  const check=()=>setLinked(!!document.documentElement.dataset.pinStudio);
  const observer=new MutationObserver(check);
  observer.observe(document.documentElement,{attributes:true,attributeFilter:['data-pin-studio']});
  check();
  return ()=>observer.disconnect();
 },[]);
 const timer=useRef(null);
 useEffect(()=>()=>clearTimeout(timer.current),[]);
 const last=useRef(null), batchIds=useRef(null), running=useRef(false);
 const key=JSON.stringify([soundtrack,spacing,videos.map(v=>v.id).sort()]);
 const latest=useRef(null);
 async function cut(ids){
  if(running.current||busy)return;
  running.current=true;
  last.current=key;
  setNotice('Analisando a música e sincronizando os cortes…');
  try{setNotice(await commit(ids,spacing,analyze,montage))}
  catch(e){setNotice(e.message)}
  finally{running.current=false}
 }
 latest.current=cut;
 useEffect(()=>{
  if(cleared){
   pending.current=null;
   batchIds.current=null;
   clearTimeout(timer.current);
   last.current=null;
   setNotice('Timeline vazia. Clique em Sincronizar montagem para usar a biblioteca novamente.');
  }
 },[cleared]);
 useEffect(()=>{
  if(!connected||busy||!videos.length)return;
  if(!track){last.current=null;return}
  if(batchIds.current){
   const ids=batchIds.current;
   if(!ids.every(id=>videos.some(v=>v.id===id)))return;
   batchIds.current=null;
   latest.current(ids);
   return;
  }
  if(last.current===key)return;
  if(last.current===null&&cleared){last.current=key;return}
  if(last.current===null&&clips.length){
   last.current=key;
   setNotice('Para sincronizar os vídeos já adicionados e silenciar o som original, clique em Sincronizar montagem.');
   return;
  }
  const timeout=setTimeout(()=>latest.current(null),pending.current?12000:3200);
  return ()=>clearTimeout(timeout);
 },[key,connected,busy,!!track,clips.length,cleared]);
 function open(e){
  clearTimeout(timer.current);
  if(!document.documentElement.dataset.pinStudio||fallback){
   setNotice('Abertura direta. Para usar a seleção integrada, abra o editor no Chrome com a extensão PinStudio ativa.');
   return;
  }
  e.preventDefault();
  const request=crypto.randomUUID();
  pending.current={request,projectId,soundtrack};
  e.currentTarget.dataset.request=request;
  setNotice('No Pinterest, clique na extensão e em “Ativar seleção nesta aba”. Escolha os Pins e conclua para importar.');
  timer.current=setTimeout(()=>{
   if(document.visibilityState==='visible'&&document.hasFocus()&&pending.current?.request===request){
    setFallback(true);
    setNotice('Se a aba não abriu, clique novamente para abrir o site diretamente.');
   }
  },2200);
 }
 useEffect(()=>{
  function receive(event){
   const batch=pending.current,m=event.data;
   if(event.source!==window||event.origin!==location.origin||!batch||m?.request!==batch.request)return;
   clearTimeout(timer.current);
   if(m.type==='picker-error'){setFallback(true);setNotice('A extensão não respondeu. Clique novamente para abrir o site diretamente.');return}
   if(m.type!=='pin-results'||!Array.isArray(m.ids)||!m.ids.length)return;
   pending.current=null;
   if(batch.projectId!==projectId||(batch.soundtrack&&batch.soundtrack!==soundtrack)){
    setNotice('Vídeos na biblioteca. O projeto ou a trilha mudou.');return;
   }
   if(!track||busy||!m.ids.every(id=>videos.some(v=>v.id===id))){
    batchIds.current=m.ids;
    setNotice(track?'Aguardando a biblioteca…':'Escolha a música para iniciar os cortes.');
   }else cut(m.ids);
  }
  window.addEventListener('message',receive);
  return ()=>window.removeEventListener('message',receive);
 });
 return <section className="rhythm">
  <h2>Cortes no ritmo</h2>
  <button disabled={busy||!connected} onClick={importMusic}>♫ {track?.name||'Importar música'}</button>
  <label>Intervalo mínimo<select value={spacing} disabled={busy} onChange={e=>setSpacing(+e.target.value)}>
   <option value="500">Rápido · 0,5 s</option><option value="1000">Normal · 1 s</option><option value="2000">Suave · 2 s</option>
  </select></label>
  {linked&&!fallback
   ? <button className="primary" id="openPinterest" onClick={open}>Abrir Pinterest ↗</button>
   : <a className="primary" style={{textAlign:'center'}} href="https://www.pinterest.com/" target="_blank" rel="noopener noreferrer" onClick={open}>{fallback?'Abrir site diretamente':'Abrir Pinterest'} ↗</a>}
  <small>{linked&&!fallback?'Extensão detectada':'Modo direto · sem conexão com a extensão'}</small>
  <button disabled={busy||!videos.length||!track} onClick={()=>cut(clips.length?[...new Set(clips.map(c=>c.asset_id))]:null)}>Sincronizar montagem</button>
  <small>{clips.length?'Usa os vídeos da timeline':'Usa a biblioteca'} · silencia o áudio original</small>
  <div className="hint" role="status">{notice||'Escolha a música. Os vídeos importados do Pinterest serão cortados nos picos da trilha.'}</div>
 </section>
}
