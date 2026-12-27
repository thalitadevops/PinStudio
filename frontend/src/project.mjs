export const KEY='pinstudio-v02-projects';
export function clean(p){
 const clips=[],ids=new Set();let total=0;
 if(Array.isArray(p?.clips))for(const c of p.clips){
  if(!c||typeof c.id!=='string'||ids.has(c.id)||!/^[a-f0-9]{32}$/.test(c.asset_id)||!Number.isInteger(c.start_ms)||!Number.isInteger(c.end_ms)||c.start_ms<0||c.end_ms>1800000||c.end_ms-c.start_ms<100)continue;
  if(clips.length>=80||total+c.end_ms-c.start_ms>600000)break;
  clips.push({id:c.id,asset_id:c.asset_id,start_ms:c.start_ms,end_ms:c.end_ms});ids.add(c.id);total+=c.end_ms-c.start_ms;
 }
 return {id:typeof p?.id==='string'&&p.id?p.id:crypto.randomUUID(),name:typeof p?.name==='string'?p.name.slice(0,80):'Meu projeto',clips,format:['vertical','horizontal','square','vertical720'].includes(p?.format)?p.format:'vertical',soundtrack:typeof p?.soundtrack==='string'&&/^[a-f0-9]{32}$/.test(p.soundtrack)?p.soundtrack:'',original:p?.original!==false,volume:Number.isInteger(p?.volume)&&p.volume>=0&&p.volume<=100?p.volume:70};
}
export function loadProjects(raw){
 let data;
 try{data=JSON.parse(raw||'null')}catch{data=null}
 const projects=[],ids=new Set();
 if(Array.isArray(data?.projects))for(const p of data.projects){
  if(!p||typeof p!=='object')continue;
  const result=clean(p);
  if(ids.has(result.id))continue;
  ids.add(result.id);projects.push(result);
  if(projects.length>=30)break;
 }
 if(!projects.length)projects.push(clean({}));
 return {projects,active:projects.some(p=>p.id===data?.active)?data.active:projects[0].id};
}
