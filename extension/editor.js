if(location.origin==='http://127.0.0.1:8765'){
  document.documentElement.dataset.pinStudio='ready';
  document.addEventListener('click',event=>{
    if(!event.isTrusted || !event.target.closest('#openPinterest:enabled'))return;
    const request=document.querySelector('#openPinterest').dataset.request;
    chrome.runtime.sendMessage({type:'open-picker',request}).then(r=>{
      if(!r?.ok)window.postMessage({type:'picker-error',request},location.origin);
    });
  });
  chrome.runtime.onMessage.addListener((m,sender,reply)=>{
    if(sender.id!==chrome.runtime.id || sender.url?.split('?')[0]!==chrome.runtime.getURL('queue.html'))return;
    if(m.type==='pair-ticket'){
      (async()=>{
        const options={cache:'no-store',redirect:'error',signal:AbortSignal.timeout(5000)};
        const session=await fetch('/api/session',options);
        if(!session.ok)throw Error();
        const {token}=await session.json();
        const response=await fetch('/api/pair-ticket',{...options,method:'POST',
          headers:{'X-PinStudio-Token':token,'X-PinStudio-Extension':chrome.runtime.id}});
        if(!response.ok)return reply({error:response.status});
        reply({ticket:(await response.json()).ticket});
      })().catch(()=>reply({error:0}));
      return true;
    }
    if(sender.id===chrome.runtime.id && sender.url?.startsWith(chrome.runtime.getURL('queue.html')) && m.type==='pin-results'){
      window.postMessage(m,location.origin);
      reply(true);
    }
  });
}
