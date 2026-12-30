'use strict';
// The owner signs in through sync.js. Guest links never grant access to the account.
function setupFamily(api, owner) {
  const status=$('#family-status'), list=$('#family-links'), panel=$('#family');
  const guestURL=token=>new URL('invite.html#'+token,window.familyWebRoot || location.href).href;
  let working=false, generation=0;
  async function exchange(action,link=null,payload=null) {
    const user=owner();
    if(!user)throw new Error('Sign in to manage links.');
    const {data,error}=await api.rpc('tiny_family_exchange',{action,link,payload});
    if(owner()!==user)throw new Error('Sign-in changed. Reopen family sharing.');
    if(error)throw error;
    return data;
  }
  async function run(fn) {
    if(working)return;
    working=true; status.textContent='Working…';
    try { await fn(); }
    catch(error){status.textContent=error.message || 'Could not complete this request. Check your connection.';}
    finally {working=false;}
  }
  function action(text,fn) {
    const button=document.createElement('button');
    button.type='button'; button.className='text-button'; button.textContent=text;
    button.onclick=()=>run(fn);
    return button;
  }
  async function refresh() {
    const current=++generation;
    list.replaceChildren();
    const links=await exchange('list');
    if(current!==generation || !panel.open)return;
    for(const entry of links) {
      const row=document.createElement('section'), title=document.createElement('strong');
      const kind=entry.shared?'Board snapshot':entry.received?'Recording received':'Recording invitation';
      title.textContent=kind+' · expires '+new Date(entry.expires).toLocaleDateString();
      row.append(title);
      if(!entry.received) {
        const field=document.createElement('input');
        field.value=guestURL(entry.token);field.readOnly=true;field.setAttribute('aria-label',kind+' link');
        field.onclick=()=>field.select();
        row.append(field, action('Copy link', async()=>{
          try { await navigator.clipboard.writeText(field.value); status.textContent='Copied. Share privately with a trusted adult.'; }
          catch { field.select();status.textContent='Select Copy to share this link.'; }
        }));
      } else {
        row.append(action('Review recording',async()=>{
          const audio=await dataURLToBlob(await exchange('review',entry.token));
          const buffer=await decodeBlob(audio);
          if(buffer.duration>15.1 || buffer.duration<.08)throw new Error('This recording cannot be used.');
          const preview=document.createElement('audio'); preview.controls=true; preview.volume=.45;
          preview.src=await blobToDataURL(audio);
          const name=document.createElement('input'); name.placeholder='Name this sound'; name.maxLength=32;
          name.setAttribute('aria-label','Name this sound');
          const save=action('Save to Sounds',async()=>{
            if(!name.value.trim())throw new Error('Name the sound before saving.');
            if(customItems().length>=MAX_CUSTOM)throw new Error('Free a space in Sounds before saving.');
            // Stable id makes a retry safe if revocation lost its connection.
            const id=entry.token;
            if(!board.some(item=>item.id===id)) {
              const item={id,name:name.value.trim(),audio,photo:null,color:COLORS[0],emoji:'💛',active:false,demo:false,kind:'custom',catalogKey:null};
              if(!await commitCollection([...board,item]))throw new Error('Could not save the recording. Try again.');
            }
            preview.pause();
            save.disabled=true;
            status.textContent='Saved to Sounds. Removing the invitation…';
            await exchange('revoke',entry.token);
            await refresh();status.textContent='Saved to Sounds. The invitation is closed.';
          });
          row.querySelector('button').remove();
          row.append(preview,name,save); status.textContent='Listen before saving. Saved sounds also sync to your account.';
        }));
      }
      row.append(action('Revoke',async()=>{
        if(!confirm('Remove this link and any unsaved recording?')) { status.textContent='Invitation unchanged.';return; }
        await exchange('revoke',entry.token);await refresh();status.textContent='Link revoked.';
      }));
      list.append(row);
    }
    status.textContent=links.length?'Links expire after seven days.':'No active invitations.';
  }
  $('#open-family').onclick=()=>{panel.showModal();run(refresh);};
  $('#close-family').onclick=()=>panel.close();
  panel.onclose=()=>{generation++;list.replaceChildren();};
  $('#reload-family').onclick=()=>run(refresh);
  $('#request-recording').onclick=()=>run(async()=>{
    await exchange('create');await refresh();
  });
  $('#share-board').onclick=()=>run(async()=>{
    const items=activeItems(), revision=boardRevision, user=owner();
    if(!items.length)throw new Error('Choose sounds for play first.');
    if(!confirm('Anyone with this link can listen to and copy these names and main sounds for seven days. No photos, labels or profile information are included.\n\n'+items.map(i=>i.name).join(', '))){
      status.textContent='No link created.';return;
    }
    const snapshot=[];
    for(const item of items) {
      const ex=extrasFor(item);
      const source=await decodeBlob(item.audio);
      const start=(ex.trimStart||0)*source.duration;
      const length=Math.min(15,(ex.trimEnd??1)*source.duration-start);
      const context=new OfflineAudioContext(1,Math.floor(length*24000),24000);
      const node=context.createBufferSource(); node.buffer=source;
      const gain=context.createGain();gain.gain.value=Math.min(1,ex.volume??1);
      node.connect(gain);gain.connect(context.destination);node.start(0,start,length);
      const audio=await blobToDataURL(ClipTools.wav(await context.startRendering()));
      snapshot.push({name:item.name,emoji:effectiveEmoji(item),audio});
    }
    if(!panel.open || user!==owner() || revision!==boardRevision)throw new Error('Board changed. Review it before sharing.');
    if(new Blob([JSON.stringify(snapshot)]).size>5999000)throw new Error('Choose fewer or shorter sounds before sharing.');
    await exchange('create',null,snapshot);await refresh();
  });
}
