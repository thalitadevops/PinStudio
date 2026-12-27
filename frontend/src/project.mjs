export const KEY='pinstudio-v02-projects';
export function clean(p){
 const clips=[],ids=new Set();let total=0;
 if(Array.isArray(p?.clips))for(const c of p.clips){
  if(!c||typeof c.id!=='string'||ids.has(c.id)||!/^[a-f0-9]{32}$/.test(c.asset_id)||!Number.isInteger(c.start_ms)||!Number.isInteger(c.end_ms)||c.start_ms<0||c.end_ms>1800000||c.end_ms-c.start_ms<100)continue;
  if(clips.length>=80||total+c.end_ms-c.start_ms>1800000)break;
  clips.push({id:c.id,asset_id:c.asset_id,start_ms:c.start_ms,end_ms:c.end_ms});ids.add(c.id);total+=c.end_ms-c.start_ms;
 }
 const r=p?.musicRange;
 const musicRange=Array.isArray(r)&&r.length===2&&r.every(Number.isInteger)&&r[0]>=0&&r[1]<=1800000&&r[1]-r[0]>=100?r:null;
 return {audioVersion:2,musicRange,cleared:!clips.length&&p?.cleared===true,id:typeof p?.id==='string'&&p.id?p.id:crypto.randomUUID(),name:typeof p?.name==='string'?p.name.slice(0,80):'Meu projeto',clips,format:['vertical','horizontal','square','vertical720'].includes(p?.format)?p.format:'vertical',soundtrack:typeof p?.soundtrack==='string'&&/^[a-f0-9]{32}$/.test(p.soundtrack)?p.soundtrack:'',original:p?.original!==false,volume:Number.isInteger(p?.volume)&&p.volume>=0&&p.volume<=100?p.volume:70};
}
export function loadProjects(raw){
 let data;
 try{data=JSON.parse(raw||'null')}catch{data=null}
 const projects=[],ids=new Set();
 if(Array.isArray(data?.projects))for(const p of data.projects){
  if(!p||typeof p!=='object')continue;
  const result=clean(p);
  if(result.soundtrack && p.audioVersion!==2){
   result.original=false;
   if(result.volume===0)result.volume=70;
  }
  if(ids.has(result.id))continue;
  ids.add(result.id);projects.push(result);
  if(projects.length>=30)break;
 }
 if(!projects.length)projects.push(clean({}));
 return {projects,active:projects.some(p=>p.id===data?.active)?data.active:projects[0].id};
}


export function appendVideos(clips,videos){
 const used=new Set(clips.map(c=>c.asset_id));
 const pending=videos.filter(v=>!used.has(v.id));
 if(!pending.length)return clips;
 if(pending.some(v=>!Number.isInteger(v.duration_ms)||v.duration_ms<100))
  throw Error('H? um v?deo inv?lido ou com menos de 0,1 segundo.');
 const duration=clips.reduce((n,c)=>n+c.end_ms-c.start_ms,0)+pending.reduce((n,v)=>n+v.duration_ms,0);
 if(clips.length+pending.length>80||duration>1800000)
  throw Error('O conjunto ultrapassa 80 cortes ou 30 minutos. A timeline foi mantida.');
 return [...clips,...pending.map(v=>({id:crypto.randomUUID(),asset_id:v.id,start_ms:0,end_ms:v.duration_ms}))];
}
export function trimClip(c,edge,target,duration,room){
 const t=Math.round(target);
 if(edge==='start')return {...c,start_ms:Math.max(0,c.end_ms-room,Math.min(t,c.end_ms-100))};
 return {...c,end_ms:Math.min(duration,c.start_ms+room,Math.max(t,c.start_ms+100))};
}
