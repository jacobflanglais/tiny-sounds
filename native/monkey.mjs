// A synthetic animal effect for the native edition, independent of the web recording.
import {execFileSync} from 'node:child_process';
const rate=32000, out=Buffer.alloc(rate*4*2);
for(const [time,duration,pitch] of [[.12,.25,470],[.51,.21,500],[.89,.39,675],[1.42,.32,630],[2.16,.29,440],[2.59,.21,500],[2.91,.33,740],[3.37,.39,690]]){
  let phase=0;
  for(let i=0;i<duration*rate;i++){
    const t=i/rate,x=t/duration;
    phase+=2*Math.PI*pitch*(.66+.42*Math.sin(Math.PI*x)+.025*Math.sin(t*60))/rate;
    const envelope=Math.sin(Math.PI*x)**.64;
    const sample=envelope*(.42*Math.sin(phase)+.16*Math.sin(2*phase)+.055*Math.sin(3*phase));
    out.writeInt16LE(Math.round(sample*32767),2*(Math.round(time*rate)+i));
  }
}
execFileSync('ffmpeg',['-y','-loglevel','error','-f','s16le','-ar',String(rate),'-ac','1','-i','pipe:0','-b:a','96k','monkey.mp3'],{input:out});
