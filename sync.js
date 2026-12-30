'use strict';
// Private cloud manifests + immutable media; local IndexedDB remains the play source.
window.TinySoundsSync = (() => {
  const el = id => document.getElementById(id);
  const BUCKET = 'tiny-sounds-media';
  let api, adapter, session = null, running = false, timer, conflict = null, authBusy = false, generation = 0;
  let recovery = false, muted = false;
  const extraFiles = ex => [ex?.spokenLabel, ...(ex?.extraClips || []).map(c=>c.audio)].filter(Boolean);
  const mediaPaths = items => new Set(items.flatMap(item => [item.audio?.path,item.photo?.path,...extraFiles(item.extras).map(file=>file.path)].filter(Boolean)));
  const offline = () => !navigator.onLine;
  const isLocalBusy = () => adapter?.busy() || false;
  const message = text => { el('sync-status').textContent = text; };
  const error = text => { el('sync-error').textContent = text || ''; el('sync-error').hidden = !text; };
  const fail = (text,code) => Object.assign(new Error(text),{code});
  function describe(err) {
    if(offline() || err?.message?.match(/fetch|network|abort|timeout/i)) return 'Saved on this device. Sync will retry when your connection returns.';
    if(err?.code==='LOCAL_CHANGED' || err?.code==='LOCAL_BUSY') return 'Your latest changes are saved here. Sync will retry shortly.';
    if(err?.status===403 || err?.statusCode==='403') return 'Sync access or storage limit reached. Your board is still saved on this device.';
    if(err?.status===401 || /JWT|refresh token|session|sign in/i.test(err?.message || '')) return 'Please sign in again to continue syncing. Your local board is safe.';
    return err?.message || 'Could not sync. Your board is still saved on this device.';
  }
  // Persist the selected board with its local revision, scoped to the signed-in editor.
  function boardOwner() {
    const actor=session?.user.id;
    if(!actor)return null;
    const meta=adapter.snapshot().meta;
    return meta.editor===actor ? meta.owner : actor;
  }
  const shared=()=>Boolean(session && boardOwner()!==session.user.id);
  const editorId=owner=>owner===session.user.id ? undefined : session.user.id;

  async function switchBoard(owner,label) {
    if(running || !session || offline() || isLocalBusy())return showMembershipError('Finish editing and connect before switching.');
    const snap=adapter.snapshot(), gen=generation;
    if(snap.meta.dirty && !shared())return showMembershipError('Sync your changes before switching boards.');
    if(!confirm('Open '+label+'? This replaces the board on this device and keeps a local backup. '+(snap.meta.dirty?'Unsynced edits will only be in the backup. ':'')+'Changes will sync to everyone on that board.'))return;
    running=true;controls();
    try {
      await adapter.checkCurrent(snap.revision);
      const remote=await readCloud(owner);
      if(!remote)throw fail('Board unavailable. Check your membership.');
      const {items,profile}=await decodeCloud(remote,snap,owner);
      if(gen!==generation || snap.revision!==adapter.snapshot().revision)throw fail('Board changed. Open it again.');
      await adapter.replace(items,{owner,editor:editorId(owner),remoteRevision:remote.revision,base:remote.items,dirty:false,lastSync:Date.now()},snap.revision,true,profile);
      conflict=null;error('');message('Now editing '+label+'.');
      el('editors').close();
    } catch(err){showMembershipError(describe(err));}
    finally {running=false;controls();schedule();}
  }
  function showMembershipError(text) {el('editors-status').textContent=text;}
  function renderEditors(entries) {
    const list=el('editors-list');
    list.replaceChildren();
    function row(title,buttons) {
      const section=document.createElement('section'), name=document.createElement('strong');
      name.textContent=title;section.append(name);
      for(const [label,action] of buttons){
        const button=document.createElement('button');
        button.type='button';button.className='button light';button.textContent=label;button.onclick=action;
        section.append(button);
      }
      list.append(section);
    }
    const actor=session.user.id;
    row(shared()?'My board':'My board · Editing',shared()?[['Open my board',()=>switchBoard(actor,'my board')]]:[]);
    for(const entry of entries) {
      const mine=entry.owner===actor, current=entry.owner===boardOwner()&&!mine;
      const buttons=[];
      if(!mine && !entry.accepted) buttons.push(['Accept invitation',()=>memberships('accept',entry.id)]);
      if(!mine && entry.accepted && !current) buttons.push(['Open board',()=>switchBoard(entry.owner,entry.email+'’s board')]);
      const remove=mine?(entry.accepted?'Remove editor':'Cancel invitation'):(entry.accepted?'Leave board':'Decline');
      buttons.push([remove,()=>{if(confirm(remove+' · '+entry.email+'? Local copies will remain.'))memberships('remove',entry.id);}]);
      row(entry.email+' · '+(mine?(entry.accepted?'Can edit my board':'Invitation pending'):(current?'Editing':entry.accepted?'Shared with me':'Invited you to edit')),buttons);
    }
  }
  let membershipRequest=0;
  async function memberships(action='list',invitation=null) {
    const request=++membershipRequest, gen=generation;
    const address=action==='invite'?el('editor-address').value.trim():null;
    const panel=el('editors');
    const lock=busy=>panel.querySelectorAll('button:not(#editors-close)').forEach(b=>b.disabled=busy);
    lock(true);showMembershipError('Checking access…');
    try {
      const {data,error:err}=await api.rpc('tiny_editors',{action,invitation,address});
      if(request!==membershipRequest || gen!==generation)return;
      if(err)throw err;
      renderEditors(data);
      el('editor-address').value='';
      showMembershipError(action==='invite'?'Invitation listed. Ask them to sign in and open Family editors.':action==='accept'?'Accepted. Choose Open board to start editing.':'');
    }catch(err){if(request===membershipRequest && gen===generation)showMembershipError(describe(err));}
    finally{if(request===membershipRequest)lock(false);}
  }
  let undo=null;
  function offerUndo(device,account,result){
    undo={device,account,owner:boardOwner()};
    el('sync-result').textContent=result;
    el('undo-device').hidden=!device;
    el('undo-account').hidden=!account;
    el('sync-undo').hidden=!device && !account;
  }
  function renderReview(local,cloud){
    const available=Boolean(local?.length && cloud.length);
    const panel=el('sync-review');
    panel.hidden=!available;
    el('sync-summary').open=true;
    el('sync-use-cloud').hidden=!cloud.length;
    panel.open=false;
    if(!available){el('merge-items').replaceChildren?.();return;}
    const choices=new Map(), list=el('merge-items'), layout=el('merge-layout');
    list.replaceChildren();
    layout.value='device';
    for(const {id,device,account} of BoardSync.review(local,cloud)){
      const row=document.createElement('label');
      if(device && account){
        const select=document.createElement('select');
        const describeItem=i=>i.name+(i.photo?' · picture':'')+(i.extras?.spokenLabel?' · spoken name':'');
        select.add(new Option('Choose a version…',''));
        select.add(new Option('Device · '+describeItem(device),'device'));
        select.add(new Option('Synced · '+describeItem(account),'account'));
        select.onchange=()=>{choices.set(id,select.value);update();};
        row.append(BoardSync.differences([device],[account])[0] || device.name,select);
      } else {
        const check=document.createElement('input');
        check.type='checkbox';check.checked=true;
        check.onchange=()=>{choices.set(id,check.checked?'keep':'omit');update();};
        row.append(check,(device?'Device only · ':'Synced only · ')+(device||account).name);
      }
      list.append(row);
    }
    function update(){
      const button=el('sync-use-merge');
      try{
        conflict.combined=BoardSync.combine(local,cloud,layout.value,choices);
        const count=conflict.combined.filter(i=>i.active).length;
        el('merge-count').textContent=conflict.combined.length+' sounds · '+count+' on Play';
        button.disabled=running;
      }catch(err){
        conflict.combined=null;
        el('merge-count').textContent=err.message;
        button.disabled=true;
      }
    }
    layout.onchange=update;
    update();
  }
  async function backupRemote(remote,snap,gen,userId){
    const alternate=await decodeCloud(remote,snap);
    if(!snapshotStill(snap,gen,userId))throw fail('This device changed while syncing.','LOCAL_CHANGED');
    return adapter.backup({items:alternate.items,...(alternate.profile || {prefs:{},customPresets:[],itemExtras:{}})},'Synced before review');
  }
  async function applyCombined(items,remote,snap,gen,userId){
    const {items:decoded,profile}=await decodeCloud({items},snap);
    const account=await backupRemote(remote,snap,gen,userId);
    if(!snapshotStill(snap,gen,userId))throw fail('This device changed while syncing.','LOCAL_CHANGED');
    const device=await adapter.replace(decoded,{owner:userId,editor:editorId(userId),remoteRevision:remote.revision,
      base:remote.items,dirty:true},snap.revision,true,profile,'Device before review');
    conflict=null;
    offerUndo(device,account,'Combined '+decoded.length+' sounds on this device. Undo by restoring either version.');
    message('Combined locally. Saving to the synced board…');
    const next=adapter.snapshot();
    if(gen===generation && boardOwner()===userId && next.revision===snap.revision+1)
      await pushCloud(remote,next,false,gen,userId);
  }
  function controls() {
    const signed = Boolean(session);
    el('sync-login').hidden = signed || recovery;
    el('sync-connected').hidden = !signed || recovery;
    el('sync-recovery').hidden = !recovery;
    el('sync-account').textContent = signed ? `Signed in as ${session.user.email || 'your account'}` : '';
    if(shared())el('sync-account').textContent+=' · Editing a shared board';
    el('editors-open').disabled=running || authBusy;
    el('sync-undo').hidden=!signed || !!conflict || !undo || undo.owner!==boardOwner();
    el('undo-device').disabled=el('undo-account').disabled=running || authBusy;
    el('sync-use-merge').disabled=running || !conflict?.combined;
    el('merge-items').inert=running;
    el('merge-layout').disabled=running;
    el('sync-status').setAttribute?.('aria-busy',String(running));
    el('sync-conflict').hidden = !conflict || !signed;
    for(const id of ['sync-now','sync-use-local','sync-use-cloud','sync-sign-out','sync-restore']) el(id).disabled = running || authBusy;
    for(const id of ['sync-sign-in','sync-sign-up','sync-google','sync-forgot']) el(id).disabled = authBusy;
    const meta = adapter.snapshot().meta;
    const linked = signed && meta.owner === boardOwner();
    const issue = !el('sync-error').hidden && el('sync-error').textContent;
    const badge = el('sync-badge');
    badge.textContent = offline() ? 'Offline' : recovery ? 'Reset password' : issue ? 'Sync issue' : conflict ? 'Compare' :
      !signed ? 'Account' : running ? 'Syncing…' : !linked || meta.dirty ? 'Pending' : 'Synced';
    badge.className = issue || conflict ? 'attention' : '';
    el('sync-last').textContent = linked && meta.lastSync ? 'Last synced ' + new Date(meta.lastSync).toLocaleString() : '';
    el('sync-now').disabled = running || authBusy || Boolean(conflict) || offline();

  }
  function schedule(delay=700) {
    clearTimeout(timer); if(document.hidden || !adapter || !session || recovery || muted)return;
    timer=setTimeout(()=>cycle(),delay);
  }
  function snapshotStill(snap,gen,userId) {
    return gen===generation && boardOwner()===userId && adapter.snapshot().revision===snap.revision;
  }
  async function readCloud(owner=boardOwner()) {
    const {data,error:err}=await api.from('tiny_sound_boards').select('revision,items,updated_at').eq('user_id',owner).maybeSingle();
    if(err)throw err;return data;
  }
  function validateManifest(items,userId) {
    if(!Array.isArray(items)||items.length>50)throw fail('The account board is not a supported Tiny Sounds board.');
    const ids=new Set();
    TinyLibrary.assertLimits(items);
    return items.map(item=>{
      if(typeof item.id!=='string'||!/^[0-9a-f-]{36}$/i.test(item.id)||ids.has(item.id)||typeof item.name!=='string'||!item.name.trim()||item.name.length>32||!/^#[0-9a-f]{6}$/i.test(item.color)||typeof item.emoji!=='string'||item.emoji.length>16)throw fail('An account button could not be read. Your local board is unchanged.');
      ids.add(item.id);
      if(item.active!==undefined&&typeof item.active!=='boolean')throw fail('An account play selection could not be read.');
      if(item.kind!==undefined&&!['library','custom'].includes(item.kind))throw fail('An account sound type could not be read.');
      if(item.audio?.builtin && (item.kind!=='library'||item.catalogKey!==item.audio.builtin||!TinyLibrary.byKey.has(item.catalogKey)||item.photo))throw fail('Update this app to use the account sound library.');
      if (item.extras && (!Array.isArray(item.extras.extraClips) || item.extras.extraClips.length>2 || extraFiles(item.extras).some(f=>f.builtin || !f.type?.startsWith('audio/')))) throw fail('Invalid account clips.');
      for(const file of [item.audio,item.photo,...extraFiles(item.extras)].filter(file=>file&&!file.builtin)){
        if(typeof file.path!=='string'||!new RegExp(`^${userId}/[0-9a-f]{64}\\.bin$`).test(file.path)||typeof file.type!=='string'||!/^(audio\/[a-z0-9.+-]+|image\/jpeg)(;.*)?$/i.test(file.type))throw fail('An account recording or photo could not be read.');
      }
      if(!item.audio)throw fail('An account button is missing its recording.');
      return {...item};
    });
  }
  const unreadable = err => err?.name === 'NotFoundError' || err?.name === 'NotReadableError';
  async function decodeCloud(remote,local,userId=boardOwner()) {
    const items=validateManifest(remote.items,userId), cache=new Map();
    for(const item of local.items)for(const blob of [TinyLibrary.isLibrary(item)?null:item.audio,item.photo,...extraFiles(local.itemExtras?.[item.id])].filter(Boolean)){
      if(!(blob instanceof Blob))continue;
      // Local files only save a download. A missing file must not block the account board.
      try{cache.set(await filePath(blob,userId),blob);}
      catch(err){if(!unreadable(err))throw err;}
    }
    async function download(info){
      if(!info)return null;if(info.builtin)return TinyLibrary.audio(info.builtin);if(cache.has(info.path))return cache.get(info.path);
      const {data,error:err}=await api.storage.from(BUCKET).download(info.path);if(err)throw err;
      if(data.size>5242880)throw fail('A synced file exceeds the supported size.');
      const blob=new Blob([data],{type:info.type});
      if(await filePath(blob,userId)!==info.path)throw fail('A synced file did not pass its integrity check. Please sync again.');
      cache.set(info.path,blob);return blob;
    }
    const result=[], itemExtras={};
    for(const {settings, extras, ...item} of items){
      result.push({...item,audio:await download(item.audio),photo:await download(item.photo)});
      if(extras) itemExtras[item.id]={
        ...extras, spokenLabel:await download(extras.spokenLabel),
        extraClips:await Promise.all(extras.extraClips.map(async c=>({id:c.id,audio:await download(c.audio)})))
      };
    }
    const settings=items[0]?.settings;
    if(!settings && Object.keys(itemExtras).length)throw fail('Missing sync settings. Your board is unchanged.');
    const profile=settings ? {prefs:settings.prefs,customPresets:settings.customPresets,itemExtras} : null;
    if(profile)BoardSync.validateProfile(profile);
    return {items:TinyLibrary.normalize(result),profile};
  }
  async function filePath(blob,userId) {
    const digest=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer());
    return `${userId}/${[...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,'0')).join('')}.bin`;
  }
  async function encodeLocal(snap,remote,uploaded) {
    const items=snap.items;
    const userId=boardOwner();
    const known=mediaPaths(remote?.items || []), result=[];
    async function upload(item,field){
      let blob=item[field],path;
      if(!(blob instanceof Blob)||!blob.size||blob.size>5242880)throw fail('A photo or recording is empty or too large to sync (5 MB maximum per file).');
      try{
        path=await filePath(blob,userId);
      }catch(err){
        if(!unreadable(err))throw err;
        const recovered=field==='audio' && adapter.recoverAudio?.(item);
        if(!recovered){
          const action=field==='audio'?'Re-record the sound':field==='photo'?'Replace the photo':'Replace the clip';
          throw fail(`Couldn’t read the ${field==='audio'?'recording':field==='photo'?'photo':'extra clip'} for “${item.name}” on this device. ${action} or remove the button to sync.`);
        }
        blob=recovered;
        path=await filePath(blob,userId);
      }
      const type=blob.type || 'audio/webm';
      if(boardOwner()!==userId)throw fail('Sign-in changed during sync.','LOCAL_CHANGED');
      if(uploaded && !known.has(path)){
        const {error:err}=await api.storage.from(BUCKET).upload(path,blob,{contentType:type.split(';')[0],upsert:false,cacheControl:'3600'});
        if(err && String(err.statusCode || err.status)!=='409' && !/already exists|duplicate/i.test(err.message))throw err;
        known.add(path);if(!err)uploaded.add(path);
      }
      return {path,type};
    }
    TinyLibrary.assertLimits(items);
    for(const item of items){
      const library=TinyLibrary.isLibrary(item);
      const audio=library?{builtin:item.catalogKey,version:TinyLibrary.byKey.get(item.catalogKey).version,type:'audio/mpeg'}:await upload(item,'audio'),photo=item.photo?await upload(item,'photo'):null;
      result.push({id:item.id,name:item.name,emoji:item.emoji||'☺',color:item.color,demo:Boolean(item.demo),demoKey:item.demoKey||null,demoVersion:item.demoVersion||null,kind:library?'library':'custom',catalogKey:library?item.catalogKey:null,active:item.active!==false,audio,photo});
      const ex=snap.itemExtras?.[item.id];
      if(ex){
        const extraClips=[];
        for(const clip of ex.extraClips || [])extraClips.push({id:clip.id,audio:await upload({name:item.name,clip:clip.audio},'clip')});
        const spokenLabel=ex.spokenLabel?await upload({name:item.name,clip:ex.spokenLabel},'clip'):null;
        result.at(-1).extras={...ex,extraClips,spokenLabel};
      }
    }
    if(result.length && snap.prefs)result[0].settings={prefs:snap.prefs,customPresets:snap.customPresets};
    return result;
  }
  async function cleanup(oldItems,newItems) {
    const used=mediaPaths(newItems), retired=[...mediaPaths(oldItems || [])].filter(path=>!used.has(path));
    // Server policies refuse to delete anything referenced by the latest account board.
    if(retired.length)await api.storage.from(BUCKET).remove(retired);
  }
  async function takeCloud(remote,snap,backup,gen,userId,reviewed=false) {
    const {items,profile}=remote?await decodeCloud(remote,snap):{items:TinyLibrary.normalize([])};
    if(!snapshotStill(snap,gen,userId))throw fail('This device changed while syncing.','LOCAL_CHANGED');
    const previous=await adapter.replace(items,{owner:userId,editor:editorId(userId),remoteRevision:remote?.revision||0,dirty:!remote,base:remote?.items,lastSync:Date.now()},snap.revision,backup?snap.items:null,profile,reviewed?'Device before review':undefined);
    if(reviewed)offerUndo(previous,null,'Using the synced board. Your previous device board was saved.');
    conflict=null;error('');message(remote?'Up to date. Your buttons are available on your signed-in devices.':'Empty account board selected. Syncing your choice…');
  }
  async function pruneOrphans(remoteItems,userId) {
    const referenced=mediaPaths(remoteItems || []), files=[];
    for(let page=0;page<10;page++){
      const {data,error:err}=await api.storage.from(BUCKET).list(userId,{limit:100,offset:page*100,sortBy:{column:'name',order:'asc'}});
      if(err)throw err;
      for(const file of data)if(file.id && /^[0-9a-f]{64}\.bin$/.test(file.name))files.push(`${userId}/${file.name}`);
      if(data.length<100)break;
    }
    if(boardOwner()!==userId)throw fail('Sign-in changed during sync.','LOCAL_CHANGED');
    const paths=files.filter(path=>!referenced.has(path));
    for(let i=0;i<paths.length;i+=100){const {error:err}=await api.storage.from(BUCKET).remove(paths.slice(i,i+100));if(err)throw err;}
  }
  async function pushCloud(remote,snap,saveAlternate,gen,userId) {
    const uploaded=new Set();let committed=false,previous;
    try{
      if(saveAlternate && remote)previous=await backupRemote(remote,snap,gen,userId);
      // Recover quota consumed by interrupted uploads, including earlier browser sessions.
      if(!shared())await pruneOrphans(remote?.items,userId);
      const items=await encodeLocal(snap,remote,uploaded);
      if(new Blob([JSON.stringify(items)]).size>131072)throw fail('The board is too large to sync. Remove unused presets and try again.');
      if(!snapshotStill(snap,gen,userId))throw fail('This device changed while syncing.','LOCAL_CHANGED');
      await adapter.checkCurrent(snap.revision);
      const {data,error:err}=await api.rpc(shared()?'tiny_save_shared':'tiny_sounds_save_board',{...(shared()?{v_user:userId}:{}),p_expected_revision:remote?.revision||0,p_items:items});
      if(err){if(err.code==='PT409')throw fail('The account board changed again. Please choose a version.','CONFLICT');throw err;}
      committed=true;
      if(gen!==generation || boardOwner()!==userId)return;
      await adapter.markUploaded(snap.revision,userId,data.revision,items,editorId(userId));
      conflict=null;error('');message(adapter.snapshot().meta.dirty?'Newer changes are saved here and waiting to sync.':'Up to date. Your buttons are available on your signed-in devices.');
      if(previous)offerUndo(null,previous,'This device’s board is now synced. The previous synced board was saved.');
      if(!shared())await cleanup(remote?.items,items).catch(()=>{});
    }finally{
      if(!shared() && !committed && uploaded.size && boardOwner()===userId)await api.storage.from(BUCKET).remove([...uploaded]).catch(()=>{});
    }
  }
  async function compare(remote,snap,userId,gen,canMerge) {
    let local;
    try { local=await encodeLocal(snap,remote,null); }
    catch(err) {
      // An unreadable device file must not prevent choosing the account board.
      if(!snapshotStill(snap,gen,userId))return;
      error(describe(err));
    }
    if(!snapshotStill(snap,gen,userId))throw fail('Changes pending.','LOCAL_CHANGED');
    const cloud=remote?.items || [];
    const merged=canMerge && local && BoardSync.merge(snap.meta.base,local,cloud);
    if(merged){
      await applyCombined(merged,remote,snap,gen,userId);
      return;
    }
    el('sync-differences').textContent=local ? BoardSync.differences(local,cloud).join('\n') || 'Both boards have the same sounds.' : 'Some files could not be compared.';

    conflict={remote,snapshotRevision:snap.revision,userId};
    renderReview(local,cloud);
    el('sync-conflict-message').textContent=`This device · ${snap.items.length} sounds. Synced board · ${cloud.length} sounds.`;
    message('Sync paused. Review the differences when you’re ready.');controls();
  }
  async function cycle(choice) {
    if(document.hidden || !adapter || !session || running || recovery || muted)return;
    if(offline()){message('Offline. Your board plays here; changes will sync when you reconnect.');controls();return;}
    if(isLocalBusy()){schedule(1500);return;}
    if(conflict && !choice && conflict.snapshotRevision===adapter.snapshot().revision){controls();return;}
    running=true;error('');controls();
    if(choice){
      message('Checking the latest versions and saving backups…');
      if(el('account').open)el('sync-status').scrollIntoView({block:'nearest'});
    }
    const gen=generation,userId=boardOwner();let snap;
    try{
      await adapter.checkCurrent();snap=adapter.snapshot();
      const remote=await readCloud();
      if(!remote && shared())throw fail('Shared board unavailable. Open Family editors to return to your board. This device keeps its local copy.');
      if(!snapshotStill(snap,gen,userId))throw fail('This device changed while syncing.','LOCAL_CHANGED');
      const linked=snap.meta.owner===userId;
      if(choice && (!conflict || conflict.userId!==userId || conflict.snapshotRevision!==snap.revision || conflict.remote?.revision!==remote?.revision)){
        await compare(remote,snap,userId,gen,false);
        message('A board changed. Review the updated differences before choosing.');
      }
      else if(choice==='merge' && conflict.combined){
        await applyCombined(conflict.combined,remote,snap,gen,userId);
      }
      else if(choice==='cloud'){await takeCloud(remote,snap,true,gen,userId,true);}
      else if(choice==='local'){await pushCloud(remote,snap,true,gen,userId);}
      else if(!linked){
        const starters=!snap.meta.owner&&!snap.meta.dirty&&!snap.customPresets?.length&&!Object.keys(snap.itemExtras || {}).length&&TinyLibrary.isStarter(snap.items);
        if(remote && starters)await takeCloud(remote,snap,true,gen,userId);
        else if(!remote && !snap.meta.owner)await pushCloud(remote,snap,false,gen,userId);
        else await compare(remote,snap,userId,gen,false);
      }else if(!remote && snap.meta.remoteRevision){
        // A missing cloud row must never silently replace a linked local board.
        await compare(null,snap,userId,gen,false);
      }else if(snap.meta.dirty){
        if((remote?.revision||0)!==(snap.meta.remoteRevision||0))await compare(remote,snap,userId,gen,true);
        else await pushCloud(remote,snap,false,gen,userId);
      }else if((remote?.revision||0)!==(snap.meta.remoteRevision||0))await takeCloud(remote,snap,true,gen,userId);
      else {
        if(!snap.meta.base || !snap.meta.lastSync)await adapter.markUploaded(snap.revision,userId,remote?.revision||0,remote?.items || [],editorId(userId));
        error('');message('Up to date. Your buttons are available on your signed-in devices.');}
    }catch(err){
      if(gen===generation){
        if(err.code==='LOCAL_STALE'){muted=true;error(err.message);message('Reopen this window to sync its latest saved board.');}
        else if(err.code==='CONFLICT'){conflict=null;message(err.message);schedule(300);}
        else{error(describe(err));message('Your local board is ready to play.');}
      }
    }finally{
      running=false;controls();await refreshBackup();
      if(choice && el('account').open){
        const focus=!el('sync-error').hidden?'sync-error':conflict?'sync-conflict':'sync-status';
        el(focus).scrollIntoView({block:'nearest'});
      }
      if(session&&!conflict)schedule(adapter.snapshot().meta.dirty && el('sync-error').hidden ? 2500 : 30000);
    }
  }
  async function refreshBackup(){
    if(!adapter?.history)return;
    const entries=await adapter.history(), list=el('backup-history');
    const selected=el('account').open ? list.value : '';
    list.replaceChildren();
    for(const entry of entries){
      const label=entry.time ? new Date(entry.time).toLocaleString(undefined,{dateStyle:'short',timeStyle:'medium'})+' · '+entry.count+' sounds' : 'Previous board (sounds only)';
      list.add(new Option((entry.label?entry.label+' · ':'')+label,entry.key));
    }
    if(entries.some(entry=>entry.key===selected))list.value=selected;
    el('history-controls').hidden=!entries.length;
  }
  async function authenticate(mode) {
    if(authBusy)return;if(offline()){error('Connect to the internet to sign in. Your saved board still works offline.');return;}
    const email=el('sync-email').value.trim(),password=el('sync-password').value;
    if(!el('sync-email').reportValidity() || (mode!=='forgot'&&!el('sync-password').reportValidity()))return;
    authBusy=true;controls();error('');
    try{
      const redirect=window.familyWebRoot || new URL('./',location.href).href;
      let result;
      if(mode==='signup')result=await api.auth.signUp({email,password,options:{emailRedirectTo:redirect}});
      else if(mode==='forgot')result=await api.auth.resetPasswordForEmail(email,{redirectTo:redirect});
      else result=await api.auth.signInWithPassword({email,password});
      if(result.error)throw result.error;
      if(mode==='signup'&&!result.data.session)message('Check your email to confirm your account, then return here to sign in.');
      if(mode==='forgot')message('Check your email for a password reset link.');
      el('sync-password').value='';
    }catch(err){error(describe(err));}finally{authBusy=false;controls();}
  }
  async function start(localAdapter) {
    adapter=localAdapter;
    el('open-account').onclick=()=>{ el('backup-history').selectedIndex=-1; el('account').showModal(); return refreshBackup(); };
    el('close-account').onclick=()=>el('account').close();
    el('sync-later').onclick=()=>el('account').close();
    el('sync-use-merge').onclick=()=>conflict?.combined && cycle('merge');
    for(const key of ['device','account'])el('undo-'+key).onclick=async()=>{
      if(running || !undo?.[key] || undo.owner!==boardOwner() || conflict)return;
      if(!confirm('Restore the previous '+(key==='device'?'device':'synced')+' board for everyone using this board? Your current version will be backed up first.'))return;
      running=true;controls();
      try{
        await adapter.restore(undo[key]);
        undo=null;error('');message('Restored on this device. Waiting to sync.');
        await refreshBackup();schedule(0);
      }catch(err){error(describe(err));}
      finally{running=false;controls();}
    };
    el('sync-restore').onclick=async()=>{
      if(running || !confirm('Restore this backup? Your current board will be saved first.'))return;
      try{
        await adapter.restore(el('backup-history').value);
        await refreshBackup();error('');message('Previous board restored on this device.');schedule();
      }catch(err){error(describe(err));}
    };
    await refreshBackup();
    if(!window.supabase?.createClient || !window.TINY_SOUNDS_CLOUD){message('Private sync is unavailable. Your local board still works.');return;}
    const timeoutFetch=(input,init={})=>{
      const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
      const onAbort=()=>controller.abort();init.signal?.addEventListener('abort',onAbort,{once:true});
      return fetch(input,{...init,signal:controller.signal}).finally(()=>{clearTimeout(timer);init.signal?.removeEventListener('abort',onAbort);});
    };
    if(window.iosRedirecting)return;
    api=window.supabase.createClient(TINY_SOUNDS_CLOUD.url,TINY_SOUNDS_CLOUD.key,{auth:{storageKey:'tiny-sounds-auth-v1',flowType:'pkce',persistSession:true,autoRefreshToken:true,detectSessionInUrl:!window.localEdition},global:{fetch:timeoutFetch}});
    el('editors-open').onclick=()=>{
      el('editors-list').replaceChildren();
      el('editors').showModal();
      memberships();
    };
    el('editors-close').onclick=()=>el('editors').close();
    el('invite-editor').onsubmit=e=>{e.preventDefault();memberships('invite');};
    if(typeof setupFamily==='function')setupFamily(api,()=>session?.user.id);
    el('sync-login').onsubmit=e=>{e.preventDefault();authenticate('signin');};
    el('sync-sign-up').onclick=()=>authenticate('signup');el('sync-forgot').onclick=()=>authenticate('forgot');
    el('sync-google').onclick=async()=>{
      if(authBusy)return;
      authBusy=true;controls();error('');
      try {
        const native=!!window.localEdition;
        const redirectTo=window.familyWebRoot || new URL('./',location.href).href;
        const {data,error:err}=await api.auth.signInWithOAuth({provider:'google',options:{redirectTo,skipBrowserRedirect:native}});
        if(err)throw err;
        if(native){
          const bridge=window.Capacitor?.Plugins?.GoogleLogin;
          if(!bridge?.open)throw fail('Update the iOS project for Google sign-in.');
          const challenge=new URL(data.url).searchParams.get('code_challenge');
          if(!/^[\w-]{43}$/.test(challenge))throw fail('Secure sign-in unavailable. Try again.');
          const {code}=await bridge.open({challenge});
          const result=await api.auth.exchangeCodeForSession(code);
          if(result.error)throw result.error;
        }
      }catch(err){error(describe(err));}
      finally{authBusy=false;controls();}
    };
    el('sync-now').onclick=()=>cycle();el('sync-use-local').onclick=()=>cycle('local');el('sync-use-cloud').onclick=()=>cycle('cloud');
    el('sync-sign-out').onclick=async()=>{
      if(running)return;authBusy=true;controls();muted=true;generation++;clearTimeout(timer);
      const {error:err}=await api.auth.signOut({scope:'local'});
      if(err){error(describe(err));muted=false;}else{session=null;conflict=null;message('Signed out. This board remains available on this device.');}
      authBusy=false;muted=false;controls();
    };
    el('sync-recovery').onsubmit=async e=>{e.preventDefault();if(!el('sync-new-password').reportValidity())return;const {error:err}=await api.auth.updateUser({password:el('sync-new-password').value});if(err)error(describe(err));else{el('sync-new-password').value='';recovery=false;controls();schedule(0);}};
    api.auth.onAuthStateChange((event,next)=>{
      // Never await Auth methods inside this callback; SDK holds its session lock.
      setTimeout(()=>{
        const changed=session?.user.id!==next?.user.id;
        if(changed){undo=null;if(el('editors').open)el('editors').close();el('editor-address').value='';if(el('family').open)el('family').close();generation++;conflict=null;error('');}
        session=next;if(event==='PASSWORD_RECOVERY')recovery=true;
        controls();if(next&&!recovery){message('Checking your private account board…');schedule(0);}else if(!next)message('Sign in to carry your buttons between devices.');
      },0);
    });
    const {data,error:err}=await api.auth.getSession();if(err)error(describe(err));session=data.session;controls();
    if(session){message('Checking your private account board…');schedule(0);}
    await refreshBackup();
    new MutationObserver(()=>{if(!el('parents').hidden)schedule(0);}).observe(el('parents'),{attributes:true,attributeFilter:['hidden']});
    addEventListener('online',()=>{controls();schedule(0);});addEventListener('offline',()=>{controls();if(session)message('Offline. Changes will sync when you reconnect.');});
    document.addEventListener('visibilitychange',()=>{if(document.hidden)clearTimeout(timer);else schedule(0);});
  }
  return {start,localChanged:()=>{if(adapter){error('');controls();if(session)message(offline()?'Saved here. Waiting for a connection.':'Saved here. Syncing your changes…');schedule();}}};
})();
