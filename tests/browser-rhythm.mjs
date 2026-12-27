import {createServer} from 'node:http';
import {existsSync,readFileSync,mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn,execFileSync} from 'node:child_process';
const root=new URL('../frontend/dist/',import.meta.url);
const portable='espelho/ffmpeg-9.1-essentials_build/bin/ffmpeg.exe';
const audio=execFileSync(existsSync(portable)?portable:'ffmpeg',['-loglevel','error','-f','lavfi','-i','sine=frequency=800:duration=4','-af',"volume=enable='gt(mod(t,1),0.08)':volume=0",'-f','wav','pipe:1']);
const track='a'.repeat(32),video='b'.repeat(32);
const server=createServer((req,res)=>{
 const send=(type,data)=>{res.setHeader('Content-Type',type);res.end(data)};
 const p=req.url;
 if(p==='/')return send('text/html; charset=utf-8',readFileSync(new URL('index.html',root),'utf8').replace('<head>',`<head><script>
 localStorage.setItem('pinstudio-v02-projects',JSON.stringify({projects:[{id:'demo',soundtrack:'${track}',original:true}]}));
 setInterval(()=>{
  const count=document.querySelectorAll('.clip').length;
  if(count&&!document.body.dataset.check){
   document.body.dataset.check=document.querySelectorAll('.clip').length+'-'+document.querySelector('.stage video')?.muted+'-'+document.querySelector('.audioTrack input[type=checkbox]')?.checked;
   const button=document.querySelector('.timelineActions button');
   window.confirm=()=>false;button.click();
   if(document.querySelectorAll('.clip').length!==count)return;
   window.confirm=()=>true;button.click();
  }
  const saved=JSON.parse(localStorage.getItem('pinstudio-v02-projects')).projects[0];
  document.body.dataset.cleared=String(!count&&saved.cleared&&saved.soundtrack==='${track}'&&saved.clips.length===0);
 },200);
 </script>`));
 if(p==='/api/session')return send('application/json','{"token":"test"}');
 if(p==='/api/assets')return send('application/json',JSON.stringify([{kind:'audio',id:track,duration_ms:4000,name:'track'},{kind:'video',id:video,duration_ms:5000,name:'clip'}]));
 if(p==='/media/'+track)return send('audio/wav',audio);
 if(/^\/assets\/[a-zA-Z0-9_-]+\.(js|css)$/.test(p))return send(p.endsWith('js')?'text/javascript':'text/css',readFileSync(new URL(p.slice(1),root)));
 res.writeHead(404);res.end();
});
server.listen(0,'127.0.0.1',()=>{
 const chrome=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless','--disable-background-networking','--no-first-run','--disable-sync','--user-data-dir='+mkdtempSync(join(tmpdir(),'PinStudio-test-')),'--virtual-time-budget=12000','--dump-dom','http://127.0.0.1:'+server.address().port+'/'],{windowsHide:true});
 let html='';chrome.stdout.on('data',b=>html+=b);chrome.stderr.resume();
 chrome.on('close',()=>{server.close();console.log(html.match(/data-check="[^"]+"/)?.[0],html.match(/role="status">([^<]*)/)?.[1]);if(!html.includes('data-cleared="true"')||!/data-check="[34]-true-false"/.test(html))process.exitCode=1});
});
