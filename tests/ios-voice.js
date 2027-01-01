(async()=>{
  const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const result={ok:false};
  try {
    for(let i=0;i<150&&!document.querySelector('.sound-tile');i++)await sleep(100);
    prefs.fullScreenFlash=false;
    const tile=document.querySelector('.sound-tile');
    const shadow=()=>getComputedStyle(tile.querySelector('.voice-glow'),'::before').boxShadow;
    const samples=Float32Array.from({length:120000},(_,i)=>Math.sin(i*.25)*[.05,.8,.18,.5][Math.floor(i/4000)%4]);
    const clip=ClipTools.wav({sampleRate:12000,getChannelData:()=>samples});
    playNative({},clip,{tileId:tile.dataset.id,volume:1,startFrac:0,endFrac:1},()=>true).catch(e=>result.playError=String(e));
    const values=new Set();
    for(let i=0;i<100;i++){
      await sleep(55);
      const v=Number(tile.style.getPropertyValue('--voice-level'));
      if(v>.16)values.add(v);
      if(values.size>=3 && Math.max(...values)-Math.min(...values)>.12)break;
    }
    result.levels=[...values];
    const before=shadow();
    document.documentElement.dataset.theme='ocean';
    result.theme=before!=='none' && shadow()!==before && shadow()!=='none';
    tile.click();
    await sleep(150);
    result.stopped=!tile.classList.contains('is-playing');
    enterParentMode();
    document.querySelector('#add').click();
    const button=document.querySelector('#record');
    button.classList.add('recording');
    const draw=voiceRing(button);
    const path=()=>button.querySelector('.voice-ring path').getAttribute('d');
    const start=path();
    draw(.9);
    result.ring=!!start && path()!==start && getComputedStyle(button.querySelector('.voice-ring')).display!=='none';
    result.ok=result.ring && result.stopped && result.theme && values.size>=2;
  }catch(e){result.error=String(e)}
  await window.Capacitor.Plugins.Filesystem.writeFile({directory:'CACHE',path:'voice33.json',data:JSON.stringify(result),encoding:'utf8'});
})();
