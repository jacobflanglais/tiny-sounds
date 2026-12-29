import {readFile, writeFile, cp, mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('.',import.meta.url)));
await mkdir('www',{recursive:true});
for(const path of ['app.js','catalog.js','demo-sounds.js','bonus-sounds.js','board-sync.js','profiles.js','learning.js','clip-tools.js','styles.css','design.css','icons','SOUND-CREDITS.md']){
  await cp('../'+path,'www/'+path,{recursive:true});
}
let page=await readFile('../index.html','utf8');
page=page.replace(/  <script src="\.\/(?:vendor\/supabase|sync-config|sync|family|updates)\.js" defer><\/script>\n/g,'')
  .replace('  <link rel="manifest" href="./manifest.webmanifest">','')
  .replace('  <script src="./app.js"', '  <script src="./local.js" defer></script>\n  <script src="./app.js"')
  .replace('Account &amp; sync','Device backups').replace('Account &amp; sync','Device backups')
  .replace('Account & sync','Device backups').replace('id="sync-badge">Account','id="sync-badge">Backups')
  .replace('Sign in to carry your buttons between devices.','Backups stay on this device. Use Modes to export a file.')
  .replace(/<dialog id="family"[^]*?<\/dialog>/, '<dialog id="family"></dialog>')
  .replace(/<form id="sync-login"[^]*?(?=<div id="history-controls")/,
    '<div id="sync-login" hidden></div><div id="sync-connected" hidden></div><div id="sync-recovery" hidden></div>')
  .replace('<head>', `<head>
  <meta http-equiv="Content-Security-Policy" content="default-src 'self' data: blob:; script-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; form-action 'none'">`)
  .replace('id="print-cards"','id="print-cards" hidden')
  .replace('Export, import & print','Export & import').replace(' — or print matching cut-out cards','')
  .replace(/<p class="web-only">.*?<\/p>/g,'')
  .replace('especially when syncing','for privacy')
  .replace(/ · <button id="check-update".*?<\/button>/,'');
if(page.includes('src="./sync') || page.includes('supabase'))throw Error('Cloud script in local build');
await writeFile('www/index.html',page);
await cp('local.js','www/local.js');

// The web excerpt has no documented App Store redistribution grant.
const bank=await readFile('www/demo-sounds.js','utf8');
const monkey=(await readFile('monkey.mp3')).toString('base64');
const localBank=bank.replace(/"monkey":"[^"]+"/, '"monkey":"'+monkey+'"');
if(localBank===bank) throw Error('Missing Monkey replacement');
await writeFile('www/demo-sounds.js',localBank);
const credits=(await readFile('../SOUND-CREDITS.md','utf8'))
  .replace(/; Monkey uses [^.]+\./,'.')
  .replace(/^\| Monkey .*/m,'| Monkey | Original synthesized animal effect | Generated with native/monkey.mjs |');
await writeFile('www/SOUND-CREDITS.md',credits);
