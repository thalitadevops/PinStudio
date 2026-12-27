const $=id=>document.getElementById(id);
chrome.storage.session.get('queue').then(({queue=[]})=>$('count').textContent='('+queue.length+')');
$('select').addEventListener('click',async()=>{
 try{let [tab]=await chrome.tabs.query({active:true,currentWindow:true});if(!/^https:\/\/(?:[a-z0-9-]+\.)?pinterest\.com(?:\.br)?\//i.test(tab.url||''))throw Error('Abra o Pinterest primeiro.');
 await chrome.scripting.executeScript({target:{tabId:tab.id},files:['core.js','select.js']});window.close();
 }catch(e){$('status').textContent=e.message;}
});
$('queue').addEventListener('click',()=>chrome.tabs.create({url:chrome.runtime.getURL('queue.html')}));
