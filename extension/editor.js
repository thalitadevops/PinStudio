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
    if(sender.id===chrome.runtime.id && sender.url?.startsWith(chrome.runtime.getURL('queue.html')) && m.type==='pin-results'){
      window.postMessage(m,location.origin);
      reply(true);
    }
  });
}
