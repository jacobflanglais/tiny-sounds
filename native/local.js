'use strict';
window.localEdition=true;
window.familyWebRoot='https://jacobflanglais.github.io/tiny-sounds/';
function setupOffline(){
  $('#export-board').textContent='Save to Files';
  const previous=document.createElement('button');
  previous.type='button'; previous.className='button light';
  previous.textContent='Previous versions';
  previous.onclick=async()=>{
    await $('#open-account').onclick();
    const history=$('#history-controls');
    if (history.hidden) {
      $('#account').close();
      $('#backup-status').textContent='No previous versions available. Use Save to Files to keep a separate backup.';
    } else history.scrollIntoView({block:'nearest'});
  };
  $('#backup-actions').append(previous);
  const help=document.createElement('p');
  help.className='helper';
  help.textContent='Signed up with Google? Choose Continue with Google here too. For password resets, open the web app in Safari.';
  $('#sync-login').append(help);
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
