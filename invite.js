'use strict';
(async()=>{
  const get=id=>document.getElementById(id);
  const link=location.hash.slice(1);
  const status=get('status'), capture=get('capture'), send=get('send'), listen=get('listen');
  let recorder, file, timer;
  async function request(action,payload=null) {
    const {url,key}=window.TINY_SOUNDS_CLOUD;
    const res=await fetch(url+'/rest/v1/rpc/tiny_family_exchange',{
      method:'POST',headers:{apikey:key,'Content-Type':'application/json'},
      body:JSON.stringify({action,link,payload}),cache:'no-store',credentials:'omit'
    });
    if(!res.ok)throw new Error('This invitation has expired, was already used or is unavailable.');
    return res.json();
  }
  try {
    if(!/^[0-9a-f-]{36}$/i.test(link))throw new Error('Open the complete invitation link.');
    const info=await request('open');
    if(info.board) {
      get('title').textContent='Sounds from home';
      status.textContent='Tap a sound to listen. Please keep this link private.';
      const host=get('snapshot');host.hidden=false;
      const player=new Audio();player.volume=.45;
      info.board.forEach(({name,audio,emoji})=>{
        const button=document.createElement('button');button.className='button light';
        button.textContent=(emoji||'')+' '+name;
        button.onclick=()=>{
          if(player.src===audio && !player.paused){player.pause();return;}
          player.src=audio;player.play().catch(()=>status.textContent='This sound could not play.');
        };
        host.append(button);
      });
      document.addEventListener('visibilitychange',()=>{if(document.hidden)player.pause();});
      return;
    }
    if(info.received){status.textContent='Recording received. This invitation is closed.';return;}
    if(!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder)throw new Error('Use a browser that supports microphone recording.');
    get('contribute').hidden=false;
    status.textContent='Send a familiar voice to the family who invited you.';
  }catch(err){status.textContent=err.message;return;}
  function stop(){
    clearTimeout(timer);
    if(recorder?.state==='recording') recorder.stop();
    recorder?.stream.getTracks().forEach(track=>track.stop());
  }
  addEventListener('pagehide',stop);
  document.addEventListener('visibilitychange',()=>{if(document.hidden){stop();listen.pause();}});
  capture.onclick=async()=>{
    if(recorder?.state==='recording'){stop();return;}
    capture.disabled=true; send.hidden=listen.hidden=true; listen.pause();file=null;
    let stream;
    try{
      stream=await navigator.mediaDevices.getUserMedia({audio:{noiseSuppression:true}});
      if(document.hidden)throw new Error();
      const parts=[];
      recorder=new MediaRecorder(stream);
      recorder.ondataavailable=e=>parts.push(e.data);
      recorder.onstop=async()=>{
        clearTimeout(timer);
        stream.getTracks().forEach(track=>track.stop());
        capture.disabled=true;
        try {
          const {audio}=await ClipTools.extract(new Blob(parts,{type:recorder.mimeType}),0);
          const reader=new FileReader();
          file=await new Promise((resolve,reject)=>{reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(audio);});
          listen.src=file;listen.hidden=send.hidden=false;
          status.textContent='Listen first. Send only when you’re ready.';
        }catch{status.textContent='Could not read that recording. Try again.';}
        capture.textContent='Record again'; capture.disabled=false;
      };
      recorder.start();timer=setTimeout(stop,15000);
      capture.textContent='Stop recording';status.textContent='Recording…';
    }catch{stream?.getTracks().forEach(track=>track.stop());status.textContent='Allow microphone access to record.';}
    finally{capture.disabled=false;}
  };
  send.onclick=async()=>{
    if(!file)return;
    capture.disabled=send.disabled=true;listen.pause();
    try{
      await request('send',{audio:file});
      get('contribute').hidden=true;file=null;listen.removeAttribute('src');
      status.textContent='Sent for parent review. You can close this page.';
    }catch(err){status.textContent=err.message;capture.disabled=send.disabled=false;}
  };
})();
