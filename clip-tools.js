'use strict';
const ClipTools = (() => {
  // Leave padding around the first and last audible frames. Keep quiet clips intact.
  function analyze(buffer) {
    const samples = buffer.getChannelData(0);
    const step = Math.max(1,Math.round(buffer.sampleRate * .02));
    const levels = [];
    for (let i=0;i<samples.length;i+=step) {
      let power = 0;
      const end = Math.min(i+step,samples.length);
      for (let j=i;j<end;j++) power += samples[j] ** 2;
      levels.push(Math.sqrt(power/(end-i)));
    }
    const peak = levels.reduce((a,b)=>Math.max(a,b),0);
    const threshold = Math.max(.008,peak*.065);
    const first = levels.findIndex(level=>level>=threshold);
    if (first<0) return {trimStart:0,trimEnd:1,volume:1};
    let last = levels.length-1;
    while (levels[last]<threshold) last--;
    const pad = Math.ceil(.12*buffer.sampleRate);
    const trimStart = Math.max(0,Math.min(.9,(first*step-pad)/samples.length));
    const trimEnd = Math.min(1,Math.max(trimStart+.1,((last+1)*step+pad)/samples.length));
    const audible = levels.filter(level=>level>=threshold);
    const rms = Math.sqrt(audible.reduce((sum,v)=>sum+v*v,0)/audible.length);
    const volume = Math.round(20*Math.max(.2,Math.min(1.5,.13/rms)))/20;
    return {trimStart,trimEnd,volume};
  }
  // A gradual gate reduces room tone during pauses without cutting consonants.
  function softenPauses(buffer) {
    const x=buffer.getChannelData(0), width=Math.max(1,Math.round(buffer.sampleRate*.02));
    const levels=[];
    for (let i=0;i<x.length;i+=width) {
      let sum=0;
      for (let j=i;j<Math.min(x.length,i+width);j++) sum+=x[j]*x[j];
      levels.push(Math.sqrt(sum/Math.min(width,x.length-i)));
    }
    const sorted=levels.slice().sort((a,b)=>a-b);
    const floor=sorted[Math.floor(sorted.length*.2)], peak=sorted.at(-1);
    if (!peak || floor>=peak*.4) return buffer;
    const threshold=Math.max(peak*.035,Math.min(peak*.25,floor*2.2));
    let gain=1;
    for (let i=0;i<x.length;i++) {
      const k=Math.floor(i/width);
      const rms=Math.max(levels[k],levels[k+1]||0,levels[k-1]||0);
      const desired=.18+.82*Math.max(0,Math.min(1,(rms/threshold-.5)*2));
      gain+=(desired-gain)/(buffer.sampleRate*(desired>gain ? .003 : .07));
      x[i]*=gain;
    }
    return buffer;
  }
  function variation(buffer,{trimStart,trimEnd,volume}) {
    const data=buffer.getChannelData(0);
    const part=data.slice(Math.floor(data.length*trimStart),Math.ceil(data.length*trimEnd));
    for(let i=0;i<part.length;i++) part[i]=Math.max(-.95,Math.min(.95,part[i]*volume));
    return wav({sampleRate:buffer.sampleRate,getChannelData:()=>part});
  }
  function wav(buffer) {
    const samples=buffer.getChannelData(0), size=samples.length*2;
    const bytes=new ArrayBuffer(44+size), view=new DataView(bytes);
    const write=(offset,str)=>[...str].forEach((c,i)=>view.setUint8(offset+i,c.charCodeAt(0)));
    write(0,'RIFF'); view.setUint32(4,36+size,true); write(8,'WAVEfmt ');
    view.setUint32(16,16,true); view.setUint16(20,1,true); view.setUint16(22,1,true);
    view.setUint32(24,buffer.sampleRate,true); view.setUint32(28,buffer.sampleRate*2,true);
    view.setUint16(32,2,true); view.setUint16(34,16,true);
    write(36,'data'); view.setUint32(40,size,true);
    for (let i=0;i<samples.length;i++) view.setInt16(44+2*i,Math.round(32767*Math.max(-1,Math.min(1,samples[i]))),true);
    return new Blob([bytes],{type:'audio/wav'});
  }
  async function extract(file,start) {
    if (!file.size || file.size>25*1024*1024) throw new Error('Choose a file under 25 MB.');
    // Decode at the target rate and save only the selected audio segment.
    const rate=24000;
    let decoded;
    try { decoded=await new OfflineAudioContext(1,1,rate).decodeAudioData(await file.arrayBuffer()); }
    catch { throw new Error('No supported audio track found. Try WAV, MP3 or a video with AAC audio.'); }
    if (!Number.isFinite(start) || start<0 || decoded.duration-start<.08) throw new Error('Choose a start time within this clip.');
    const duration=Math.min(15,decoded.duration-start);
    const context=new OfflineAudioContext(1,Math.floor(rate*duration),rate);
    const source=context.createBufferSource();
    source.buffer=decoded;
    source.connect(context.destination);
    source.start(0,start,duration);
    const buffer=await context.startRendering();
    return {audio:wav(buffer),buffer};
  }
  return {analyze,wav,extract,softenPauses,variation};
})();
if (typeof module!=='undefined') module.exports=ClipTools;
