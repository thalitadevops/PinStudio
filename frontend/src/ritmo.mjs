export function detectPeaks(samples, rate, spacing=1000) {
  const hop=Math.round(rate/100), levels=[];
  for(let i=0;i<samples.length;i+=hop){
    let power=0;
    for(let j=i;j<Math.min(i+hop,samples.length);j++)power+=samples[j]**2;
    levels.push(Math.sqrt(power/hop));
  }
  const candidates=[];
  let baseline=levels[0]||0;
  for(let i=1;i<levels.length-2;i++){
    const v=levels[i], rise=v-baseline;
    if(v>=levels[i-1] && v>=levels[i+1] && v>=levels[i+2] && rise>Math.max(.003,baseline*.35))
      candidates.push({ms:Math.round(i*hop*1000/rate),rise});
    baseline+=.08*rise;
  }
  const peaks=[];
  for(const p of candidates.sort((a,b)=>b.rise-a.rise)){
    if(p.ms>=spacing && peaks.every(t=>Math.abs(t-p.ms)>=spacing))peaks.push(p.ms);
    if(peaks.length===79)break;
  }
  return peaks.sort((a,b)=>a-b);
}

export function montage(videos,peaks,duration){
  const end=Math.min(600000,duration), cuts=[], offsets=new Map();
  let cursor=0,index=0;
  const usable=videos.filter(v=>v.duration_ms>=100);
  if(!usable.length)throw Error('Importe vídeos primeiro.');

  for(const target of [...peaks.filter(t=>t<=end-100),end]){
    while(target-cursor>=100 && cuts.length<80){
      const gap=target-cursor;
      const video=usable[index++%usable.length];
      let len=Math.min(video.duration_ms,gap);
      if(gap>len && gap-len<100 && gap>=200)len=gap-100;
      let start=offsets.get(video.id)||0;
      if(start+len>video.duration_ms)start=0;
      cuts.push({id:crypto.randomUUID(),asset_id:video.id,start_ms:start,end_ms:start+len});
      offsets.set(video.id,start+len);
      cursor+=len;
    }
  }
  return cuts;
}

export async function analyze(track,spacing,range){
  if(!track)throw Error('Escolha uma trilha sonora.');
  const [start,end]=range||[0,track.duration_ms];
  if(end-start>600000)throw Error('Selecione um trecho de até 10 minutos.');
  const response=await fetch('/media/'+track.id);
  if(!response.ok)throw Error('Não foi possível ler a trilha.');
  const context=new OfflineAudioContext(1,1,8000);
  const audio=await context.decodeAudioData(await response.arrayBuffer());
  const peaks=detectPeaks(audio.getChannelData(0).subarray(Math.round(start*audio.sampleRate/1000),Math.round(end*audio.sampleRate/1000)),audio.sampleRate,spacing);
  if(!peaks.length)throw Error('Não encontrei picos distintos. Tente outra música ou um intervalo menor.');
  return peaks;
}

