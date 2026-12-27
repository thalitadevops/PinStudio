(()=>{
 'use strict';
 if(window.__pinStudioSelecting){window.__pinStudioSelecting.stop();return;}
 const C=PinStudioCore;
 // Never collect video URLs from a scrolling feed; its cards may be recycled.
 const bar=document.createElement('div');
 Object.assign(bar.style,{position:'fixed',bottom:'18px',left:'50%',transform:'translateX(-50%)',zIndex:'2147483647',background:'#231d35',color:'white',padding:'12px 16px',borderRadius:'12px',font:'14px system-ui',boxShadow:'0 5px 25px #0008',display:'flex',gap:'12px',alignItems:'center'});
 const label=document.createElement('span');label.textContent='PinStudio: clique nos cartões desejados.';
 const done=document.createElement('button');done.textContent='Concluir';Object.assign(done.style,{border:'0',padding:'8px',borderRadius:'6px',background:'#c4b2ff',color:'#231d35',cursor:'pointer'});
 bar.append(label,done);document.documentElement.append(bar);
 let selected=new Set(),pending=false,stopped=false;
 const marks=new Map();
 function cardFor(t){
  let link=t.closest('a[href*="/pin/"]');
  if(link){const p=C.pin(link.href);if(p)return {p,card:link}}
  // Require a unique Pin link inside a small card; never use a generic page or body fallback.
  for(let n=t,depth=0;n&&depth<6&&!['MAIN','BODY','HTML'].includes(n.tagName);n=n.parentElement,depth++){
   const unique=new Map([...n.querySelectorAll('a[href*="/pin/"]')].map(a=>[C.pin(a.href)?.id,C.pin(a.href)]).filter(([id])=>id));
   if(unique.size>1)return null;
   if(unique.size===1)return {p:[...unique.values()][0],card:n};
  }
  return null;
 }
 function repaint(){
  for(const [node,old] of marks){node.style.outline=old.outline;node.style.outlineOffset=old.offset}
  marks.clear();
  for(const a of document.querySelectorAll('a[href*="/pin/"]')){
   const p=C.pin(a.href);
   if(p&&selected.has(p.id)){marks.set(a,{outline:a.style.outline,offset:a.style.outlineOffset});a.style.outline='4px solid #ad92ff';a.style.outlineOffset='-4px'}
  }
 }
 async function load(){
  try{const r=await chrome.runtime.sendMessage({type:'get-queue'});if(stopped)return;selected=new Set((r.queue||[]).map(p=>p.id));repaint();label.textContent=selected.size+' selecionado(s) · clique para alterar.'}catch{}
 }
 async function click(e){
  if(stopped||bar.contains(e.target)||!(e.target instanceof Element)||!e.isTrusted)return;
  const found=cardFor(e.target);if(!found)return;
  e.preventDefault();e.stopImmediatePropagation();
  if(pending)return;pending=true;
  try{
   const r=await chrome.runtime.sendMessage({type:'toggle-pin',pin:found.p.url});
   if(stopped)return;
   if(r.error){label.textContent=r.error;return}
   selected=new Set(r.queue.map(p=>p.id));repaint();
   label.textContent=r.count+' selecionado(s) · '+(r.selected?'adicionado':'removido')+'.';
  }catch{label.textContent='Extensão indisponível. Recarregue a página.'}
  finally{pending=false}
 }
 function stop(){stopped=true;document.removeEventListener('click',click,true);for(const [card,s] of marks){card.style.outline=s.outline;card.style.outlineOffset=s.offset}marks.clear();bar.remove();delete window.__pinStudioSelecting}
 done.textContent='Concluir e abrir fila';
 done.addEventListener('click',async e=>{
  if(!e.isTrusted||pending)return;
  if(!selected.size){stop();return}
  done.disabled=true;
  try{if((await chrome.runtime.sendMessage({type:'finish-picker'}))?.ok){stop();return}}catch{}
  done.disabled=false;label.textContent='Abra a fila pelo ícone da extensão.';
 });document.addEventListener('click',click,true);window.__pinStudioSelecting={stop};load();
})();

