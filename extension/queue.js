'use strict';
const $=id=>document.getElementById(id), C=PinStudioCore, LOCAL='http://127.0.0.1:8765', MAX=250*1024*1024;
const ORIGINS=['https://*.pinimg.com/*','https://*.pinterest.com/*','https://*.pinterest.com.br/*'];
let queue=[],running=false,controller=null,results=new Map();
const pause=(ms,signal)=>new Promise((resolve,reject)=>{
 if(signal.aborted){reject(new DOMException('Cancelado','AbortError'));return}
 const abort=()=>{clearTimeout(timer);reject(new DOMException('Cancelado','AbortError'))};
 const timer=setTimeout(()=>{signal.removeEventListener('abort',abort);resolve()},ms);
 signal.addEventListener('abort',abort,{once:true});
});
function draw(){
 $('count').textContent='('+queue.length+')';$('list').replaceChildren();
 for(const p of queue){
  const row=document.createElement('div');row.className='pin';
  const title=document.createElement('a');title.href=p.pin;title.target='_blank';title.rel='noopener';title.textContent=p.title;
  const note=document.createElement('span');note.textContent=results.get(p.id)||'Aguardando importação';
  const remove=document.createElement('button');remove.textContent='Remover';remove.className='secondary';remove.disabled=running;
  remove.onclick=async()=>{const r=await chrome.runtime.sendMessage({type:'remove-pin',pin:p.pin});if(r.error)$('status').textContent=r.error;await load()};
  row.append(title,note,remove);$('list').append(row);
 }
 if(!queue.length){let p=document.createElement('p');p.textContent='Nenhum Pin selecionado.';$('list').append(p)}
}
async function load(){const r=await chrome.runtime.sendMessage({type:'get-queue'});queue=C.normalize(r.queue);draw()}
chrome.storage.onChanged.addListener((c,area)=>{if(area==='session'&&c.queue&&!running)load().catch(()=>{})});load().catch(()=>{$('status').textContent='Não foi possível carregar a fila.'});
$('clear').onclick=async()=>{if(!running){results.clear();await chrome.runtime.sendMessage({type:'clear-queue'});await load()}};
$('cancel').onclick=()=>{controller?.abort();$('status').textContent='Cancelando… Um arquivo já enviado pode terminar no servidor.'};
async function extract(p,signal){
 let tab;
 try{
  signal.throwIfAborted();
  tab=await chrome.tabs.create({url:p.pin,active:false});
  for(let attempt=0;attempt<12;attempt++){
   await pause(1000,signal);
   try{
    const current=await chrome.tabs.get(tab.id);
    if(C.pin(current.url)?.id!==p.id)continue;
    const [{result}]=await chrome.scripting.executeScript({target:{tabId:tab.id},args:[p.id],func:C.extractCandidates});
    const urls=[...new Set((result||[]).map(C.media).filter(Boolean))];
    if(urls.length===1)return urls[0];
   }catch(e){if(signal.aborted)throw e}
  }
  throw Error('MP4 direto e inequivocamente associado ao Pin não localizado.');
 }finally{if(tab)await chrome.tabs.remove(tab.id).catch(()=>{})}
}
class MediaError extends Error{constructor(message,retry=false){super(message);this.retry=retry}}
async function getBlob(url,signal,onProgress){
 if(!C.media(url))throw Error('Endereço de mídia não permitido.');
 const timeout=AbortSignal.any([signal,AbortSignal.timeout(120000)]);
 let r;
 try{r=await fetch(url,{credentials:'omit',redirect:'error',cache:'no-store',signal:timeout,referrerPolicy:'no-referrer'})}
 catch(e){if(signal.aborted)throw e;throw new MediaError('Falha de conexão com o CDN.',true)}
 if(!r.ok)throw new MediaError('Vídeo indisponível (HTTP '+r.status+').',[403,404,408,429,500,502,503,504].includes(r.status));
 if(!/^(video\/mp4|application\/octet-stream)(;|$)/i.test(r.headers.get('content-type')||''))throw Error('Resposta não é MP4.');
 const size=Number(r.headers.get('content-length'))||0;
 if(size>MAX)throw Error('Arquivo maior que 250 MB.');
 const reader=r.body.getReader(),chunks=[];let length=0,last=0;
 try{
  while(true){signal.throwIfAborted();const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>MAX)throw Error('Arquivo maior que 250 MB.');chunks.push(value);if(Date.now()-last>300){onProgress(size?Math.min(100,Math.round(length/size*100))+'%':(length/1048576).toFixed(1)+' MB');last=Date.now()}}
 }finally{await reader.cancel().catch(()=>{})}
 if(!length||size&&length!==size)throw new MediaError('Download incompleto.',true);
 return new Blob(chunks,{type:'application/octet-stream'});
}
async function download(p,signal){
 let url=await extract(p,signal);
 const progress=value=>{results.set(p.id,'Baixando · '+value);draw()};
 try{return await getBlob(url,signal,progress)}
 catch(e){
  if(!e.retry||signal.aborted)throw e;
  results.set(p.id,'Verificando se existe nova URL pública…');draw();
  await pause(1500,signal);
  const fresh=await extract(p,signal);
  // A restriction is never bypassed: retry only a newly declared direct URL.
  if(fresh===url)throw e;
  return await getBlob(fresh,signal,progress);
 }
}
// Runs in an isolated Chrome world, on the local editor only. Never return the UI token.
async function issueTicket(){
 if(location.origin!=='http://127.0.0.1:8765'||location.pathname!=='/')return {error:'page'};
 const options={cache:'no-store',redirect:'error',signal:AbortSignal.timeout(5000)};
 try{
  const session=await fetch('/api/session',options);
  if(!session.ok)return {error:'session'};
  const {token}=await session.json();
  const response=await fetch('/api/pair-ticket',{...options,method:'POST',
   headers:{'X-PinStudio-Token':token,'X-PinStudio-Extension':chrome.runtime.id}});
  if(!response.ok)return {error:response.status};
  return {ticket:(await response.json()).ticket};
 }catch{return {error:'offline'}}
}
async function editorTicket(signal){
 const tabs=await chrome.tabs.query({url:'http://127.0.0.1/*'});
 const editor=tabs.find(t=>t.url?.split(/[?#]/)[0]===LOCAL+'/')
   ||await chrome.tabs.create({url:LOCAL+'/',active:false});
 for(let i=0;i<15;i++){
  signal.throwIfAborted();
  const tab=await chrome.tabs.get(editor.id);
  if(tab.status==='complete'&&tab.url?.split(/[?#]/)[0]===LOCAL+'/'){
   const [frame]=await chrome.scripting.executeScript({target:{tabId:editor.id},world:'ISOLATED',func:issueTicket});
   const result=frame?.result;
   if(result?.ticket)return result.ticket;
   if(result?.error===403)throw Error('O servidor recusou a conexão. Confira se há outra versão da extensão ativa e reinicie o PinStudio.');
   if(result?.error===400||result?.error===404)throw Error('Servidor desatualizado. Reinicie pelo Iniciar.cmd da pasta Pessoal.');
   throw Error('Não foi possível conectar ao editor local. Abra o Iniciar.cmd e atualize o editor.');
  }
  await pause(400,signal);
 }
 throw Error('O editor não carregou. Execute Iniciar.cmd e abra http://127.0.0.1:8765/ neste Chrome.');
}
function busy(value){running=value;$('import').disabled=value;$('clear').disabled=value;$('cancel').disabled=!value;draw()}
$('import').onclick=async()=>{
 if(running)return;
 if(!$('consent').checked||!queue.length){$('status').textContent='Confirme a autorização e selecione os Pins.';return;}
 busy(true);controller=new AbortController();const signal=controller.signal;
 const batch=[...queue];let granted=false;
 try{
  // Request in the click activation, before any unrelated asynchronous operation.
  granted=await chrome.permissions.request({origins:ORIGINS});
  if(!granted)throw Error('Permissão de acesso aos vídeos recusada.');
  await navigator.locks.request('pinstudio-import',{ifAvailable:true},async lock=>{
   if(!lock)throw Error('Já existe um lote em outra aba.');
   signal.throwIfAborted();
   if(!await chrome.permissions.contains({origins:ORIGINS}))throw Error('Permissões revogadas. Inicie o lote novamente.');
   $('status').textContent='Conectando ao editor local…';
   const ticket=await editorTicket(signal);
   const pair=await fetch(LOCAL+'/api/pair',{method:'POST',redirect:'error',headers:{'X-PinStudio-Token':ticket},signal:AbortSignal.any([signal,AbortSignal.timeout(5000)])});
   if(!pair.ok)throw Error('O pareamento expirou. Clique em Importar novamente.');
   const {token:session}=await pair.json();const headers={'X-PinStudio-Token':session};
   $('status').textContent='Editor conectado. Iniciando downloads…';
   let ok=0;const ids=[];
   for(const p of batch){
    if(signal.aborted)break;
    try{
     results.set(p.id,'Localizando vídeo…');draw();
     const blob=await download(p,signal);
     results.set(p.id,'Enviando e processando no editor…');draw();
     const response=await fetch(LOCAL+'/api/import?kind=video',{method:'POST',headers:{...headers,'Content-Type':'application/octet-stream','X-Filename':encodeURIComponent(p.title+'.mp4')},body:blob,signal:AbortSignal.any([signal,AbortSignal.timeout(1900000)])});
     const data=await response.json();if(!response.ok)throw Error(data.error||'Importação falhou.');
     ids.push(data.id);results.set(p.id,'Importado ✓');ok++;
    }catch(e){results.set(p.id,signal.aborted?'Cancelado (envio iniciado pode terminar)':'Falhou: '+e.message)}
    draw();
   }
   $('status').textContent=ok+' de '+batch.length+' vídeo(s) importado(s). '+(signal.aborted?'Lote cancelado.':'Abra o editor para montar os cortes.');
   const params=new URLSearchParams(location.search);
   const editor=Number(params.get('editor')),request=params.get('request');
   if(editor>0 && request && ids.length && !signal.aborted){
    try{
     await chrome.tabs.sendMessage(editor,{type:'pin-results',ids,request});
     $('status').textContent=ok+' de '+batch.length+' importados. Confira a montagem no editor.';
     await chrome.tabs.update(editor,{active:true});
    }catch{$('status').textContent='Vídeos importados. Reabra o editor para cortar pela biblioteca.'}
   }
   // Release inside the named lock so another batch cannot lose permissions mid-run.
   await chrome.permissions.remove({origins:ORIGINS}).catch(()=>{});granted=false;
  });
 }catch(e){$('status').textContent=signal.aborted?'Lote cancelado.':e.message;}
 finally{
  // Do not revoke a permission used by another active tab.
  if(granted)await navigator.locks.request('pinstudio-import',{ifAvailable:true},async lock=>{if(lock)await chrome.permissions.remove({origins:ORIGINS}).catch(()=>{})}).catch(()=>{});
  controller=null;busy(false);await load().catch(()=>{});
 }
};
