'use strict';
window.localEdition=true;
function setupOffline(){
  $('#offline-status').textContent='Tiny Sounds for iOS · '+document.querySelector('meta[name="app-version"]').content;
}
window.exportNativeBackup=async file=>{
  const {BoardMedia,Filesystem,Share}=window.Capacitor.Plugins;
  if (BoardMedia) return (await BoardMedia.saveBackup({json:await file.text()})).saved;
  const path='tiny-sounds-'+Date.now()+'.json';
  const {uri}=await Filesystem.writeFile({directory:'CACHE',path,data:await file.text(),encoding:'utf8'});
  try { await Share.share({title:'Save your Tiny Sounds backup',files:[uri]}); }
  finally { await Filesystem.deleteFile({directory:'CACHE',path}).catch(()=>{}); }
};
window.TinySoundsSync={
  async start(adapter){
    const historyButton=$('#open-account');
    historyButton.textContent='Restore previous version';
    historyButton.title='Automatic backups on this device';
    historyButton.className='button light';
    $('#backup-actions').append(historyButton);
    $('#sync-title').textContent='Previous versions';
    $('#export-board').textContent='Save to Files';
    historyButton.onclick=async()=>{
      const list=$('#backup-history');
      const entries=await adapter.history();
      list.replaceChildren(...entries.map(e=>new Option(new Date(e.time).toLocaleString(),e.key)));
      $('#history-controls').hidden=!entries.length;
      $('#sync-status').textContent=entries.length?'Choose an automatic backup stored on this device. Restoring also saves a copy of your current board.':'No previous versions yet. Use Save to Files to keep a separate backup.';
      $('#account').showModal();
    };
    $('#close-account').onclick=()=>$('#account').close();
    $('#sync-restore').onclick=async()=>{
      if(!confirm('Restore this board? The current one will be backed up.'))return;
      try{await adapter.restore($('#backup-history').value);$('#account').close();}
      catch(err){$('#sync-status').textContent=err.message;}
    };
  },
  localChanged(){}
};
