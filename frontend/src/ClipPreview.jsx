import React,{useEffect,useRef,useState} from 'react';

export default function ClipPreview({clip:{asset_id,start_ms,end_ms}}){
 const canvas=useRef(null);
 const [failed,setFailed]=useState(false);
 useEffect(()=>{
  const target=canvas.current, ctx=target.getContext('2d');
  ctx.clearRect(0,0,target.width,target.height);
  setFailed(false);
  let video;
  function release(){
   if(!video)return;
   video.onloadedmetadata=video.onseeked=video.onerror=null;
   video.removeAttribute('src');
   video.load();
   video=null;
  }
  const observer=new IntersectionObserver(entries=>{
   if(!entries.at(-1).isIntersecting){release();return}
   if(video)return;
   video=document.createElement('video');
   video.muted=true;
   video.playsInline=true;
   video.preload='auto';
   let index=0,count=1;
   function seek(){
    const ms=start_ms+(end_ms-start_ms)*index/count;
    video.currentTime=Math.min(ms/1000,Math.max(0,video.duration-.04));
   }
   video.onloadedmetadata=()=>{
    const ratio=video.videoWidth/video.videoHeight;
    count=Math.max(1,Math.min(6,Math.round(target.clientWidth/target.clientHeight/ratio),Math.ceil((end_ms-start_ms)/350)));
    target.width=Math.max(2,Math.round(target.clientWidth*2));
    target.height=Math.max(2,Math.round(target.clientHeight*2));
    seek();
   };
   video.onseeked=()=>{
    const w=target.width/count,h=target.height;
    const scale=Math.max(w/video.videoWidth,h/video.videoHeight);
    const sw=w/scale,sh=h/scale;
    ctx.drawImage(video,(video.videoWidth-sw)/2,(video.videoHeight-sh)/2,sw,sh,index*w,0,w,h);
    if(++index<count)seek();
    else{observer.disconnect();release()}
   };
   video.onerror=()=>{setFailed(true);observer.disconnect();release()};
   video.src='/media/'+asset_id;
  },{root:target.closest('.track'),rootMargin:'0px 160px'});
  observer.observe(target);
  return ()=>{observer.disconnect();release()};
 },[asset_id,start_ms,end_ms]);
 return <span className="filmstrip" aria-hidden="true"><canvas ref={canvas}/>{failed&&<small>Sem prévia</small>}</span>
}
