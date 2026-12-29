import {readFileSync} from 'node:fs';
import sharp from 'sharp';
const mark=readFileSync('../index.html','utf8').match(/<svg class="logo-mark"[^>]*>([\s\S]*?)<\/svg>/)[1];
const assets='ios/App/App/Assets.xcassets/';
for(const [file,size,pad] of [['AppIcon.appiconset/AppIcon-512@2x',1024,14],...['','-1','-2'].map(s=>['Splash.imageset/splash-2732x2732'+s,2732,108])]){
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="-${pad} -${pad} ${71+2*pad} ${71+2*pad}">${mark}</svg>`;
  await sharp(Buffer.from(svg)).flatten({background:'#e1e9c9'}).png().toFile(assets+file+'.png');
}
