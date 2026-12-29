'use strict';
window.localEdition=true;
function setupOffline(){
  $('#offline-status').textContent='On this device · '+document.querySelector('meta[name="app-version"]').content;
}
window.exportNativeBackup=async file=>{
  const {Filesystem,Share}=window.Capacitor.Plugins;
  const path='tiny-sounds-'+Date.now()+'.json';
  const {uri}=await Filesystem.writeFile({directory:'CACHE',path,data:await file.text(),encoding:'utf8'});
  try { await Share.share({title:'Save your Tiny Sounds backup',files:[uri]}); }
  finally { await Filesystem.deleteFile({directory:'CACHE',path}).catch(()=>{}); }
};
window.TinySoundsSync={
  async start(adapter){
    $('#open-account').onclick=async()=>{
      const list=$('#backup-history');
      const entries=await adapter.history();
      list.replaceChildren(...entries.map(e=>new Option(new Date(e.time).toLocaleString(),e.key)));
      $('#history-controls').hidden=!entries.length;
      $('#sync-status').textContent=entries.length?'Select a local backup to restore.':'No local backups yet. Export a file in Modes.';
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
