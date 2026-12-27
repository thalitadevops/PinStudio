importScripts('core.js');
const C=PinStudioCore;
let writes=Promise.resolve();
chrome.runtime.onMessage.addListener((m,sender,respond)=>{
 if(!['toggle-pin','remove-pin','clear-queue','get-queue'].includes(m?.type))return;
 const isExtensionPage=sender.id===chrome.runtime.id && sender.url?.startsWith(chrome.runtime.getURL(''));
 const isPinterest=sender.id===chrome.runtime.id && C.pinterest(sender.tab?.url||sender.url);
 if(m.type==='toggle-pin'?!isPinterest:!isExtensionPage && !(m.type==='get-queue'&&isPinterest)){respond({error:'Origem inválida.'});return;}
 writes=writes.catch(()=>{}).then(async()=>{
  const {queue=[]}=await chrome.storage.session.get('queue');
  if(m.type==='get-queue'){respond({queue:C.normalize(queue)});return}
  const action={'toggle-pin':'toggle','remove-pin':'remove','clear-queue':'clear'}[m.type];
  const result=C.change(queue,action,m.pin);
  await chrome.storage.session.set({queue:result.queue});
  respond({selected:result.selected,count:result.queue.length,queue:result.queue});
 }).catch(e=>respond({error:e.message||'Falha ao salvar seleção.'}));
 return true;
});

chrome.runtime.onMessage.addListener((m,sender,reply)=>{
 if(sender.id!==chrome.runtime.id || sender.frameId!==0)return;
 if(m.type==='open-picker' && sender.url==='http://127.0.0.1:8765/' && /^[a-f0-9-]{36}$/.test(m.request)){
  chrome.tabs.create({url:'https://www.pinterest.com/'}).then(tab=>
   chrome.storage.session.set({['picker'+tab.id]:{editor:sender.tab.id,request:m.request}})
  ).then(()=>reply({ok:true})).catch(()=>reply({ok:false}));
  return true;
 }
 if(m.type==='finish-picker' && C.pinterest(sender.url)){
  const key='picker'+sender.tab.id;
  chrome.storage.session.get(key).then(async saved=>{
   const link=saved[key];
   const query=link?'?editor='+link.editor+'&request='+link.request:'';
   await chrome.tabs.create({url:chrome.runtime.getURL('queue.html'+query)});
   reply({ok:true});
  }).catch(()=>reply({ok:false}));
  return true;
 }
});
chrome.tabs.onRemoved.addListener(id=>chrome.storage.session.remove('picker'+id));
