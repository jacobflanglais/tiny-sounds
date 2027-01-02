'use strict';
// A fixed, offline collection; parents select at most 12 sounds for play.
window.TinyLibrary = (() => {
  const palette=['#e1e9c9','#edd9ca','#f1e5b8','#cbdde4','#e2d6e8','#d6e5dc'];
  const pickerPalette=['#e1e9c9','#edd9ca','#f1e5b8','#cbdde4','#e2d6e8','#d6e5dc','#f4d9df','#d9e8f5','#f5dfc4','#dce4c7','#e8e0f0','#cfe6df'];
  const emojiChoices=['☺','🐶','🐱','🦆','🐮','🐴','🐑','🐷','🐓','🐘','🐸','🦉','🐒','🐝','🐦','🚗','🚒','✈️','🚢','🚂','🏎️','🔔','🚪','🥁','🎸','🎹','🎶','🌧️','💧','⛈️','🌙','✨','🫧','🎈','⭐','❤️','🧸','👏','📣','🤪'];
  const definitions=[
    ['puppy','Puppy','🐶','Animals',3],['kitty','Kitty','🐱','Animals',4],['duck','Duck','🦆','Animals',4],['car','Car','🚗','Things',3],
    ['cow','Cow','🐮','Animals',2],['horse','Horse','🐴','Animals',2],['sheep','Sheep','🐑','Animals',2],['pig','Pig','🐷','Animals',2],['rooster','Rooster','🐓','Animals',2],
    ['elephant','Elephant','🐘','Animals',2],['frog','Frog','🐸','Animals',2],['owl','Owl','🦉','Animals',2],['monkey','Monkey','🐒','Animals',4],['bee','Bee','🐝','Animals',2],['bird','Bird','🐦','Animals',2],
    ['bell','Bell','🔔','Things',2],['train','Train','🚂','Things',2],['racecar','Race car','🏎️','Things',2],['drum','Drum','🥁','Music',2],['guitar','Guitar','🎸','Music',2],['piano','Piano','🎹','Music',2],
    ['rain','Rain','🌧️','Nature',2],['water','Water','💧','Nature',2],['thunder','Thunder','⛈️','Nature',2],['applause','Applause','👏','Things',2]
  ].map(([key,name,emoji,category,version],index)=>Object.freeze({key,name,emoji,category,version,color:palette[index%palette.length],id:`b7b00000-0000-4000-8000-${index.toString(16).padStart(12,'0')}`}));
  const bonusDefinitions=[
    ['firetruck','Fire truck','🚒','Vehicles',1],
    ['airplane','Airplane','✈️','Vehicles',1],
    ['boat','Boat horn','🚢','Vehicles',1],
    ['doorbell','Doorbell','🚪','Things',1],
    ['xylophone','Xylophone','🎶','Music',1],
    ['lullaby','Lullaby','🌙','Nature',1],
    ['boing','Boing','🤪','Silly',1],
    ['bubbles','Bubbles','🫧','Silly',1],
    ['sparkle','Sparkle','✨','Silly',1],
    ['whistle','Whistle','📣','Silly',1]
  ].map(([key,name,emoji,category,version],index)=>Object.freeze({key,name,emoji,category,version,bonus:true,color:pickerPalette[(index+4)%pickerPalette.length]}));
  const presets=[
    {id:'starters',name:'Starters',emoji:'⭐',description:'Puppy, Kitty, Duck & Car',keys:['puppy','kitty','duck','car']},
    {id:'farm',name:'Farm Animals',emoji:'🐮',description:'Barnyard favorites',keys:['cow','horse','sheep','pig','rooster','duck','puppy','kitty']},
    {id:'wild',name:'Wild & Backyard',emoji:'🐘',description:'Forest, pond & sky friends',keys:['elephant','monkey','frog','owl','bee','bird','duck','puppy']},
    {id:'vehicles',name:'Vehicles',emoji:'🚗',description:'Beep, zoom & choo-choo',keys:['car','train','racecar','bell'],bonusKeys:['firetruck','airplane','boat']},
    {id:'music',name:'Music',emoji:'🎹',description:'Playful beats & melodies',keys:['drum','guitar','piano','bell','applause'],bonusKeys:['xylophone','lullaby']},
    {id:'bedtime',name:'Bedtime & Calm',emoji:'🌙',description:'Soft nature & sleepy sounds',keys:['rain','water','owl','piano','thunder'],bonusKeys:['lullaby','sparkle'],calm:true},
    {id:'family',name:'Family Faces',emoji:'❤️',description:'Your custom photos & voices',familyOnly:true}
  ].map(p=>Object.freeze(p));
  const byKey=new Map(definitions.map(item=>[item.key,item]));
  const bonusByKey=new Map(bonusDefinitions.map(item=>[item.key,item]));
  const byEmoji=new Map(definitions.map(item=>[item.emoji,item.key]));
  const byteCache=new Map();
  const audioCache=new Map();
  const bonusByteCache=new Map();
  const bonusAudioCache=new Map();
  function bytes(key){
    if(!byKey.has(key)||!DEMO_SOUNDS[key])throw new Error('This library recording is unavailable. Reopen the app online to update it.');
    if(!byteCache.has(key))byteCache.set(key,Uint8Array.from(atob(DEMO_SOUNDS[key]),c=>c.charCodeAt(0)));
    return byteCache.get(key);
  }
  function audioBytes(key){
    return bytes(key).slice().buffer;
  }
  function audio(key){
    if(!audioCache.has(key))audioCache.set(key,new Blob([bytes(key)],{type:'audio/mpeg'}));
    return audioCache.get(key);
  }
  function bonusBytes(key){
    if(!bonusByKey.has(key)||typeof BONUS_SOUNDS==='undefined'||!BONUS_SOUNDS[key])throw new Error('This bonus sound is unavailable. Reopen the app online to update it.');
    if(!bonusByteCache.has(key))bonusByteCache.set(key,Uint8Array.from(atob(BONUS_SOUNDS[key]),c=>c.charCodeAt(0)));
    return bonusByteCache.get(key);
  }
  function bonusAudioBytes(key){
    return bonusBytes(key).slice().buffer;
  }
  function bonusAudio(key){
    if(!bonusAudioCache.has(key))bonusAudioCache.set(key,new Blob([bonusBytes(key)],{type:'audio/mpeg'}));
    return bonusAudioCache.get(key);
  }
  // Some older boards saved another bundled clip under a bonus tile. A name,
  // emoji or byte count alone cannot distinguish that from a personal recording.
  async function restoreBonus(item, key, onSwap) {
    if (item.kind !== 'custom' || !(item.audio instanceof Blob)) return item;
    const def = bonusByKey.get(key) || bonusDefinitions.find(d => d.name === item.name && d.emoji === item.emoji);
    if (!def || item.audio === bonusAudio(def.key)) return item;
    let actual;
    try { actual = new Uint8Array(await item.audio.arrayBuffer()); }
    catch { return item; } // Leave missing media to the existing recovery flow.
    const matches = data => data.length === actual.length && data.every((v,i) => v === actual[i]);
    const exact = matches(bonusBytes(def.key));
    if (!exact) {
      // Require both original labels before correcting a swapped file.
      if (item.name !== def.name || item.emoji !== def.emoji) return item;
      if (!definitions.some(d => matches(bytes(d.key))) &&
          !bonusDefinitions.some(d => matches(bonusBytes(d.key)))) return item;
      onSwap?.();
    }
    return {...item, audio: bonusAudio(def.key)};
  }
  function create(key,active=false){
    const d=byKey.get(key);if(!d)throw new Error('Unknown library sound.');
    return {id:d.id,name:d.name,emoji:d.emoji,color:d.color,photo:null,audio:audio(key),demo:true,demoKey:key,demoVersion:d.version,kind:'library',catalogKey:key,active};
  }
  function createBonus(key,active=false){
    const d=bonusByKey.get(key);if(!d)throw new Error('Unknown bonus sound.');
    return {id:crypto.randomUUID(),name:d.name,emoji:d.emoji,color:d.color,photo:null,audio:bonusAudio(key),demo:false,kind:'custom',catalogKey:null,active};
  }
  const isLibrary=item=>item.kind==='library'&&byKey.has(item.catalogKey);
  function counts(items){return{total:items.length,active:items.filter(item=>item.active!==false).length,custom:items.filter(item=>!isLibrary(item)).length,library:items.filter(isLibrary).length};}
  function assertLimits(items){
    const c=counts(items);
    if(c.total>50||c.library>25||c.custom>25||c.active>12)throw new Error('Keep up to 12 on play, 25 library sounds, and 25 custom sounds.');
  }
  function normalize(items){
    const seen=new Set(),result=[];
    for(const old of items){
      const key=old.catalogKey||old.demoKey||byEmoji.get(old.emoji),d=byKey.get(key);
      const library=d&&old.kind!=='custom'&&old.demo&&!old.photo&&old.name===d.name&&old.emoji===d.emoji&&!seen.has(key);
      let next;
      if(library){
        seen.add(key);next={...old,kind:'library',catalogKey:key,active:old.active!==false,photo:null,demoKey:key,demoVersion:d.version,audio:old.demoVersion===d.version&&old.audio instanceof Blob&&old.audio.size>0?old.audio:audio(key)};
      }else next={...old,kind:'custom',catalogKey:null,active:old.active!==false,demo:false};
      result.push(Object.keys(next).every(field=>next[field]===old[field])?old:next);
    }
    for(const d of definitions)if(!seen.has(d.key)){
      const item=create(d.key,false);if(result.some(old=>old.id===item.id))item.id=crypto.randomUUID();result.push(item);
    }
    assertLimits(result);return result;
  }
  function starter(){return definitions.map((item,index)=>create(item.key,index<4));}
  function isStarter(items){
    if(items.length!==25||items.some(item=>!isLibrary(item)))return false;
    const active=items.filter(item=>item.active!==false);
    return active.length===4&&active.every((item,index)=>item.catalogKey===definitions[index].key&&item.name===definitions[index].name);
  }
  function instrumentArt(key, value = bonusByKey.get(key)?.emoji) {
  if ((key==='xylophone' && value==='🎶') || (key==='whistle' && value==='📣')) {
    // Fixed vector artwork keeps legacy emoji values compatible with saved boards.
    const art=key==='xylophone'
      ? '<path d="M8 29h80M8 69h80" stroke="#674331" stroke-width="6"/>'+
        ['#e95b43','#ff9535','#fada4a','#48ba83','#469dd7','#9869da'].map((color,i)=>
          `<rect x="${4+i*15}" y="${12+i*4}" width="13" height="${74-i*8}" rx="4" fill="${color}" stroke="#382b24" stroke-width="1.5"/><circle cx="${10.5+i*15}" cy="48" r="2" fill="#49382c"/>`).join('')+
        '<path d="M50 10 85 39" stroke="#613f30" stroke-width="5" stroke-linecap="round"/><circle cx="48" cy="9" r="8" fill="#c84132" stroke="#613f30" stroke-width="2"/>'
      : '<g transform="rotate(-20 48 48)" stroke="#243e37" stroke-width="4" stroke-linejoin="round"><circle cx="11" cy="48" r="8" fill="none"/><path fill="#ffb744" d="M34 24H89V42L58 47A24 24 0 1 1 34 24Z"/><circle cx="34" cy="48" r="13" fill="#ff754d"/><path d="M42 25H57V33H42Z" fill="#243e37"/></g>';
    return '<svg class="tile-symbol" aria-hidden="true" viewBox="0 0 96 96" style="stroke:none">'+art+'</svg>';
  }
    return '';
  }
  return Object.freeze({restoreBonus,instrumentArt,definitions,bonusDefinitions,presets,palette:pickerPalette,emojiChoices,byKey,bonusByKey,audio,audioBytes,bonusAudio,bonusAudioBytes,create,createBonus,isLibrary,counts,assertLimits,normalize,starter,isStarter});
})();
