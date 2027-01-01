'use strict';
const $ = (selector) => document.querySelector(selector);
const COLORS = ['#e1e9c9', '#edd9ca', '#f1e5b8', '#cbdde4', '#e2d6e8', '#d6e5dc'];
// Keep the play surface small; the parent collection holds 25 defaults + 25 custom sounds.
const MAX_BUTTONS = 12, MAX_CUSTOM = 25, MAX_EXTRA_CLIPS = 2;
const DB_NAME = 'tiny-sounds';
const DEFAULT_PREFS = Object.freeze({
  playerId:'home',playerName:'Home',players:[],toddler:false,theme:'classic',difficulty:'auto',
  favorites: [],
  appearance: 'auto',
  tapFeedback: true,
  fullScreenFlash: true,
  tapAgainToStop: true,
  chordMode: false,
  calmMode: false,
  highContrast: false,
  maxVolume: 0.65,
  spokenLabels: 'off',
  ttsFallback: false,
  sayItPause: false
});

let db, boardRevision = 0, board = [], urls = [], initialized = false, storageOK = false;
let prefs = { ...DEFAULT_PREFS };
let itemExtras = {};
let customPresets = [];
let audioContext, output, playSequence = 0, audioEpoch = 0;
const tileSessions = new Map();
const activeSources = new Set();
const clipCursors = new Map();
let syncMeta = { owner: null, remoteRevision: 0, dirty: false };
const buffers = new Map();
let flashTimer, noticeTimer, editorSession = 0, draft = null, draftExtras = null, photoURL = null;
let recorder = null, recorderTarget = null, stream = null, recordTimer, recordStarted = 0, recordingPending = false, photoPending = false;
let saving = false, busyBoard = false, deleteId = null;
const settingsTabs = ['play', 'sounds', 'settings'];
let soundsFilter = 'all', onlyFavorites = false;
let settingsTab = 'play', swapTarget = null;
let findMode = false, findTargetId = null, findScore = 0, findTimer = null;
let storyMode = false, storyQueue = [], storyPlaying = false;
let bedtimeEndsAt = 0, bedtimeInterval = null;
let currentWaveformBuffer = null;

function notify(message) {
  $('#notice').textContent = message; $('#notice').hidden = false;
  clearTimeout(noticeTimer); noticeTimer = setTimeout(() => $('#notice').hidden = true, 2200);
}
function editorError(message = '') {
  $('#editor-error').textContent = message; $('#editor-error').hidden = !message;
  if (message) $('#editor-error').scrollIntoView({block:'nearest'});
}
function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('state');
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Close other Tiny Sounds tabs and try again.'));
    request.onsuccess = () => {
      const result = request.result;
      result.onversionchange = () => { result.close(); storageOK = false; notify('Storage changed in another tab. Reopen the app.'); };
      resolve(result);
    };
  });
}
// WKWebView can lose file-backed Blob references on subsequent IndexedDB
// writes. Keep byte copies of custom media and rebuild the bundled library.
const storageBytes = new WeakMap();
async function encodeLocal(value) {
  if (!window.localEdition || !value || typeof value!=='object') return value;
  if (value instanceof Blob) {
    if (!storageBytes.has(value)) storageBytes.set(value,await value.arrayBuffer());
    return {tinyMedia:storageBytes.get(value),type:value.type};
  }
  if (Array.isArray(value)) return Promise.all(value.map(encodeLocal));
  const entries=Object.entries(value).filter(([key])=>key!=='audio' || !TinyLibrary.isLibrary(value));
  return Object.fromEntries(await Promise.all(entries.map(async ([k,v])=>[k,await encodeLocal(v)])));
}
function decodeLocal(value) {
  if (!window.localEdition || !value || typeof value!=='object' || value instanceof Blob) return value;
  if (value.tinyMedia instanceof ArrayBuffer) {
    const file=new Blob([value.tinyMedia],{type:value.type});
    storageBytes.set(file,value.tinyMedia);
    return file;
  }
  if (Array.isArray(value)) return value.map(decodeLocal);
  const decoded=Object.fromEntries(Object.entries(value).map(([k,v])=>[k,decodeLocal(v)]));
  if (TinyLibrary.isLibrary(decoded)) decoded.audio=TinyLibrary.audio(decoded.catalogKey);
  return decoded;
}
function readBoard() {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('state', 'readonly');
    const store = tx.objectStore('state');
    const request = store.get('board'), revision = store.get('revision'), meta = store.get('sync-meta');
    const savedPrefs = store.get('prefs'), savedExtras = store.get('item-extras'), savedPresets = store.get('custom-presets');
    tx.oncomplete = () => {
      boardRevision = revision.result || 0;
      syncMeta = meta.result || syncMeta;
      prefs = { ...DEFAULT_PREFS, ...(savedPrefs.result || {}) };
      itemExtras = (savedExtras.result && typeof savedExtras.result === 'object') ? decodeLocal(savedExtras.result) : {};
      customPresets = Array.isArray(savedPresets.result) ? savedPresets.result : [];
      resolve(decodeLocal(request.result));
    };
    tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error);
  });
}
function profile() {
  return { prefs, itemExtras, customPresets };
}
function applyProfile(data) {
  prefs = { ...DEFAULT_PREFS, ...data.prefs };
  customPresets = data.customPresets || [];
  itemExtras = data.itemExtras || {};
  applyThemePrefs();
  updateOutputGain();
}
function checkpoint(store, snapshot, label) {
  const key='backup-'+crypto.randomUUID();
  const request = store.get('backup-index');
  request.onsuccess = () => {
    const entry = { key, label, time: Date.now(), count: snapshot.items.length };
    const index = [entry, ...(request.result || [])];
    store.put(snapshot, entry.key);
    for (const old of index.slice(5)) store.delete(old.key);
    store.put(index.slice(0,5), 'backup-index');
  };
  return key;
}
async function writeBoard(next, options = {}) {
  TinyLibrary.assertLimits(next);
  const expected = options.expectedRevision ?? boardRevision;
  const data = options.profile || profile();
  const [items,extras,backup] = await Promise.all([
    encodeLocal(next), encodeLocal(data.itemExtras),
    options.backup ? encodeLocal({items:board,...profile()}) : null
  ]);
  return new Promise((resolve, reject) => {
    if (!db || !storageOK) return reject(new Error('Device storage is unavailable. Enable site storage, then reopen the app.'));
    const tx = db.transaction('state', 'readwrite'), store = tx.objectStore('state');
    let conflict = false, nextMeta, backupKey;
    const meta = store.get('sync-meta'), revision = store.get('revision');
    revision.onsuccess = () => {
      if ((revision.result || 0) !== expected) { conflict = true; tx.abort(); return; }
      const latest = meta.result || syncMeta;
      nextMeta = options.meta || (options.system ? latest : { ...latest, dirty: true });
      store.put(items, 'board'); store.put(expected + 1, 'revision'); store.put(nextMeta, 'sync-meta');
      store.put(data.prefs, 'prefs');
      store.put(extras, 'item-extras');
      store.put(data.customPresets, 'custom-presets');
      if (backup) backupKey=checkpoint(store,backup,options.backupLabel);
    };
    tx.oncomplete = () => { boardRevision = expected + 1; syncMeta = nextMeta; resolve(backupKey); if (!options.system && !options.meta) setTimeout(() => window.TinySoundsSync?.localChanged(), 0); };
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(conflict ? Object.assign(new Error('Another window saved changes. Reopen this app before editing again so those changes are preserved.'), { code: 'LOCAL_CHANGED' }) : tx.error);
  });
}
function storedValue(key, value) {
  return new Promise((resolve, reject) => {
    if (!db || !storageOK) { if (value === undefined) return resolve(undefined); return reject(new Error('Device storage is unavailable.')); }
    const tx = db.transaction('state', value === undefined ? 'readonly' : 'readwrite'), store = tx.objectStore('state');
    const req = value === undefined ? store.get(key) : store.put(value, key);
    tx.oncomplete = () => resolve(req.result); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error);
  });
}
let pendingProfile = Promise.resolve(), pendingWrites = 0;
function persistProfile() {
  pendingWrites++;
  pendingProfile = pendingProfile.then(async () => {
    try { await writeBoard(board); return true; }
    catch (err) { notify(storageMessage(err)); return false; }
    finally { pendingWrites--; }
  });
  return pendingProfile;
}
function persistPrefs() {
  applyThemePrefs();
  updateOutputGain();
  return persistProfile();
}
const darkSystem = matchMedia('(prefers-color-scheme: dark)');
darkSystem.addEventListener('change',applyThemePrefs);
$('#appearance').onchange = async e => {
  prefs.appearance=e.target.value;
  await persistPrefs();
};
function applyThemePrefs() {
  const dark = !prefs.highContrast && (prefs.appearance==='dark' || (prefs.appearance==='auto' && darkSystem.matches));
  document.documentElement.classList.toggle('night',dark);
  $('meta[name="theme-color"]').content = prefs.highContrast ? '#ffffff' : dark ? '#15251f' : '#f6f2e9';
  $('#appearance').value = prefs.appearance;
  $('#appearance').disabled = Boolean(prefs.highContrast);
  document.documentElement.classList.toggle('high-contrast', Boolean(prefs.highContrast));
  document.documentElement.classList.toggle('calm-mode', Boolean(prefs.calmMode));
  updatePlayingClasses();
}
function extrasFor(itemOrId) {
  const id = typeof itemOrId === 'string' ? itemOrId : itemOrId?.id;
  return (id && itemExtras[id]) || {};
}
function effectiveColor(item) {
  return extrasFor(item).colorOverride || item.color;
}
function effectiveEmoji(item) {
  return extrasFor(item).emojiOverride || item.emoji || '☺';
}
function cloneExtras(ex = {}) {
  return {
    colorOverride: ex.colorOverride || null,
    emojiOverride: ex.emojiOverride || null,
    photoFrame: ex.photoFrame ? { zoom: ex.photoFrame.zoom || 1, x: ex.photoFrame.x || 0, y: ex.photoFrame.y || 0 } : null,
    trimStart: typeof ex.trimStart === 'number' ? ex.trimStart : 0,
    trimEnd: typeof ex.trimEnd === 'number' ? ex.trimEnd : 1,
    volume: typeof ex.volume === 'number' ? ex.volume : 1,
    extraClips: Array.isArray(ex.extraClips) ? ex.extraClips.map(c => ({ id: c.id || crypto.randomUUID(), audio: c.audio })) : [],
    spokenLabel: ex.spokenLabel || null,
    bonusKey: ex.bonusKey || null
  };
}
function isFramed(frame) {
  return Boolean(frame && (frame.zoom > 1.01 || Math.abs(frame.x || 0) > 0.01 || Math.abs(frame.y || 0) > 0.01));
}
function applyFrameStyle(img, frame) {
  if (!isFramed(frame)) { img.classList.remove('framed'); img.style.transform = ''; return; }
  img.classList.add('framed');
  const z = Math.max(1, Math.min(3, frame.zoom || 1));
  const edge = (z-1)*50;
  const offset = v => Math.max(-edge,Math.min(edge,(v || 0)*35));
  const x = offset(frame.x), y = offset(frame.y);
  img.style.transform = `translate(${x}%, ${y}%) scale(${z})`;
}

const syncAdapter = {
  snapshot: () => ({ ...profile(), items: board, revision: boardRevision, meta: { ...syncMeta } }),
  busy: () => pendingWrites || $('#family').open || $('#players').open || $('#sound-menu').open || saving || busyBoard || $('#editor').open || $('#delete-dialog').open || $('#swap-dialog').open,
  recoverAudio(item) {
    const key = extrasFor(item).bonusKey;
    return key && TinyLibrary.bonusByKey.has(key) && (!item.audio?.size || savedBonusKey(item) === key) ? TinyLibrary.bonusAudio(key) : null;
  },
  async backup(snapshot,label) {
    snapshot=await encodeLocal(snapshot);
    const tx = db.transaction('state','readwrite');
    const key=checkpoint(tx.objectStore('state'), snapshot,label);
    await new Promise((resolve,reject) => {
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error);
    });
    return key;
  },
  async history() {
    const index = await storedValue('backup-index') || [];
    if (await storedValue('board-backup')) index.push({key:'board-backup'});
    return index;
  },
  async replace(items, meta, expected, backup, data, backupLabel) {
    if (this.busy()) throw Object.assign(new Error('Finish editing before downloading account changes.'), { code: 'LOCAL_BUSY' });
    const key=await writeBoard(items, { meta, expectedRevision: expected, backup, profile:data, backupLabel });
    if (data) { applyProfile(data); await loadInsights(); }
    $('#media-warning').hidden = true;
    if (findMode) stopFindGame();
    if (storyMode) stopStoryMode();
    board = items; buffers.clear(); stopSound(); render(); if (!boardMedia()) Promise.allSettled(activeItems().map(item => decodeSound(item)));
    return key;
  },
  async checkCurrent(expected) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction('state', 'readonly'), store = tx.objectStore('state');
      const revision = store.get('revision'), meta = store.get('sync-meta');
      tx.oncomplete = () => {
        if ((revision.result || 0) !== boardRevision) return reject(Object.assign(new Error('Another window changed this board. Reopen this window before syncing again.'), { code: 'LOCAL_STALE' }));
        if (expected !== undefined && expected !== (revision.result || 0)) return reject(Object.assign(new Error('Newer edits are waiting to sync.'), { code: 'LOCAL_CHANGED' }));
        syncMeta = meta.result || syncMeta; resolve();
      };
      tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error);
    });
  },
  async markUploaded(uploadedRevision, owner, remoteRevision, base, editor) {
    await new Promise((resolve, reject) => {
      const tx = db.transaction('state', 'readwrite'), store = tx.objectStore('state'); let next, stale;
      const revision = store.get('revision');
      revision.onsuccess = () => {
        stale = (revision.result || 0) !== boardRevision;
        if (stale) return;
        next = { owner, editor, remoteRevision, base, lastSync: Date.now(), dirty: (revision.result || 0) !== uploadedRevision };
        store.put(next, 'sync-meta');
      };
      tx.oncomplete = () => { if (stale) reject(Object.assign(new Error('Another window changed this board. Reopen this window before syncing again.'), { code: 'LOCAL_STALE' })); else { syncMeta = next; resolve(); } }; tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error);
    });
  },
  async restore(key) {
    if (this.busy()) throw new Error('Finish editing before restoring a previous board.');
    const revision = boardRevision;
    const available = await this.history();
    if (!available.some(entry => entry.key === key)) throw new Error('That backup is no longer available.');
    const backup = decodeLocal(await storedValue(key));
    const previous = TinyLibrary.normalize(Array.isArray(backup) ? backup : backup.items);
    await this.replace(previous, null, revision, true, Array.isArray(backup) ? null : backup);
  }
};
function storageMessage(error) {
  return error?.name === 'QuotaExceededError' ? 'This device is out of storage. Free some space and try again. Your saved board is unchanged.' : (error?.message || 'Could not save. Your saved board is unchanged. Please try again.');
}

const DEMO_KEYS = Object.fromEntries(TinyLibrary.definitions.map(item => [item.emoji, item.key]));
const DEMO_VERSIONS = Object.fromEntries(TinyLibrary.definitions.map(item => [item.key, item.version]));
const demoAudio = key => TinyLibrary.audio(key);
const defaultBoard = () => TinyLibrary.starter();
const upgradeDemoSounds = items => TinyLibrary.normalize(items);

function targetOutputGain() {
  const cap = Number(prefs.maxVolume) || 0.65;
  const calmCap = findMode==='bedtime' ? Math.min(cap,.3) : prefs.calmMode ? Math.min(cap, 0.42) : cap;
  if (bedtimeEndsAt > 0) {
    const remainingMs = bedtimeEndsAt - Date.now();
    if (remainingMs <= 0) return 0;
    if (remainingMs < 30000) return calmCap * (remainingMs / 30000);
  }
  return Math.max(0.05, Math.min(0.85, calmCap));
}
// The bundled player bypasses WKWebView's interrupted audio context after capture.
function boardMedia() {
  return window.localEdition && window.Capacitor?.Plugins?.BoardMedia;
}
async function playNative(item, blob, options, current) {
  const plugin = boardMedia();
  const bonus = !blob && (item.bonusKey || savedBonusKey(item));
  const audio = !blob && TinyLibrary.isLibrary(item) ? DEMO_SOUNDS[item.catalogKey]
    : bonus ? BONUS_SOUNDS[bonus] : (await blobToDataURL(blob || item.audio)).split(',')[1];
  if (!current()) return;
  const entry = {nativeId:crypto.randomUUID(),tileId:options.tileId};
  activeSources.add(entry);
  updatePlayingClasses();
  try {
    await plugin.play({id:entry.nativeId, audio, gain:targetOutputGain(), calm:prefs.calmMode,
      start:options.startFrac, end:options.endFrac, volume:options.volume, limit:options.maxSeconds});
  } finally {
    activeSources.delete(entry);
    updatePlayingClasses();
  }
}
function updateOutputGain() {
  const media = boardMedia();
  if (media) media.gain({gain:targetOutputGain()}).catch(()=>{});
  if (!audioContext || !output) return;
  try {
    output.gain.cancelScheduledValues(audioContext.currentTime);
    output.gain.setTargetAtTime(targetOutputGain(), audioContext.currentTime, 0.08);
  } catch { output.gain.value = targetOutputGain(); }
}
function setAudioSession(type) {
  try { if (navigator.audioSession && navigator.audioSession.type !== type) navigator.audioSession.type = type; } catch {}
}
function releaseAudioSession() {
  try { if (navigator.mediaSession) { navigator.mediaSession.metadata = null; navigator.mediaSession.playbackState = 'none'; } } catch {}
  setAudioSession('ambient');
  if (audioContext && audioContext.state !== 'closed' && audioContext.state !== 'suspended') {
    audioContext.suspend().catch(() => {});
  }
}
function audioEngine() {
  if (audioContext && audioContext.state !== 'closed') return audioContext;
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) throw new Error('Audio playback is not supported in this browser.');
  audioContext = new Audio();
  const compressor = audioContext.createDynamicsCompressor();
  compressor.threshold.value = -18; compressor.knee.value = 18; compressor.ratio.value = 12;
  compressor.attack.value = .003; compressor.release.value = .18;
  const cap = audioContext.createWaveShaper();
  const curve = new Float32Array(4096);
  for (let i = 0; i < curve.length; i++) curve[i] = .48 * Math.tanh(2 * (i * 2 / (curve.length - 1) - 1));
  cap.curve = curve;
  output = audioContext.createGain(); output.gain.value = targetOutputGain();
  output.connect(compressor); compressor.connect(cap); cap.connect(audioContext.destination);
  return audioContext;
}
async function decodeBlob(blob) {
  const data = await blob.arrayBuffer();
  const buffer = await audioEngine().decodeAudioData(data);
  return attenuateBuffer(buffer);
}
function attenuateBuffer(buffer) {
  // Attenuate loud recordings, never amplify quiet ones.
  let peak = 0;
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const channel = buffer.getChannelData(c);
    for (let i = 0; i < channel.length; i++) peak = Math.max(peak, Math.abs(channel[i]));
  }
  if (peak > .7) for (let c = 0; c < buffer.numberOfChannels; c++) {
    const channel = buffer.getChannelData(c); for (let i = 0; i < channel.length; i++) channel[i] *= .7 / peak;
  }
  return buffer;
}
async function decodeSound(item, cacheKey) {
  const key = typeof cacheKey === 'string' && cacheKey ? cacheKey : item.id;
  if (buffers.has(key)) return buffers.get(key);
  let data;
  const bonus = item.bonusKey || savedBonusKey(item);
  if (bonus) data = TinyLibrary.bonusAudioBytes(bonus);
  else if (TinyLibrary.isLibrary(item)) data = TinyLibrary.audioBytes(item.catalogKey);
  else data = await item.audio.arrayBuffer();
  const buffer = attenuateBuffer(await audioEngine().decodeAudioData(data));
  buffers.set(key, buffer); return buffer;
}
function isTilePlaying(tileId) {
  for (const entry of activeSources) if (entry.tileId === tileId) return true;
  return false;
}
// One short-lived meter loop for all audible tiles. No microphone access here.
const stillFeedback=matchMedia('(prefers-reduced-motion: reduce), (prefers-contrast: more), (forced-colors: active)');
const quietFeedback=()=>stillFeedback.matches || prefs.highContrast || prefs.calmMode || findMode==='bedtime';
let glowTimer, readingLevels=false;
function webLevel(entry) {
  if(!entry.analyser){
    const analyser=entry.gain.context.createAnalyser();
    analyser.fftSize=1024;
    entry.samples=new Float32Array(analyser.fftSize);
    entry.gain.connect(analyser); // Side branch only. The original output stays connected.
    entry.analyser=analyser;
  }
  entry.analyser.getFloatTimeDomainData(entry.samples);
  let sum=0;
  for(const x of entry.samples)sum+=x*x;
  return Math.sqrt(sum/entry.samples.length);
}
function meterGlow(){
  glowTimer=null;
  if(document.hidden || !prefs.tapFeedback || quietFeedback() || !$('#parents').hidden)return;
  const levels=new Map(), native=[];
  for(const entry of activeSources){
    if(!entry.tileId || entry.tileId==='preview')continue;
    if(entry.nativeId)native.push(entry);
    let amplitude=entry.amplitude || 0;
    if(entry.gain)amplitude=webLevel(entry);
    // Compress the full meter range so loud passages still show changes.
    const strength=Math.log10(1+9*Math.min(1,amplitude));
    entry.glow=Math.max(strength,(entry.glow||0)*.78);
    levels.set(entry.tileId,Math.max(entry.glow,levels.get(entry.tileId)||0));
  }
  if(!levels.size)return;
  const media=boardMedia();
  if(native.length && media?.levels && !readingLevels){
    readingLevels=true;
    media.levels().then(({levels})=>{
      for(const entry of native)entry.amplitude=levels[entry.nativeId] || 0;
    }).catch(()=>{}).finally(()=>{readingLevels=false;});
  }
  for(const tile of document.querySelectorAll('.sound-tile.is-playing')){
    const value=levels.get(tile.dataset.id) || 0;
    tile.style.setProperty('--voice-level',(.16+.84*value).toFixed(3));
  }
  glowTimer=setTimeout(meterGlow,50);
}
stillFeedback.addEventListener('change',updatePlayingClasses);
function updatePlayingClasses() {
  clearTimeout(glowTimer);
  const glow=prefs.tapFeedback && !quietFeedback() && $('#parents').hidden;
  document.querySelectorAll('.sound-tile[data-id]').forEach(tile => {
    const playing = isTilePlaying(tile.dataset.id);
    tile.classList.toggle('is-playing', playing);
    tile.classList.toggle('voice-on',playing && glow);
    if(!playing || !glow)tile.style.removeProperty('--voice-level');
    tile.setAttribute('aria-pressed', String(playing));
  });
  if(glow && activeSources.size)glowTimer=setTimeout(meterGlow,0);
}
function stopEntry(entry) {
  if (!activeSources.has(entry)) return;
  activeSources.delete(entry);
  if (entry.nativeId) {
    boardMedia().halt({id:entry.nativeId}).catch(()=>{});
    return;
  }
  clearTimeout(entry.timer);
  entry.onDone?.();
  try {
    const now = audioContext?.currentTime || 0;
    entry.gain.gain.cancelScheduledValues(now);
    entry.gain.gain.setValueAtTime(entry.gain.gain.value, now);
    entry.gain.gain.linearRampToValueAtTime(0, now + 0.04);
    entry.source.stop(now + 0.05);
  } catch { try { entry.source.stop(); } catch {} }
  setTimeout(() => { try { entry.source.disconnect(); entry.gain.disconnect(); } catch {} }, 80);
}
function stopTileSound(tileId) {
  tileSessions.delete(tileId);
  playSequence++;
  for (const entry of [...activeSources]) if (entry.tileId === tileId) stopEntry(entry);
  updatePlayingClasses();
}
function stopSound() {
  audioEpoch++;
  tileSessions.clear();
  playSequence++;
  const media = boardMedia();
  if (media) media.halt({}).catch(()=>{});
  for (const entry of [...activeSources]) {
    if (entry.nativeId) activeSources.delete(entry);
    else stopEntry(entry);
  }
  try { window.speechSynthesis?.cancel(); } catch {}
  updatePlayingClasses();
}
function startBufferWithGain(context, buffer, options = {}) {
  const { tileId = null, startFrac = 0, endFrac = 1, volume = 1, onDone = null } = options;
  const totalDur = buffer.duration;
  const s = Math.max(0, Math.min(0.95, startFrac)) * totalDur;
  const e = Math.max(s + 0.08, Math.min(1, endFrac) * totalDur);
  const playDur = Math.max(0.05, Math.min(totalDur - s, e - s, options.maxSeconds || Infinity));
  const fadeDur = Math.min(prefs.calmMode ? 1.2 : 0.5, playDur / 2);

  const source = context.createBufferSource();
  source.buffer = buffer;
  const gain = context.createGain();
  const vol = Math.max(0.1, Math.min(1.5, volume));
  const now = context.currentTime;
  gain.gain.setValueAtTime(vol, now);
  if (fadeDur > 0.02) {
    gain.gain.setValueAtTime(vol, now + Math.max(0, playDur - fadeDur));
    gain.gain.linearRampToValueAtTime(0, now + playDur);
  }
  source.connect(gain);
  gain.connect(output);
  const entry = { source, gain, tileId, timer: null, onDone };
  activeSources.add(entry);
  updatePlayingClasses();

  const finish = () => {
    if (!activeSources.has(entry)) return;
    activeSources.delete(entry);
    clearTimeout(entry.timer);
    try { source.disconnect(); gain.disconnect(); } catch {}
    updatePlayingClasses();
    if (onDone) onDone();
  };
  source.onended = finish;
  entry.timer = setTimeout(finish, Math.ceil(playDur * 1000) + 120);
  source.start(now, s, playDur);
  return entry;
}
const localVoice = () => window.speechSynthesis?.getVoices().find(v=>v.localService && v.lang.startsWith('en'));
function speakDeviceLabel(text) {
  const media = boardMedia();
  if (media) return media.speak({text,gain:targetOutputGain()}).then(()=>true,()=>false);
  return new Promise(resolve => {
    if (!window.speechSynthesis || !text) return resolve(false);
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      if (window.localEdition) {
        const voice = localVoice();
        if (!voice) return resolve(false);
        u.voice = voice;
      }
      u.rate = prefs.calmMode ? 0.85 : 0.96;
      u.pitch = 1.05;
      u.volume = targetOutputGain();
      u.onend = () => resolve(true);
      u.onerror = () => resolve(false);
      window.speechSynthesis.speak(u);
      setTimeout(()=>resolve(false), 4500);
    } catch { resolve(false); }
  });
}
function playChime() {
  try {
    const context = audioEngine();
    if (context.state !== 'running') context.resume().catch(() => {});
    const notes = [523.25, 659.25, 783.99, 1046.5];
    const now = context.currentTime;
    notes.forEach((freq, i) => {
      const osc = context.createOscillator();
      const g = context.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const t = now + i * 0.085;
      g.gain.setValueAtTime(0.001, t);
      g.gain.exponentialRampToValueAtTime(0.32, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      osc.connect(g); g.connect(output);
      osc.start(t); osc.stop(t + 0.45);
    });
  } catch {}
}
async function playLabelClip(item, sequence, isCurrentSeq, device=prefs.ttsFallback) {
  const ex = extrasFor(item);
  if (ex.spokenLabel instanceof Blob) {
    try {
      if (boardMedia()) {
        await playNative(item,ex.spokenLabel,{tileId:item.id},isCurrentSeq);
        return true;
      }
      const key = `${item.id}:label`;
      if (!buffers.has(key)) buffers.set(key, await decodeBlob(ex.spokenLabel));
      if (!isCurrentSeq()) return;
      const context = audioEngine();
      await new Promise(resolve => {
        startBufferWithGain(context, buffers.get(key), { tileId: item.id, volume: 1, onDone: resolve });
      });
      return true;
    } catch { /* Try the optional device voice below. */ }
  }
  return Boolean(device && item.name && isCurrentSeq()) && speakDeviceLabel(item.name);
}
function nextClipFor(item) {
  const ex = extrasFor(item);
  const extras = Array.isArray(ex.extraClips) ? ex.extraClips.filter(c => c?.audio instanceof Blob) : [];
  if (!extras.length) return { cacheKey: item.id, blob: null, target: item, isExtra: false };
  const total = 1 + extras.length;
  const cursor = (clipCursors.get(item.id) || 0) % total;
  clipCursors.set(item.id, (cursor + 1) % total);
  updateClipDots(item.id, (cursor % total), total);
  if (cursor === 0) return { cacheKey: item.id, blob: null, target: item, isExtra: false };
  const chosen = extras[cursor - 1];
  return { cacheKey: `${item.id}:extra:${chosen.id}`, blob: chosen.audio, target: { id: chosen.id, audio: chosen.audio }, isExtra: true };
}
function updateClipDots(tileId, activeIdx, total) {
  const tile = document.querySelector(`.sound-tile[data-id="${tileId}"]`);
  if (!tile) return;
  const dots = tile.querySelectorAll('.clip-dots i');
  if (dots.length === total) dots.forEach((d, i) => d.classList.toggle('active', i === activeIdx));
}
async function playSound(item, opts = {}) {
  try {
    if (opts.fromTile && prefs.tapAgainToStop && isTilePlaying(item.id) && !opts.ignoreStop) {
      stopTileSound(item.id);
      return;
    }
    const keep = new Set(board.filter(i => i.active !== false).map(i => i.id));
    keep.add(item.id); keep.add('preview');
    for (const key of buffers.keys()) {
      const base = key.split(':')[0];
      if (!keep.has(base)) buffers.delete(key);
    }
    const native = boardMedia();
    if (!native) setAudioSession('playback');
    const context = native ? null : audioEngine();
    const resume = !context || context.state === 'running' ? null : context.resume();
    if (opts.exclusive || (!prefs.chordMode && !opts.keepOthers)) stopSound();
    const sequence = ++playSequence;
    const epoch = audioEpoch;
    tileSessions.set(item.id,sequence);
    const layered = findMode === 'band' || (prefs.chordMode && !findMode && !storyMode);
    const isCurrentSeq = () => epoch===audioEpoch && !document.hidden &&
      (layered ? tileSessions.get(item.id)===sequence : sequence===playSequence);
    const ex = opts.previewExtras || extrasFor(item);
    const order = opts.labelOrder || prefs.spokenLabels;
    const useLabel = !opts.skipLabels && order !== 'off';
    const sayName = async () => {
      const heard = await playLabelClip(item,sequence,isCurrentSeq,opts.deviceVoice);
      if (opts.labelOrder && !heard && isCurrentSeq()) $('#label-example').textContent='No voice available. Record a spoken name in Edit sound.';
    };
    const clip = opts.forceMain ? { cacheKey: item.id, blob: null, target: item, isExtra: false } : nextClipFor(item);
    if (item.id === 'preview') buffers.delete('preview');
    const cached = !opts.overrideBuffer ? buffers.get(clip.cacheKey) : null;
    const playOpts = {
      maxSeconds: opts.maxSeconds,
      tileId: opts.noIndicator ? null : item.id,
      startFrac: clip.isExtra ? 0 : (ex.trimStart || 0),
      endFrac: clip.isExtra ? 1 : (typeof ex.trimEnd === 'number' ? ex.trimEnd : 1),
      volume: typeof ex.volume === 'number' ? ex.volume : 1
    };

    // Safari can interrupt the audio context during calls or microphone use.
    if (resume) await resume;
    if (!isCurrentSeq()) return;
    if (!native && cached && !useLabel && !opts.waitForEnd) {
      startBufferWithGain(context, cached, playOpts);
      return;
    }


    const pause = (ms) => new Promise(resolve => setTimeout(resolve, ms));
    if (useLabel && order === 'before') {
      await sayName();
      if (!isCurrentSeq() || document.hidden) return;
      if (prefs.sayItPause) { await pause(900); if (!isCurrentSeq() || document.hidden) return; }
    }
    if (native) {
      await playNative(item,clip.blob,playOpts,isCurrentSeq);
    } else {
      let buffer = opts.overrideBuffer || cached;
      if (!buffer) {
        buffer = clip.blob ? await decodeBlob(clip.blob) : await decodeSound(clip.target, clip.cacheKey);
        if (!opts.overrideBuffer && clip.cacheKey !== 'preview') buffers.set(clip.cacheKey, buffer);
      }
      if (!isCurrentSeq() || document.hidden) return;
      await new Promise(resolve => {
        startBufferWithGain(context, buffer, { ...playOpts, onDone: resolve });
      });
    }
    if (useLabel && order === 'after' && isCurrentSeq() && !document.hidden) {
      if (prefs.sayItPause) { await pause(900); if (!isCurrentSeq() || document.hidden) return; }
      await sayName();
    }
  } catch {
    if (opts.labelOrder) $('#label-example').textContent='Preview unavailable. Try another sound.';
    else if ($('#editor').open) editorError('Could not play this take. Try another take or record again.');
    else notify('Could not play '+item.name+'. Try another tile or reopen the app.');
  }
}

// Retry a stale WebKit object URL from the saved bytes. Never overwrite a failed image.
function guardPhoto(img,blob,name,editing=false) {
  let retried=false;
  img.onerror=async()=>{
    if (!img.isConnected) return;
    if (!retried) {
      retried=true;
      try {
        const data=await blobToDataURL(blob);
        if(img.isConnected) img.src=data;
        return;
      } catch {}
    }
    if(!img.isConnected)return;
    const fallback=document.createElement('span');
    fallback.className='tile-emoji photo-unavailable';
    fallback.textContent=Array.from(name?.trim() || '?')[0].toUpperCase();
    img.closest('.sound-tile')?.classList.remove('has-photo');
    img.replaceWith(fallback);
    if(editing) {
      $('#photo-frame-controls').hidden=true;
      editorError('This image couldn’t be opened. Choose another picture or restore a backup. Your saved sound is unchanged.');
    } else {
      const warning=$('#media-warning');
      warning.hidden=false;
      warning.textContent='Picture unavailable for '+name+'. Edit the sound to replace it or restore a backup.';
    }
  };
}
function visual(item, url) {
  if (url) {
    const img = document.createElement('img');
    img.src = url; img.alt = ''; img.draggable = false;
    if (effectiveEmoji(item)==='✎') img.classList.add('ink-layer');
    guardPhoto(img,item.photo,item.name);
    applyFrameStyle(img, extrasFor(item).photoFrame);
    return img;
  }
  const emoji = document.createElement('span');
  emoji.className = 'tile-emoji';
  paintSymbol(emoji,effectiveEmoji(item),savedBonusKey(item));
  return emoji;
}
// Device-only controls and history stay out of the account manifest.
let recentPlays = [], wakeLock = null, wakePending = false, beforeShuffle = null;
const awake = $('#pref-awake'), haptic = $('#pref-haptic');
$('#wake-option').hidden = !navigator.wakeLock;
$('#haptic-option').hidden = !navigator.vibrate;
async function updateWakeLock() {
  if (!navigator.wakeLock || wakePending) return;
  if (!awake.checked || findMode==='bedtime' || bedtimeEndsAt || document.hidden || !$('#parents').hidden || (!findMode && !activeItems().length)) {
    await wakeLock?.release().catch(()=>{});
    wakeLock = null;
    return;
  }
  if (wakeLock) return;
  wakePending = true;
  try {
    const lock = await navigator.wakeLock.request('screen');
    wakeLock = lock;
    lock.addEventListener('release', () => { if (wakeLock === lock) wakeLock = null; });
    $('#wake-status').textContent = 'While playing on this device. Uses more battery.';
  } catch { $('#wake-status').textContent = 'Screen lock unavailable. Check battery saver or permissions.'; }
  finally { wakePending = false; }
  if (wakeLock && (!awake.checked || bedtimeEndsAt || document.hidden || !$('#parents').hidden)) updateWakeLock();
}
new MutationObserver(updateWakeLock).observe($('#parents'), {attributes:true,attributeFilter:['hidden']});
document.addEventListener('visibilitychange', updateWakeLock);
for (const control of [awake,haptic]) control.onchange = () => {
  storedValue(control.id,control.checked).catch(err=>notify(storageMessage(err)));
  updateWakeLock();
};
let insights={}, historyOwner=null, firstTry=true, challengeLevel=0, gamePool=[];
function historyKey(id) { return 'activity-'+id; }
function saveInsights() {
  if (historyOwner!==prefs.playerId) return;
  return storedValue(historyKey(historyOwner),{recentPlays,insights}).catch(()=>{});
}
async function loadInsights() {
  const id=prefs.playerId;
  historyOwner=null; recentPlays=[]; insights={};
  const local=await storedValue(historyKey(id));
  const recent=local?.recentPlays || (id==='home' ? await storedValue('recent') : []);
  if(id!==prefs.playerId)return;
  historyOwner=id;
  recentPlays=Array.isArray(recent)?recent:[];
  insights=local?.insights || {};
}
function countActivity(key,correct) {
  const stat=insights[key] ||= {starts:0,results:[]};
  if (correct===undefined) stat.starts++;
  else stat.results=[correct,...stat.results.slice(0,49)];
  saveInsights();
}
function showInsights() {
  $('#insight-name').textContent=prefs.playerName+' · on this device only';
  const host=$('#performance');host.replaceChildren();
  const names={find:'Find the sound',animals:'Name the animal',memory:'Copy the pattern',family:'Family voices',band:'Musical playground',words:'First words',story:'Story builder',bedtime:'Bedtime'};
  for (const [key,stat] of Object.entries(insights).sort((a,b)=>b[1].starts-a[1].starts)) {
    const row=document.createElement('p');
    row.textContent=names[key]+' · '+stat.starts+(stat.starts===1?' start':' starts');
    if(stat.results.length) row.textContent+=' · '+stat.results.filter(Boolean).length+'/'+stat.results.length+' first try';
    host.append(row);
  }
  if(!host.children.length)host.textContent='Play an activity to see progress here.';
}
$('#difficulty').onchange=async e=>{prefs.difficulty=e.target.value;await persistPrefs();};
function rememberPlay(id) {
  recentPlays = [id,...recentPlays.slice(0,49)];
  saveInsights();
}
$('#recent').onclick = () => {
  showInsights();
  const list = $('#recent-list');
  list.replaceChildren();
  for (const id of new Set(recentPlays)) {
    const item = board.find(i=>i.id===id);
    if (!item) continue;
    const row = document.createElement('li');
    row.textContent = item.name + ' · ' + recentPlays.filter(i=>i===id).length;
    list.append(row);
  }
  if (!list.children.length) list.textContent = 'Tap a sound on the play screen to get started.';
  $('#clear-recent').disabled = !recentPlays.length && !Object.keys(insights).length;
  $('#recent-dialog').showModal();
};
$('#close-recent').onclick = () => $('#recent-dialog').close();
$('#clear-recent').onclick = async () => {
  try {
    await storedValue(historyKey(prefs.playerId),{recentPlays:[],insights:{}});
    if (prefs.playerId==='home') await storedValue('recent',[]);
    recentPlays=[]; insights={}; $('#recent-dialog').close();
  }
  catch (err) { notify(storageMessage(err)); }
};
$('#shuffle').onclick = async () => {
  stopSound();
  const previous = board;
  // Keep damaged recordings in Sounds for recovery, never pick one for Play.
  const pool = board.filter(i=>TinyLibrary.isLibrary(i) || savedBonusKey(i) || (i.audio?.size && !unreadableAudio.has(i.id)));
  for (let i=pool.length-1;i>0;i--) {
    const j = Math.floor(Math.random()*(i+1));
    [pool[i],pool[j]]=[pool[j],pool[i]];
  }
  const count = Math.min(playLimit(),activeItems().length || 4);
  if (!pool.length) { notify('No playable tiles available.'); return; }
  const ordered = [...pool,...board.filter(i=>!pool.includes(i))];
  if (await commitCollection(ordered.map((item,i)=>({...item,active:i<Math.min(pool.length,count)})))) {
    beforeShuffle = {previous, shuffled:board};
    $('#undo-shuffle').hidden=false;
  }
};
$('#undo-shuffle').onclick = () => {
  if (beforeShuffle?.shuffled === board) commitCollection(beforeShuffle.previous);
};
function layoutGrid(grid,count) {
  const wide = innerWidth > innerHeight;
  const columns = count<=1 ? 1 : count===2 ? (wide ? 2 : 1) :
    wide ? (count<=4 ? 2 : count<=6 ? 3 : 4) : (count<=8 ? 2 : 3);
  const rows = Math.max(1,Math.ceil(count/columns));
  grid.style.setProperty('--rows',rows);
  grid.style.gridTemplateColumns = 'repeat(12,minmax(0,1fr))';
  return index => 12 / (index < (rows-1)*columns ? columns : count-(rows-1)*columns);
}
function flash(item, url) {
  if (!prefs.fullScreenFlash || prefs.calmMode || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const el = $('#flash');
  const focus = document.createElement('div');
  focus.className='flash-focus';
  const picture=visual(item,url);
  if (url) {
    // Match the tile crop without stretching a small photo across the display.
    picture.onload=()=>{
      const zoom=extrasFor(item).photoFrame?.zoom || 1;
      focus.style.maxWidth=Math.min(picture.naturalWidth,picture.naturalHeight)/(zoom*devicePixelRatio)+'px';
    };
  }
  focus.append(picture);
  el.replaceChildren(focus);
  el.style.setProperty('--tile-color', effectiveColor(item));
  el.hidden = false; clearTimeout(flashTimer);
  flashTimer = setTimeout(() => { el.hidden = true; el.replaceChildren(); }, 360);
}
function launchConfetti() {
  const host = $('#confetti');
  host.replaceChildren(); host.hidden = false;
  const icons = ['⭐', '✨', '🎉', '💛', '🌟', '🎈'];
  for (let i = 0; i < 16; i++) {
    const s = document.createElement('span');
    s.textContent = icons[i % icons.length];
    s.style.left = `${5 + Math.random() * 90}%`;
    s.style.animationDelay = `${Math.random() * 0.28}s`;
    s.style.fontSize = `${20 + Math.random() * 16}px`;
    host.append(s);
  }
  setTimeout(() => { host.hidden = true; host.replaceChildren(); }, 1800);
}

/* Temporary learning boards never change the parent's selected sounds. */
let gameItems = [], pattern = [], patternIndex = 0, roundToken = 0, accepting = false;
const gamePrompt = $('#find-prompt'), repeatButton = $('#find-repeat');
const gameHelp = {
  find:'Listen and tap the matching sound on your play board.',
  animals:'Hear or read an animal’s name. Tap its picture to hear its call.',
  family:'Match familiar voices to your saved photos. Needs two photo recordings.',
  memory:'Watch the tiles light up. Tap them in the same order. Start with one and add a step each round.',
  words:'Tap a picture to hear its name, then its sound. Uses a spoken label or the device voice.',
  band:'Layer drum, piano, guitar and bell sounds. Tap again to stop a sound.'
};
$('#activity').onchange = e => { $('#activity-help').textContent = gameHelp[e.target.value]; };
function startFindGame(mode = $('#activity').value) {
  let items = activeItems();
  if (mode === 'animals') {
    items = board.filter(i=>TinyLibrary.byKey.get(i.catalogKey)?.category==='Animals');
    for (let i=items.length-1;i>0;i--) {
      const j=Math.floor(Math.random()*(i+1));
      [items[i],items[j]]=[items[j],items[i]];
    }
    items = items.slice(0,6);
  }
  if (mode === 'bedtime') items = ['rain','water','owl','piano'].map(key=>board.find(i=>i.catalogKey===key)).filter(Boolean);
  if (mode === 'family') items = customItems().filter(i=>i.photo && i.audio).slice(0,12);
  if (mode === 'band') items = ['drum','piano','guitar','bell'].map(key=>board.find(i=>i.catalogKey===key)).filter(Boolean);
  if (items.length < (mode==='words' ? 1 : 2)) {
    notify(mode==='family' ? 'Add two recordings with photos to play Family voices.' : 'Add more sounds to the play screen first.');
    return;
  }
  if (storyMode) stopStoryMode();
  stopSound();
  audioEngine().resume().catch(()=>{});
  countActivity(mode);
  gamePool=items;
  challengeLevel=Learning.level(prefs.difficulty,insights[mode].results);
  gameItems=['words','band','bedtime'].includes(mode)?items:Learning.pool(items,challengeLevel,prefs.favorites,recentPlays).slice(0,playLimit());
  findMode=mode; findScore=0; findTargetId=null; pattern=[];
  $('#find-bar').hidden=false;
  const free = mode==='words' || mode==='band' || mode==='bedtime';
  document.documentElement.classList.toggle('bedtime',mode==='bedtime');
  updateOutputGain();
  repeatButton.hidden=free;
  repeatButton.lastChild.textContent = mode==='memory' ? ' Show again' : ' Hear again';
  repeatButton.setAttribute('aria-label',mode==='memory' ? 'Show the pattern again' : 'Hear again');
  $('#find-score').hidden=free;
  $('#find-score').textContent='⭐ 0';
  $('#parents').hidden=true; $('#gear').hidden=false; $('#play').inert=false;
  render();
  if (mode==='bedtime') setBedtimeTimer($('#pref-bedtime').value);
  else if (free) gamePrompt.textContent = mode==='words' ? 'Tap a picture to hear its name' : 'Tap to layer sounds';
  else nextFindRound(350);
}
function stopFindGame() {
  if (findMode==='bedtime') setBedtimeTimer(0);
  clearTimeout(findTimer);
  roundToken++; accepting=false; findMode=false; findTargetId=null; gameItems=[];
  $('#find-bar').hidden=true;
  document.documentElement.classList.remove('bedtime'); updateOutputGain();
  stopSound();
  render();
}
function nextFindRound(delay=1200) {
  clearTimeout(findTimer);
  accepting=false; repeatButton.disabled=true;
  const token=++roundToken;
  findTimer=setTimeout(()=>{
    if (token!==roundToken || !findMode || document.hidden) return;
    const nextLevel=Learning.level(prefs.difficulty,insights[findMode]?.results || []);
    if(nextLevel!==challengeLevel){
      challengeLevel=nextLevel;pattern=[];
      gameItems=Learning.pool(gamePool,nextLevel,prefs.favorites,recentPlays).slice(0,playLimit());
      render();
    }
    firstTry=true;
    const choose = () => gameItems[Math.floor(Math.random()*gameItems.length)];
    if (findMode==='memory') {
      if (!pattern.length || pattern.length>=[3,4,6][challengeLevel]) pattern=[];
      pattern.push(choose());
    } else {
      const pool=gameItems.filter(item=>item.id!==findTargetId);
      const chosen=pool[Math.floor(Math.random()*pool.length)];
      findTargetId=chosen.id;
      pattern=[chosen];
    }
    repeatRound();
  },delay);
}
async function repeatRound() {
  const token=++roundToken;
  stopSound();
  patternIndex=0; accepting=false; repeatButton.disabled=true;
  const memory=findMode==='memory';
  if (memory) {
    for (const [index,item] of pattern.entries()) {
      if (token!==roundToken || document.hidden) return;
      gamePrompt.textContent='Watch · '+(index+1)+' / '+pattern.length;
      const tile=$('#grid').children[gameItems.indexOf(item)];
      if (tile) tile.dataset.step = index+1;
      tile?.classList.add('memory-cue');
      await playSound(item,{skipLabels:true,forceMain:true,maxSeconds:1,waitForEnd:true,noIndicator:true});
      tile?.classList.remove('memory-cue');
      await new Promise(resolve=>setTimeout(resolve,230));
    }
    if (token!==roundToken || document.hidden) return;
    gamePrompt.textContent='Your turn · 1 / '+pattern.length;
  } else if (findMode==='animals') {
    gamePrompt.textContent='Find '+pattern[0].name;
    speakDeviceLabel(gamePrompt.textContent);
  } else {
    gamePrompt.textContent=findMode==='family' ? 'Who is speaking?' : 'Find the sound';
    playSound(pattern[0],{noIndicator:true,skipLabels:true,forceMain:true});
  }
  accepting=true; repeatButton.disabled=false;
}
async function handleFindTap(item,tile,url) {
  if (findMode==='bedtime') { if (bedtimeEndsAt && Date.now() >= bedtimeEndsAt) return; playSound(item,{fromTile:true,forceMain:true,skipLabels:true}); return; }
  if (findMode==='band') {
    if (isTilePlaying(item.id)) stopTileSound(item.id);
    else playSound(item,{keepOthers:true,skipLabels:true,forceMain:true});
    return;
  }
  if (findMode==='words') {
    const token=++roundToken;
    stopSound();
    gamePrompt.textContent=item.name;
    if (extrasFor(item).spokenLabel) await playLabelClip(item,playSequence,()=>token===roundToken);
    else await speakDeviceLabel(item.name);
    if (token===roundToken && !document.hidden) playSound(item,{skipLabels:true,forceMain:true});
    return;
  }
  if (!accepting) return;
  if (pattern[patternIndex]?.id!==item.id) {
    if(firstTry)countActivity(findMode,false);
    firstTry=false;
    accepting=false;
    repeatButton.disabled=true;
    tile.classList.remove('wrong-shake'); void tile.offsetWidth; tile.classList.add('wrong-shake');
    gamePrompt.textContent=findMode==='memory' ? 'Watch again' : 'Listen again';
    findTimer=setTimeout(repeatRound,650);
    return;
  }
  if (++patternIndex < pattern.length) {
    gamePrompt.textContent='Your turn · '+(patternIndex+1)+' / '+pattern.length;
    playSound(item,{skipLabels:true,forceMain:true,maxSeconds:.6});
    return;
  }
  if(firstTry)countActivity(findMode,true);
  $('#find-score').textContent='⭐ '+(++findScore);
  gamePrompt.textContent=findMode==='memory' ? 'You got it!' : 'Yes! '+item.name;
  tile.classList.remove('found-burst'); void tile.offsetWidth; tile.classList.add('found-burst');
  stopSound();
  if (findMode==='animals') playSound(item,{skipLabels:true,forceMain:true,maxSeconds:1.3});
  else playChime();
  if (!prefs.calmMode && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    flash(item,url);
    launchConfetti();
  }
  nextFindRound(1500);
}
repeatButton.onclick=repeatRound;
$('#toggle-find').onclick=()=>startFindGame();
$('#bedtime-play').onclick=()=>startFindGame('bedtime');
document.addEventListener('visibilitychange',()=>{
  if (!findMode) return;
  if (document.hidden) { roundToken++; clearTimeout(findTimer); accepting=false; }
  else if (!repeatButton.hidden) {
    if (pattern.length && patternIndex < pattern.length) repeatRound();
    else nextFindRound(350);
  }
});

/* Story / phrase builder */
function renderStoryBar() {
  const host = $('#story-queue'); host.replaceChildren();
  if (!storyQueue.length) {
    host.textContent = 'Tap 2–3 tiles to build a story';
  } else {
    storyQueue.forEach((id, idx) => {
      const item = board.find(i => i.id === id);
      if (!item) return;
      const chip = document.createElement('span'); chip.className = 'story-chip';
      chip.style.setProperty('--tile-color', effectiveColor(item));
      chip.textContent = `${effectiveEmoji(item)} ${item.name}`;
      if (idx > 0) { const arrow = document.createElement('span'); arrow.textContent = '→'; arrow.style.opacity = '.5'; host.append(arrow); }
      host.append(chip);
      host.scrollLeft = host.scrollWidth;
    });
  }
  $('#story-play').disabled = storyPlaying || storyQueue.length < 1;
  $('#story-clear').disabled = storyPlaying || storyQueue.length === 0;
}
function startStoryMode() {
  if (!activeItems().length) { notify('Put at least 1 sound on the play screen first.'); return; }
  if (findMode) stopFindGame();
  countActivity('story');
  storyMode = true; storyQueue = []; storyPlaying = false;
  $('#story-bar').hidden = false;
  $('#toggle-story').textContent = 'Stop story';
  $('#parents').hidden = true; $('#gear').hidden = false; $('#play').inert = false;
  stopSound();
  renderStoryBar();
}
function stopStoryMode() {
  storyMode = false; storyQueue = []; storyPlaying = false;
  $('#story-bar').hidden = true;
  $('#toggle-story').textContent = 'Start story';
}
function handleStoryTap(item) {
  if (storyPlaying) return;
  if (storyQueue.length >= 3) storyQueue.shift();
  storyQueue.push(item.id);
  renderStoryBar();
  playSound(item, { ignoreStop: true });
}
async function playStoryQueue() {
  if (storyPlaying || !storyQueue.length) return;
  storyPlaying = true;
  renderStoryBar();
  stopSound();
  try {
    for (const id of [...storyQueue]) {
      if (!storyMode || document.hidden || !$('#parents').hidden) break;
      const item = board.find(i => i.id === id);
      if (!item) continue;
      await playSound(item, { ignoreStop: true, keepOthers: true, forceMain: true, waitForEnd: true });
      if (!storyMode || document.hidden || !$('#parents').hidden) break;
      await new Promise(resolve => setTimeout(resolve, 250));
    }
  } finally {
    storyPlaying = false;
    renderStoryBar();
  }
}
$('#story-play').onclick = () => playStoryQueue();
$('#story-clear').onclick = () => { stopSound(); storyQueue = []; renderStoryBar(); };
$('#toggle-story').onclick = () => { if (storyMode) { stopStoryMode(); notify('Story builder stopped.'); } else startStoryMode(); };

/* Bedtime auto-quiet timer */
function setBedtimeTimer(minutes) {
  clearInterval(bedtimeInterval);
  const mins = Number(minutes) || 0;
  if (mins <= 0) {
    bedtimeEndsAt = 0;
    updateWakeLock();
    gamePrompt.textContent = 'Bedtime';
    $('#moon-dot').hidden = true;
    updateOutputGain();
    return;
  }
  bedtimeEndsAt = Date.now() + mins * 60000;
  updateWakeLock(); updateOutputGain();
  $('#moon-dot').hidden = false;
  const tick = () => {
    const left = Math.max(0, bedtimeEndsAt - Date.now());
    if (left <= 0) {
      clearInterval(bedtimeInterval);
      // Keep the expired deadline until the parent leaves bedtime.
      $('#moon-dot').hidden = true;
      stopSound();
      updateOutputGain();
      gamePrompt.textContent = 'Good night';
      return;
    }
    const seconds = Math.ceil(left/1000), mm = Math.floor(seconds/60), ss = seconds%60;
    gamePrompt.textContent = `${mm}:${String(ss).padStart(2, '0')} left`;
    if (left < 30000) updateOutputGain();
  };
  tick();
  bedtimeInterval = setInterval(tick, 1000);
}

const activeItems = () => board.filter(item => item.active !== false);
const customItems = () => board.filter(item => !TinyLibrary.isLibrary(item));
const renderPhotos = new Map();
function photoFor(item) {
  if (!item.photo) return null;
  if (!renderPhotos.has(item.id)) { const url = URL.createObjectURL(item.photo); renderPhotos.set(item.id, url); urls.push(url); }
  return renderPhotos.get(item.id);
}
function showSettingsTab(name, focus = false, scroll = false) {
  settingsTab = name;
  for (const key of settingsTabs) {
    const selected = key === name;
    $('#tab-' + key).setAttribute('aria-selected', String(selected));
    $('#tab-' + key).tabIndex = selected ? 0 : -1;
    $('#panel-' + key).hidden = !selected;
  }
  const counts = TinyLibrary.counts(board);
  $('#settings-heading').textContent = { play: 'On the play screen', sounds: 'All sounds', settings: 'Modes & settings' }[name];
  $('#count').textContent = name === 'play' ? `${counts.active} / ${playLimit()}` : name === 'sounds' ? `${counts.custom} / 25 saved` : '';
  $('#count').hidden = name==='settings';
  $('#collection-helper').textContent = {
    play: prefs.toddler ? 'Toddler mode · up to six large tiles.' : 'Choose up to 12 sounds. Drag to reorder.',
    sounds: 'Recordings and added sounds share 25 spaces.',
    settings: 'Switch themes, play Find the sound, adjust volume, or back up your board.'
  }[name];
  if (name === 'settings') renderSettingsPanel();
  if (focus) $('#tab-' + name).focus({ preventScroll: true });
  if (scroll) {
    $('#parents').scrollTop = 0;
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
      $('#panel-'+name).animate?.([{opacity:.6,transform:'translateY(5px)'},{opacity:1,transform:'none'}],{duration:165,easing:'ease-out'});
  }
}
function requestDelete(item) {
  if (TinyLibrary.isLibrary(item)) return;
  deleteId = item.id; $('#delete-description').textContent = `Delete “${item.name}” for all players and synced devices?`;
  $('#delete-error').hidden = true; $('#delete-dialog').showModal(); $('#keep').focus();
}
function playLimit() { return prefs.toddler ? 6 : MAX_BUTTONS; }
function playerControls() {
  $('#player-name').textContent=prefs.playerName;
  $('#theme').value=prefs.theme;
  document.documentElement.dataset.theme=prefs.theme;
}
function editPlayers() {
  const host=$('#player-list');
  host.replaceChildren();
  for (const target of prefs.players) {
    const row=document.createElement('div'); row.className='player-choice';
    const button=document.createElement('button'); button.className='button light';
    button.textContent=target.settings.playerName;
    button.onclick=()=>savePlayer(Players.switchTo(board,prefs,target));
    const remove=iconButton('×','Remove '+target.settings.playerName);
    remove.onclick=()=>{
      if(confirm('Remove this profile and its board? All sounds stay in the family collection.'))
        savePlayer({board,prefs:{...prefs,players:prefs.players.filter(p=>p!==target)}});
    };
    row.append(button,remove); host.append(row);
  }
  $('#nickname').value=prefs.playerName;
  $('#toddler').checked=!!prefs.toddler;
  $('#new-player').hidden=prefs.players.length>=7;
  $('#player-error').textContent='';
  $('#players').showModal();
}
async function savePlayer(next) {
  if(busyBoard || saving || pendingWrites) return;
  busyBoard=true;
  try {
    const data={...profile(),prefs:next.prefs};
    await writeBoard(next.board,{profile:data,backup:true});
    board=next.board; applyProfile(data); await loadInsights(); stopSound(); clipCursors.clear();
    setBedtimeTimer(0); $('#pref-bedtime').value='0';
    $('#players').close(); render();
  } catch(err) { $('#player-error').textContent=storageMessage(err); }
  finally { busyBoard=false; }
}
$('#choose-player').onclick=editPlayers;
$('#close-players').onclick=()=>$('#players').close();
function uniqueName(input,current) {
  const name=input.value.trim();
  if(!name || [prefs,...prefs.players.map(p=>p.settings)].some(p=>p.playerId!==current && p.playerName.toLowerCase()===name.toLowerCase())) {
    $('#player-error').textContent='Choose a different nickname for each player.';
    return null;
  }
  return name;
}
$('#change-player').onsubmit=e=>{
  e.preventDefault();
  const playerName=uniqueName($('#nickname'),prefs.playerId);
  if(!playerName) return;
  const toddler=$('#toddler').checked;
  const next={...prefs,playerName,toddler};
  if(toddler && !prefs.toddler) Object.assign(next,{chordMode:false,fullScreenFlash:false,maxVolume:Math.min(.45,prefs.maxVolume),difficulty:'easy'});
  savePlayer({prefs:next,board:Players.select(board,activeItems().map(i=>i.id),toddler?6:12)});
};
$('#new-player').onsubmit=e=>{
  e.preventDefault();
  const playerName=uniqueName($('#new-name'));
  if(!playerName || prefs.players.length>=7) return;
  const {players,...settings}=DEFAULT_PREFS;
  Object.assign(settings,{playerName,playerId:crypto.randomUUID(),appearance:prefs.appearance});
  const ids=['puppy','kitty','duck','car'].map(key=>board.find(i=>i.catalogKey===key)?.id);
  savePlayer(Players.switchTo(board,prefs,{settings,ids}));
  $('#new-name').value='';
};
$('#theme').onchange=async e=>{
  prefs.theme=e.target.value;
  document.documentElement.dataset.theme=prefs.theme;
  if(await persistProfile()) playerControls();
};
function render() {
  playerControls();
  urls.forEach(url => URL.revokeObjectURL(url)); urls = []; renderPhotos.clear();
  applyThemePrefs();
  const grid = $('#grid'), list = $('#edit-list'), active = findMode ? gameItems : activeItems(); grid.replaceChildren(); list.replaceChildren();
  const span = layoutGrid(grid,active.length);
  if (beforeShuffle?.shuffled !== board) { beforeShuffle=null; $('#undo-shuffle').hidden=true; }
  updateWakeLock();
  active.forEach((item, index) => {
    const url = photoFor(item), color = effectiveColor(item);
    const tile = document.createElement('button');
    tile.type = 'button'; tile.className = 'sound-tile' + (url ? ' has-photo' : '');
    tile.dataset.id = item.id;
    tile.style.gridColumn = 'span ' + span(index);
    tile.style.setProperty('--tile-color', color);
    tile.setAttribute('aria-label', `Play ${item.name}`);
    tile.setAttribute('aria-pressed', String(isTilePlaying(item.id)));
    const content = document.createElement('span'); content.className = 'tile-content'; content.append(visual(item, url));
    const name = document.createElement('span'); name.className = 'tile-name'; name.textContent = item.name; content.append(name);
    tile.append(content);
    const glow=document.createElement('span');
    glow.className='voice-glow'; glow.setAttribute('aria-hidden','true');tile.append(glow);
    const indicator = document.createElement('span'); indicator.className = 'play-indicator'; indicator.setAttribute('aria-hidden', 'true');
    indicator.innerHTML = '<i></i><i></i><i></i>'; tile.append(indicator);
    const extrasCount = (extrasFor(item).extraClips || []).filter(c => c?.audio instanceof Blob).length;
    if (extrasCount > 0) {
      const dots = document.createElement('span'); dots.className = 'clip-dots'; dots.setAttribute('aria-hidden', 'true');
      const cur = (clipCursors.get(item.id) || 0) % (1 + extrasCount);
      for (let i = 0; i < 1 + extrasCount; i++) {
        const dot = document.createElement('i'); if (i === cur) dot.className = 'active'; dots.append(dot);
      }
      tile.append(dots);
    }
    const triggerTap = (event) => {
      if (haptic.checked && !prefs.calmMode && findMode!=='bedtime') navigator.vibrate?.(12);
      if (findMode) { handleFindTap(item, tile, url); return; }
      if (storyMode) { handleStoryTap(item); return; }
      const wasPlaying = prefs.tapAgainToStop && isTilePlaying(item.id);
      if (!wasPlaying) { rememberPlay(item.id); flash(item, url); }
      playSound(item, { fromTile: true });
    };
    tile.addEventListener('pointerdown', event => { if (event.button !== 0 || event.isPrimary === false) return; event.preventDefault(); triggerTap(event); });
    tile.addEventListener('click', event => { if (event.detail === 0) triggerTap(event); });
    grid.append(tile);

    const card = document.createElement('article'); card.className = 'edit-card'; card.dataset.id = item.id; card.style.setProperty('--tile-color', color);
    const edit = document.createElement('button'); edit.type = 'button'; edit.className = 'card-edit'; edit.setAttribute('aria-label', `Edit ${item.name}`);
    const thumb = document.createElement('span'); thumb.className = 'card-thumb'; thumb.append(visual(item, url));
    const title = document.createElement('span'); title.className = 'card-title'; title.textContent = item.name;
    const detail = document.createElement('span'); detail.className = 'card-detail';
    const metaParts = [TinyLibrary.isLibrary(item) || savedBonusKey(item) ? 'Built-in' : 'My recordings'];
    if (extrasCount > 0) metaParts.push(`${1 + extrasCount} clips`);
    if (extrasFor(item).spokenLabel) metaParts.push('Label');
    detail.textContent = metaParts.join(' · ');
    edit.append(thumb, title, detail); edit.onclick = () => openEditor(item); card.append(edit);
    const controls = document.createElement('div'); controls.className = 'card-controls';
    const handle = iconButton('⠿', `Drag ${item.name} to reorder`); handle.classList.add('drag-handle'); handle.addEventListener('pointerdown', event => startDrag(event, item.id, card));
    const move = document.createElement('div'); move.className = 'move-controls'; const up = iconButton('←', `Move ${item.name} up`), down = iconButton('→', `Move ${item.name} down`);
    up.disabled = index === 0; down.disabled = index === active.length - 1; up.onclick = () => reorder(item.id, index - 1); down.onclick = () => reorder(item.id, index + 1); move.append(up, down);
    const remove = iconButton('−', `Remove ${item.name} from play`); remove.onclick = () => togglePlay(item.id); controls.append(handle, move, remove); card.append(controls); list.append(card);
  });
  if (!active.length) {
    const empty = document.createElement('p');
    empty.className = 'empty-play';
    empty.append($('.wordmark .logo-mark').cloneNode(true), 'Hold the gear to choose sounds for play.');
    grid.append(empty);
    list.textContent = 'Choose favorites from Sounds.';
  }
  $('#active-tab-count').textContent = active.length;
  $('#add').disabled = !storageOK || customItems().length >= MAX_CUSTOM; $('#add').title = customItems().length >= MAX_CUSTOM ? 'Your 25 custom sound spaces are full. Remove a recording to add another.' : '';
  renderSavedCollections(); showSettingsTab(settingsTab);
  updatePlayingClasses();
  const keep = new Set(active.map(item => item.id)); keep.add('preview');
  for (const key of buffers.keys()) { if (!keep.has(key.split(':')[0])) buffers.delete(key); }
}
$('#favorites').onclick = () => {
  onlyFavorites = !onlyFavorites;
  $('#favorites').setAttribute('aria-pressed', String(onlyFavorites));
  $('#favorites').textContent = onlyFavorites ? '★' : '☆';
  renderSavedCollections();
};
function favoriteButton(key, name) {
  const marked = prefs.favorites.includes(key);
  const button = iconButton(marked ? '★' : '☆', 'Favorite ' + name);
  button.classList.add('favorite');
  button.title=marked ? 'Remove from favorites' : 'Add to favorites';
  button.setAttribute('aria-pressed', String(marked));
  button.onclick = async () => {
    const old = prefs.favorites;
    button.textContent=marked ? '☆' : '★';
    button.setAttribute('aria-pressed',String(!marked));
    prefs.favorites = marked ? old.filter(id=>id!==key) : [...old,key];
    button.disabled = true;
    const ok=await persistProfile();
    if (!ok) prefs.favorites = old;
    else notify(marked ? name+' removed from favorites.' : name+' added to favorites.');
    renderSavedCollections();
    const next = [...document.querySelectorAll('.favorite')].find(b=>b.getAttribute('aria-label')===button.getAttribute('aria-label'));
    (next || $('#favorites')).focus({preventScroll:true});
  };
  return button;
}
$('#close-sound').onclick = () => $('#sound-menu').close();
function savedCard(item, library, key) {
  const card = document.createElement('article'); card.className = 'saved-card'; card.dataset.id = item.id; card.style.setProperty('--tile-color', effectiveColor(item));
  const preview = document.createElement('button'); preview.type = 'button'; preview.className = 'saved-preview'; preview.setAttribute('aria-label', `Preview ${item.name}`);
  const image = visual(item, photoFor(item)); if (image.tagName === 'IMG') image.loading = 'lazy'; preview.append(image);
  preview.onclick = () => { $('#library-preview-status').textContent = `Previewing ${item.name}`; playSound(item,{exclusive:true}); };
  const title = document.createElement('h3'); title.className = 'saved-name'; title.textContent = item.name;
  const subtitle = document.createElement('p'); subtitle.className = 'saved-detail'; const source=library ? TinyLibrary.byKey.get(item.catalogKey).category : savedBonusKey(item) ? 'Built-in copy' : 'My recording';
  subtitle.textContent=source+(item.active!==false?' · On play':'');
  const toggle = document.createElement('button'); toggle.type = 'button'; toggle.className = 'saved-toggle' + (item.active !== false ? ' selected' : ''); toggle.setAttribute('aria-label', `Use ${item.name} on play screen`); toggle.setAttribute('aria-pressed', String(item.active !== false)); toggle.textContent = item.active !== false ? '✓ On play' : '+ Add to play'; toggle.disabled = !storageOK; toggle.onclick = () => togglePlay(item.id);
  const actions = document.createElement('div'); actions.className = 'saved-actions';
  const more = iconButton('•••', 'More actions for ' + item.name);
  more.setAttribute('aria-haspopup','dialog');
  more.onclick = () => {
    const menu = $('#sound-menu');
    $('#sound-title').textContent = item.name;
    $('#sound-edit').textContent = library ? 'Customize sound' : 'Edit sound';
    $('#sound-edit').onclick = () => { menu.close(); openEditor(item); };
    $('#sound-delete').hidden = library;
    $('#sound-delete').onclick = () => { menu.close(); requestDelete(item); };
    menu.showModal();
  };
  actions.append(favoriteButton(key,item.name),more);
  card.append(preview, title, subtitle, toggle, actions); return card;
}
function bonusCard(def) {
  const card = document.createElement('article'); card.className = 'saved-card'; card.style.setProperty('--tile-color', def.color);
  const preview = document.createElement('button'); preview.type = 'button'; preview.className = 'saved-preview'; preview.setAttribute('aria-label', `Preview ${def.name}`);
  const emoji = document.createElement('span'); emoji.className = 'tile-emoji'; paintSymbol(emoji,def.emoji,def.key); preview.append(emoji);
  preview.onclick = () => { $('#library-preview-status').textContent = `Previewing ${def.name}`; playSound({ id: `bonus-${def.key}`, name: def.name, bonusKey: def.key },{exclusive:true}); };
  const title = document.createElement('h3'); title.className = 'saved-name'; title.textContent = def.name;
  const subtitle = document.createElement('p'); subtitle.className = 'saved-detail'; subtitle.textContent = 'Built-in · '+def.category;
  const toggle = document.createElement('button'); toggle.type = 'button'; toggle.className = 'saved-toggle'; toggle.textContent = '+ Add to play'; toggle.disabled = !storageOK || customItems().length >= MAX_CUSTOM;
  toggle.onclick = async () => {
    if (customItems().length >= MAX_CUSTOM) { notify('Your 25 custom sound spaces are full. Delete a recording to add this sound.'); return; }
    const item = TinyLibrary.createBonus(def.key, false);
    itemExtras[item.id] = { ...(itemExtras[item.id] || {}), bonusKey: def.key };
    const shouldActivate = activeItems().length < playLimit();
    if (shouldActivate) item.active = true;
    const ok = await commitCollection([...board, item]);
    if (ok) {
      if (shouldActivate) notify(`${def.name} added to play!`);
      else openSwap(item);
    }
  };
  const actions = document.createElement('div'); actions.className = 'saved-actions';
  actions.append(favoriteButton('bonus-' + def.key, def.name));
  card.append(preview, title, subtitle, toggle, actions);
  return card;
}
function savedBonusKey(item) {
  // Synced boards can lack local extras. Never identify a recording by name alone.
  const key = extrasFor(item).bonusKey;
  const def = TinyLibrary.bonusByKey.get(key) || TinyLibrary.bonusDefinitions.find(d => d.name === item.name && d.emoji === item.emoji);
  if (!def || !item.audio || !/^audio\/(mpeg|mp3)(;|$)/i.test(item.audio.type)) return null;
  return item.audio.size === TinyLibrary.bonusAudio(def.key).size ? def.key : null;
}
function renderSavedCollections() {
  const list = $('#library-list'), categoryInput = $('#library-category');
  list.replaceChildren();
  const query = $('#library-search').value.trim().toLowerCase();
  categoryInput.hidden = soundsFilter === 'custom';
  const category = categoryInput.hidden ? 'All' : categoryInput.value;
  const matches = name => name.toLowerCase().includes(query);
  const bonuses = new Map(), recordings = [];
  for (const item of customItems()) {
    const key = savedBonusKey(item);
    if (key && !bonuses.has(key)) bonuses.set(key, item);
    else recordings.push(item);
  }
  $('#sounds-tab-count').textContent = TinyLibrary.definitions.length + TinyLibrary.bonusDefinitions.length + recordings.length;
  if (soundsFilter !== 'builtin' && category === 'All') {
    for (const item of recordings) if (matches(item.name) && (!onlyFavorites || prefs.favorites.includes(item.id))) list.append(savedCard(item, false, item.id));
  }
  if (soundsFilter !== 'custom') {
    for (const def of [...TinyLibrary.definitions, ...TinyLibrary.bonusDefinitions]) {
      if (category !== 'All' && category !== def.category) continue;
      const item = def.bonus ? bonuses.get(def.key) : board.find(i => i.catalogKey === def.key);
      if (!matches(def.name) && !(item && matches(item.name))) continue;
      const key = def.bonus ? 'bonus-' + def.key : item.id;
      if (onlyFavorites && !prefs.favorites.includes(key)) continue;
      list.append(item ? savedCard(item, !def.bonus, key) : bonusCard(def));
    }
  }
  $('#library-preview-status').textContent = list.childElementCount ? 'Tap a picture to preview a sound.' :
    onlyFavorites ? 'No favorites here. Turn off the star filter and tap a star to save a sound.' : soundsFilter === 'custom' && !recordings.length ? 'Choose “Add a sound” to make your first recording.' : 'No sounds found. Try another search or filter.';
}
function renderSettingsPanel() {
  $('#difficulty').value=prefs.difficulty;
  $('#pref-tap-feedback').checked = Boolean(prefs.tapFeedback);
  $('#pref-fullscreen-flash').checked = Boolean(prefs.fullScreenFlash);
  $('#pref-tap-stop').checked = Boolean(prefs.tapAgainToStop);
  $('#pref-chord-mode').checked = Boolean(prefs.chordMode);
  $('#pref-calm-mode').checked = Boolean(prefs.calmMode);
  $('#pref-high-contrast').checked = Boolean(prefs.highContrast);
  $('#pref-max-volume').value = Math.round((prefs.maxVolume || 0.65) * 100);
  $('#max-volume-val').textContent = `${$('#pref-max-volume').value}%`;
  updateLabelControls();
  $('#pref-spoken-labels').value = prefs.spokenLabels || 'off';
  $('#pref-tts-fallback').checked = Boolean(prefs.ttsFallback);
  $('#pref-say-it-pause').checked = Boolean(prefs.sayItPause);

  $('#toggle-story').textContent = storyMode ? 'Stop story' : 'Start story';

  const host = $('#preset-list'); host.replaceChildren();
  for (const p of TinyLibrary.presets) {
    const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'preset-card';
    btn.innerHTML = `<span class="preset-emoji">${p.emoji}</span><span class="preset-name"></span><span class="preset-desc"></span>`;
    btn.querySelector('.preset-name').textContent = p.name;
    btn.querySelector('.preset-desc').textContent = p.description;
    btn.onclick = () => applyPreset(p);
    host.append(btn);
  }
  for (const p of customPresets) {
    const wrap = document.createElement('div'); wrap.style.position = 'relative';
    const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'preset-card'; btn.style.width = '100%';
    btn.innerHTML = `<span class="preset-emoji"></span><span class="preset-name"></span><span class="preset-desc"></span>`;
    btn.querySelector('.preset-emoji').textContent = p.emoji || '⭐';
    btn.querySelector('.preset-name').textContent = p.name;
    btn.querySelector('.preset-desc').textContent = `${(p.ids || []).length} saved tiles`;
    btn.onclick = () => applyCustomPreset(p);
    const del = iconButton('×', `Delete preset ${p.name}`); del.classList.add('preset-del');
    del.onclick = async (e) => {
      e.stopPropagation();
      customPresets = customPresets.filter(x => x.id !== p.id);
      if (!await persistProfile()) return;
      renderSettingsPanel();
    };
    wrap.append(btn, del); host.append(wrap);
  }
}
async function applyPreset(preset) {
  if (busyBoard || saving) return;
  let working = [...board];
  let targetIds = [];
  if (preset.familyOnly) {
    targetIds = working.filter(item => !TinyLibrary.isLibrary(item) && item.photo).slice(0, playLimit()).map(i => i.id);
    if (!targetIds.length) { notify('Add a custom sound with a photo first to use Family Faces.'); return; }
  } else {
    for (const key of (preset.keys || [])) {
      const found = working.find(i => TinyLibrary.isLibrary(i) && i.catalogKey === key);
      if (found) targetIds.push(found.id);
    }

    for (const bkey of (preset.bonusKeys || [])) {
      const existing = working.find(i => !TinyLibrary.isLibrary(i) && savedBonusKey(i) === bkey);
      if (existing) { targetIds.push(existing.id); continue; }
      if (targetIds.length < playLimit() && working.filter(i => !TinyLibrary.isLibrary(i)).length < MAX_CUSTOM) {
        const def = TinyLibrary.bonusByKey.get(bkey);
        if (def) {
          const item = TinyLibrary.createBonus(bkey, false);
          itemExtras[item.id] = { ...(itemExtras[item.id] || {}), bonusKey: bkey };
          working.push(item); targetIds.push(item.id);
        }
      }
    }

  }
  const activeSet = new Set(targetIds.slice(0, playLimit()));
  const ordered = [];
  for (const id of targetIds.slice(0, playLimit())) {
    const it = working.find(x => x.id === id);
    if (it) ordered.push({ ...it, active: true });
  }
  for (const it of working) if (!activeSet.has(it.id)) ordered.push({ ...it, active: false });
  if (preset.calm) { prefs.calmMode = true; await persistPrefs(); }
  if (await commitCollection(ordered)) notify(`Switched to ${preset.name}${preset.calm ? ' (calm mode on)' : ''}.`);
}
async function applyCustomPreset(preset) {
  if (busyBoard || saving) return;
  const ids = (preset.ids || []).filter(id => board.some(item => item.id === id)).slice(0, playLimit());
  if (!ids.length) { notify('None of the sounds in this preset exist on your board anymore.'); return; }
  const set = new Set(ids);
  const next = [
    ...ids.map(id => ({ ...board.find(item => item.id === id), active: true })),
    ...board.filter(item => !set.has(item.id)).map(item => ({ ...item, active: false }))
  ];
  if (await commitCollection(next)) notify(`Switched to “${preset.name}”.`);
}
$('#save-preset-form').onsubmit = async (e) => {
  e.preventDefault();
  const name = $('#preset-name').value.trim();
  const active = activeItems();
  if (!name) { notify('Enter a name for this preset.'); return; }
  if (!active.length) { notify('Put at least one sound on play first.'); return; }
  customPresets.push({ id: crypto.randomUUID(), name, emoji: effectiveEmoji(active[0]), ids: active.map(i => i.id) });
  if (!await persistProfile()) return;
  $('#preset-name').value = '';
  renderSettingsPanel();
  notify(`Saved preset “${name}”.`);
};

function iconButton(text,label) {
  const el = document.createElement('button');
  el.type='button'; el.className='icon-button'; el.setAttribute('aria-label',label);
  const path = {'×':'M6 6l12 12M18 6 6 18','−':'M5 12h14','←':'M20 12H4m7-7-7 7 7 7','→':'M4 12h16m-7-7 7 7-7 7',
    '⠿':'M8 6h1m6 0h1M8 12h1m6 0h1M8 18h1m6 0h1','•••':'M5 12h1m6 0h1m6 0h1'}[text];
  if(path) el.innerHTML='<svg class="nav-icon" aria-hidden="true" viewBox="0 0 24 24"><path d="'+path+'"/></svg>';
  else el.textContent=text;
  return el;
}
async function commitCollection(next) {
  if (busyBoard || saving) return false; busyBoard = true;
  try { await writeBoard(next); board = next; render(); if (!boardMedia()) Promise.allSettled(activeItems().map(item => decodeSound(item))); return true; }
  catch (error) { notify(storageMessage(error)); return false; } finally { busyBoard = false; }
}
async function reorder(id, target) {
  const active = activeItems(), from = active.findIndex(item => item.id === id); if (from < 0 || from === target || target < 0 || target >= active.length) return;
  active.splice(target, 0, active.splice(from, 1)[0]); let index = 0; await commitCollection(board.map(item => item.active !== false ? active[index++] : item));
}
async function togglePlay(id) {
  if (busyBoard || saving) return; const item = board.find(item => item.id === id); if (!item) return;
  if (item.active !== false) { await commitCollection(board.map(old => old.id === id ? { ...old, active: false } : old)); return; }
  if (activeItems().length >= playLimit()) { openSwap(item); return; }
  await commitCollection([...board.filter(old => old.id !== id), { ...item, active: true }]);
}
function openSwap(item) {
  swapTarget = item.id; $('#swap-title').textContent = `Make room for ${item.name}`; $('#swap-description').textContent = 'Choose a sound to swap out. It stays in your collection for another day.'; $('#swap-error').hidden = true;
  const options = $('#swap-options'); options.replaceChildren();
  for (const current of activeItems()) {
    const button = document.createElement('button'); button.type = 'button'; button.className = 'swap-option'; button.style.setProperty('--tile-color', effectiveColor(current)); button.setAttribute('aria-label', `Replace ${current.name} with ${item.name}`); button.append(visual(current, photoFor(current))); const label = document.createElement('span'); label.textContent = current.name; button.append(label);
    button.onclick = async () => {
      if (busyBoard) return; const target = board.find(old => old.id === swapTarget); if (!target) return;
      const next = board.filter(old => old.id !== target.id).map(old => old.id === current.id ? { ...old, active: false } : old), index = next.findIndex(old => old.id === current.id); next.splice(index, 0, { ...target, active: true });
      if (await commitCollection(next)) { $('#swap-dialog').close(); swapTarget = null; notify(`${item.name} is on play. ${current.name} is saved in your collection.`); }
    }; options.append(button);
  }
  $('#swap-dialog').showModal();
}
function startDrag(event, id, card) {
  if (event.button !== 0 || busyBoard) return;
  event.preventDefault(); const handle = event.currentTarget; handle.setPointerCapture(event.pointerId); card.classList.add('dragging');
  let target, frame, x, y;
  const scroller = $('#parents');
  const update = () => {
    const top = Math.max(0,$('.settings-controls').getBoundingClientRect().bottom);
    const bottom = scroller.getBoundingClientRect().bottom;
    const delta = y < top+44 ? -Math.min(14,(top+44-y)/3) : y > bottom-52 ? Math.min(14,(y-bottom+52)/3) : 0;
    scroller.scrollTop += delta;
    let nearest = null, distance = Infinity;
    for (const tile of card.parentElement.querySelectorAll('.edit-card')) {
      const b = tile.getBoundingClientRect();
      if (b.bottom<=top || b.top>=bottom) continue;
      const d = Math.hypot(x-b.left-b.width/2,Math.max(top,Math.min(bottom,y))-b.top-b.height/2);
      if (d<distance) { nearest=tile; distance=d; }
    }
    target?.classList.remove('drop-target');
    target=nearest;
    if (target!==card) target?.classList.add('drop-target');
    frame = delta ? requestAnimationFrame(update) : null;
  };
  const move = e => {
    x=e.clientX; y=e.clientY;
    if (!frame) update();
  };
  const finish = e => {
    cancelAnimationFrame(frame);
    handle.removeEventListener('lostpointercapture',cancel);
    handle.removeEventListener('pointermove', move); handle.removeEventListener('pointerup', finish); handle.removeEventListener('pointercancel', cancel);
    card.classList.remove('dragging'); document.querySelectorAll('.drop-target').forEach(el => el.classList.remove('drop-target'));
    if (e.type === 'pointerup' && target && target !== card) reorder(id, activeItems().findIndex(item => item.id === target.dataset.id));
  };
  const cancel = e => finish(e);
  handle.addEventListener('lostpointercapture',cancel); handle.addEventListener('pointermove', move); handle.addEventListener('pointerup', finish); handle.addEventListener('pointercancel', cancel);
}

/* Preferences bindings */
for (const [id, key] of [
  ['pref-tap-feedback', 'tapFeedback'],
  ['pref-fullscreen-flash', 'fullScreenFlash'],
  ['pref-tap-stop', 'tapAgainToStop'],
  ['pref-chord-mode', 'chordMode'],
  ['pref-calm-mode', 'calmMode'],
  ['pref-high-contrast', 'highContrast'],
  ['pref-tts-fallback', 'ttsFallback'],
  ['pref-say-it-pause', 'sayItPause']
]) {
  $('#' + id).onchange = async (e) => { prefs[key] = Boolean(e.target.checked); if (key==='ttsFallback') updateLabelControls(); if (key === 'chordMode' && !prefs.chordMode) stopSound(); await persistPrefs(); };
}
$('#pref-max-volume').oninput = (e) => {
  const v = Number(e.target.value);
  $('#max-volume-val').textContent = `${v}%`;
  prefs.maxVolume = v / 100;
  updateOutputGain();
};
$('#pref-max-volume').onchange = () => persistPrefs();
function labelExample() {
  return activeItems().find(i=>extrasFor(i).spokenLabel) || activeItems()[0] || board.find(TinyLibrary.isLibrary);
}
function updateLabelControls() {
  const recorded = activeItems().filter(i=>extrasFor(i).spokenLabel).length;
  const available = recorded>0 || prefs.ttsFallback;
  $('#label-requirements').textContent = recorded
    ? recorded+(recorded===1 ? ' Play tile has' : ' Play tiles have')+' a recorded name. Device voice can read the rest.'
    : 'No spoken names on Play yet. Turn on device voice or record a name in Edit sound first.';
  const order = $('#pref-spoken-labels');
  order.disabled = !available && prefs.spokenLabels==='off';
  for (const option of order.options) option.disabled = !available && option.value!=='off';
  $('#pref-say-it-pause').disabled = !available || prefs.spokenLabels==='off';
  $('#try-label').textContent='Preview “'+(labelExample()?.name || 'name')+'”';
  $('#label-example').textContent=prefs.spokenLabels!=='off' ? ''
    : 'Preview uses a recorded name or device voice before the sound. It won’t change Play.';
}
$('#try-label').onclick = async () => {
  const item = labelExample();
  if (!item) return;
  const order = prefs.spokenLabels==='after' ? 'after' : 'before';
  const status = $('#label-example'), button = $('#try-label');
  if (button.dataset.playing) { stopSound(); return; }
  status.textContent=(extrasFor(item).spokenLabel ? 'Recorded name' : 'Device voice')+' '+order+' the sound.';
  button.dataset.playing='yes';
  button.textContent='Stop preview';
  try { await playSound(item,{forceMain:true,labelOrder:order,deviceVoice:true}); }
  finally {
    delete button.dataset.playing;
    button.textContent='Preview “'+item.name+'”';
  }
};
$('#pref-spoken-labels').onchange = async e => {
  prefs.spokenLabels=e.target.value;
  updateLabelControls();
  await persistPrefs();
};

/* Print-to-card export */
$('#print-cards').onclick = () => {
  const active = activeItems();
  if (!active.length) { notify('Add at least one sound to the play screen to print cards.'); return; }
  const sheet = $('#print-sheet'); sheet.replaceChildren();
  for (const item of active) {
    const card = document.createElement('div'); card.className = 'print-card';
    card.style.setProperty('--tile-color', effectiveColor(item));
    const vis = visual(item, photoFor(item));
    const label = document.createElement('span'); label.textContent = item.name;
    card.append(vis, label);
    sheet.append(card);
  }
  window.print();
};

/* Export & import offline board backup (.json) */
function blobToDataURL(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = () => reject(r.error); r.readAsDataURL(blob);
  });
}
async function dataURLToBlob(url) {
  if (typeof url !== 'string' || !/^data:(audio\/[a-z0-9.+-]+|image\/jpeg)(;[^,]*)?;base64,/i.test(url)) throw new Error('Invalid backup media.');
  const blob = await (await fetch(url)).blob();
  if (!blob.size || blob.size > 5242880) throw new Error('Empty or oversized backup media.');
  return blob;
}
$('#export-board').onclick = async () => {
  try {
    $('#export-board').disabled=true;
    $('#backup-status').textContent = 'Preparing backup file…';
    const items = [];
    for (const item of board) {
      const lib = TinyLibrary.isLibrary(item);
      items.push({
        id: item.id, name: item.name, emoji: item.emoji, color: item.color,
        demo: Boolean(item.demo), demoKey: item.demoKey || null, demoVersion: item.demoVersion || null,
        kind: lib ? 'library' : 'custom', catalogKey: lib ? item.catalogKey : null, active: item.active !== false,
        audio: lib ? { builtin: item.catalogKey } : (item.audio instanceof Blob ? { dataUrl: await blobToDataURL(item.audio) } : null),
        photo: item.photo instanceof Blob ? { dataUrl: await blobToDataURL(item.photo) } : null
      });
    }
    const serializedExtras = {};
    for (const [id, ex] of Object.entries(itemExtras)) {
      if (!board.some(i => i.id === id)) continue;
      serializedExtras[id] = {
        ...ex,
        spokenLabel: ex.spokenLabel instanceof Blob ? { dataUrl: await blobToDataURL(ex.spokenLabel) } : null,
        extraClips: await Promise.all((ex.extraClips || []).filter(c => c?.audio instanceof Blob).map(async c => ({ id: c.id, dataUrl: await blobToDataURL(c.audio) })))
      };
    }
    const payload = { format: 'tiny-sounds-backup', version: 2, exportedAt: new Date().toISOString(), items, prefs, itemExtras: serializedExtras, customPresets };
    const file = new Blob([JSON.stringify(payload)], { type: 'application/json' });
    if (window.exportNativeBackup) {
      const saved = await window.exportNativeBackup(file);
      $('#backup-status').textContent = saved===false ? 'Cancelled. No backup saved.' : saved ? 'Backup saved. Keep the file private.' : 'Share sheet closed. Check Files for your backup.';
      return;
    }
    const url = URL.createObjectURL(file);
    const a = document.createElement('a'); a.href = url; a.download = `tiny-sounds-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    $('#backup-status').textContent = `Exported ${items.length} sounds (${Math.round(file.size / 1024)} KB).`;
  } catch (err) { $('#backup-status').textContent = 'Could not export. '+(err?.message || 'Please retry.'); }
  finally { $('#export-board').disabled=false; }
};
$('#import-board').onclick = () => $('#import-file').click();
$('#import-file').onchange = async (event) => {
  const file = event.target.files[0]; event.target.value = ''; if (!file) return;
  const revision = boardRevision;
  try {
    if (file.size > 40 * 1024 * 1024) throw new Error('Backup file is larger than 40 MB.');
    const data = JSON.parse(await file.text());
    if (data?.format !== 'tiny-sounds-backup' || !Array.isArray(data.items)) throw new Error('Not a valid Tiny Sounds backup file.');
    const restored = [];
    if (!data.items.length || data.items.length > 50) throw new Error('Invalid board size.');
    for (const raw of data.items) {
      const lib = raw.kind === 'library' && TinyLibrary.byKey.has(raw.catalogKey);
      const audio = lib ? TinyLibrary.audio(raw.catalogKey) : (raw.audio?.dataUrl ? await dataURLToBlob(raw.audio.dataUrl) : null);
      if ((raw.color && !/^#[0-9a-f]{6}$/i.test(raw.color)) || (raw.emoji && (typeof raw.emoji !== 'string' || raw.emoji.length>16))) throw new Error('Invalid tile appearance.');
      if (!audio || !audio.type.startsWith('audio/') || !/^[a-f0-9-]{36}$/i.test(raw.id) || restored.some(i=>i.id===raw.id) || typeof raw.name !== 'string' || !raw.name.trim() || raw.name.length>32) throw new Error('Missing audio or invalid sound. Your board is unchanged.');
      const photo = raw.photo?.dataUrl ? await dataURLToBlob(raw.photo.dataUrl) : null;
      if (raw.photo && photo?.type !== 'image/jpeg') throw new Error('Invalid photo.');
      restored.push({ id: raw.id, name: raw.name, emoji: raw.emoji || '☺', color: raw.color || COLORS[0], demo: lib, demoKey: lib ? raw.catalogKey : null, demoVersion: lib ? TinyLibrary.byKey.get(raw.catalogKey).version : null, kind: lib ? 'library' : 'custom', catalogKey: lib ? raw.catalogKey : null, active: raw.active !== false, audio, photo });
    }
    const normalized = TinyLibrary.normalize(restored);
    const nextExtras = {};
    if (data.itemExtras && typeof data.itemExtras === 'object') {
      for (const [id, ex] of Object.entries(data.itemExtras)) {
        if (!restored.some(item=>item.id===id)) continue;
        if (ex.extraClips && (!Array.isArray(ex.extraClips) || ex.extraClips.length>2 || ex.extraClips.some(c=>!c?.dataUrl))) throw new Error('Invalid extra clips.');
        if (ex.spokenLabel && !ex.spokenLabel.dataUrl) throw new Error('Invalid spoken label.');
        nextExtras[id] = {
          colorOverride: ex.colorOverride || null,
          emojiOverride: ex.emojiOverride || null,
          photoFrame: ex.photoFrame || null,
          trimStart: typeof ex.trimStart === 'number' ? ex.trimStart : 0,
          trimEnd: typeof ex.trimEnd === 'number' ? ex.trimEnd : 1,
          volume: typeof ex.volume === 'number' ? ex.volume : 1,
          bonusKey: ex.bonusKey || null,
          spokenLabel: ex.spokenLabel?.dataUrl ? await dataURLToBlob(ex.spokenLabel.dataUrl) : null,
          extraClips: await Promise.all((ex.extraClips || []).filter(c => c?.dataUrl).map(async c => ({ id: c.id || crypto.randomUUID(), audio: await dataURLToBlob(c.dataUrl) })))
        };
      }
    }
    const next = { prefs:data.prefs || {}, itemExtras:nextExtras, customPresets:data.customPresets || [] };
    BoardSync.validateProfile(next);
    if (!confirm('Replace this board with the imported sounds and settings? A backup will be kept on this device.')) return;
    await syncAdapter.replace(normalized, null, revision, true, next);
    $('#backup-status').textContent = `Imported ${board.length} sounds! Previous board saved as backup.`;
    notify('Backup imported.');
  } catch (err) { $('#backup-status').textContent = `Import failed: ${err?.message || 'invalid file.'}`; }
};

/* Gear hold & navigation */
let holdTimer, holdOrigin = null, holdPointer = null;
function cancelHold() { clearTimeout(holdTimer); holdTimer = null; holdOrigin = null; holdPointer = null; $('#gear').classList.remove('holding'); }
const gateSetting = $('#pref-gate');
let answer;
function enterParentMode() {
  $('#parents').hidden=false; $('#gear').hidden=true; $('#play').inert=true;
  if (findMode) stopFindGame();
  if (storyMode) stopStoryMode();
  $('#back').focus();
}
let checkingAdult = false;
async function requestParentAccess() {
  if (checkingAdult) return;
  const nativeGate = window.localEdition && window.Capacitor?.Plugins?.ParentGate;
  if (!nativeGate?.check) {
    $('#gate-error').textContent = '';
    askAdult();
    return;
  }
  checkingAdult = true;
  try {
    const result = await nativeGate.check({
      dark: document.documentElement.classList.contains('night'),
      highContrast: Boolean(prefs.highContrast)
    });
    if (result?.approved === true && !document.hidden) enterParentMode();
  } catch {
    notify('Could not open the grown-up check. Hold the gear to try again.');
  } finally {
    checkingAdult = false;
  }
}
function askAdult() {
  const a=2+Math.floor(Math.random()*5), b=1+Math.floor(Math.random()*3);
  answer=String(a+b);
  $('#gate-question').textContent='What is '+a+' plus '+b+'?';
  $('#answer').value='';
  // The hold timer has no iOS keyboard activation. Leave input focus to a direct tap.
  if(!$('#gate').open) $('#gate').showModal();
  else $('#gate-title').focus();
}
$('#gate-form').onsubmit=e=>{
  e.preventDefault();
  if($('#answer').value.trim()!==answer){ $('#gate-error').textContent='Try this question instead.';askAdult();return; }
  $('#gate').close();enterParentMode();
};
$('#cancel-gate').onclick=()=>$('#gate').close();
gateSetting.onchange=async()=>{
  try{await storedValue('gate',gateSetting.checked);}
  catch(err){gateSetting.checked=!gateSetting.checked;notify(storageMessage(err));}
};
$('#open-privacy').onclick=async()=>{
  $('#privacy').showModal();
  $('#privacy').scrollTop=0;
  try {
    const response=await fetch('./SOUND-CREDITS.md');
    if(!response.ok) throw Error();
    renderCredits(await response.text());
  } catch { $('#credits').textContent='Credits unavailable. Reopen this panel to retry.'; }
};
$('#close-privacy').onclick=()=>$('#privacy').close();
$('#erase-device').onclick=async()=>{
  const status=$('#erase-status');
  if (!$('#sync-connected').hidden || !$('#sync-recovery').hidden) {
    status.textContent='Sign out in Account before erasing this device.';return;
  }
  if(!storageOK || busyBoard || pendingWrites){ status.textContent='Storage is busy or unavailable.';return; }
  if(!confirm('Erase all local boards, recordings, settings and backups for every player? This cannot be undone. Account copies and exported files will remain.'))return;
  try {
    const tx=db.transaction('state','readwrite'), store=tx.objectStore('state');
    store.clear();
    // Invalidate open windows so an old edit cannot write the erased board back.
    store.put(boardRevision+1,'revision');
    await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);});
    location.reload();
  }catch(err){status.textContent=storageMessage(err);}
};
function renderCredits(markdown) {
  const host = $('#credits');
  host.replaceChildren();
  for (const line of markdown.split('\n')) {
    if (!line.trim() || /^\| (---|Sound \|)/.test(line)) continue;
    const p = document.createElement(line.startsWith('#') ? 'h3' : 'p');
    const content = line.replace(/^#+ /,'').replace(/^\||\|$/g,'').replace(/ \| /g,' · ').replace(/`|\*\*/g,'');
    let offset = 0;
    for (const match of content.matchAll(/\[([^\]]+)\]\((https:\/\/[^ ]+?)\)(?=\s|$|[.,])/g)) {
      p.append(content.slice(offset,match.index));
      const link = document.createElement('a');
      link.href = match[2]; link.textContent = match[1]; link.rel = 'noopener noreferrer'; link.target = '_blank';
      p.append(link);
      offset = match.index + match[0].length;
    }
    p.append(content.slice(offset)); host.append(p);
  }
}
function beginHold(event) {
  if (!initialized || holdTimer) return;
  if (event.type === 'pointerdown') {
    if (event.button !== 0 || event.isPrimary === false) return;
    event.preventDefault(); holdOrigin = { x: event.clientX, y: event.clientY }; holdPointer = event.pointerId;
    try { $('#gear').setPointerCapture(event.pointerId); } catch {}
  }
  clearTimeout(noticeTimer);
  $('#notice').hidden=true;
  $('#gear').classList.add('holding'); holdTimer = setTimeout(() => {
    cancelHold(); stopSound(); $('#flash').hidden = true;
    if (gateSetting.checked) requestParentAccess();
    else enterParentMode();
  }, 3000);
}
$('#gear').addEventListener('pointerdown', beginHold);
$('#gear').addEventListener('click', () => {
  if (!holdTimer && $('#parents').hidden && !$('#gate').open) notify('Press and hold the gear for 3 seconds to open Grownups.');
});
$('#gear').addEventListener('pointermove', e => { if (holdOrigin && Math.hypot(e.clientX - holdOrigin.x, e.clientY - holdOrigin.y) > 16) cancelHold(); });
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) $('#gear').addEventListener(type, cancelHold);
$('#gear').addEventListener('keydown', e => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); beginHold(e); } });
$('#gear').addEventListener('keyup', e => { if (e.key === ' ' || e.key === 'Enter') cancelHold(); });
$('#gear').addEventListener('contextmenu', e => e.preventDefault());
$('#back').onclick = () => { $('#parents').hidden = true; $('#gear').hidden = false; $('#play').inert = false; stopSound(); $('#gear').focus(); };
$('#add').onclick = () => { showSettingsTab(settingsTab, false, true); openEditor(); };
for (const pill of document.querySelectorAll('.source-pills button')) {
  pill.onclick = () => {
    soundsFilter = pill.dataset.source;
    for (const button of pill.parentElement.children) button.setAttribute('aria-pressed', String(button === pill));
    renderSavedCollections();
  };
}
for (const [index, key] of settingsTabs.entries()) {
  $('#tab-' + key).onclick = () => showSettingsTab(key, false, true);
  $('#tab-' + key).onkeydown = e => {
    const keys = settingsTabs; let next;
    if (e.key === 'ArrowRight') next = (index + 1) % keys.length;
    if (e.key === 'ArrowLeft') next = (index + keys.length - 1) % keys.length;
    if (e.key === 'Home') next = 0; if (e.key === 'End') next = keys.length - 1;
    if (next !== undefined) { e.preventDefault(); showSettingsTab(keys[next], true, true); }
  };
}
$('#library-search').oninput = renderSavedCollections; $('#library-category').onchange = renderSavedCollections;
$('#cancel-swap').onclick = () => { if (!busyBoard) $('#swap-dialog').close(); }; $('#swap-dialog').addEventListener('cancel', e => { if (busyBoard) e.preventDefault(); });

/* Editor: color picker, emoji picker, photo framing, trim/waveform, extra clips, spoken label */
// Store a portable character. Draw our own paths for consistent iOS and web artwork.
const symbols = new Map([
  ['★',['Star','M12 2 15 8.6 22 9.5 17 14.6 18.4 22 12 18.4 5.6 22 7 14.6 2 9.5 9 8.6Z']],
  ['♥',['Heart','M12 21C7 17 2 13.5 2 8A5.5 5.5 0 0 1 12 5A5.5 5.5 0 0 1 22 8C22 13.5 17 17 12 21Z']],
  ['♫',['Music','M9 17V5L21 2V15M9 9L21 6M9 17a3.5 3 0 1 0 0 .1M21 15a3.5 3 0 1 0 0 .1']],
  ['☀',['Sun','M17 12a5 5 0 1 0 0 .1M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6 19 19M5 19l1.4-1.4M17.6 6.4 19 5']],
  ['☾',['Moon','M20 16A10 10 0 0 1 9 3a9.5 9.5 0 1 0 11 13ZM17 3v6M14 6h6']],
  ['🐾',['Paw','M6 17Q12 6 18 17Q20 23 12 20Q4 23 6 17ZM6 10a1.8 2.5 0 1 0 0 .1M11 6a1.8 2.5 0 1 0 0 .1M17 6a1.8 2.5 0 1 0 0 .1M22 10a1.8 2.5 0 1 0 0 .1']],
  ['🚙',['Car','M3 16V11L6 5H18L21 11V16H3ZM3 11H21M6 16V19M18 16V19M6 13.5H7M17 13.5H18']],
  ['⌂',['Home','M2 11 12 3 22 11M5 10V21H10V15H14V21H19V10']]
]);
function paintSymbol(el,value,key) {
  if ((key==='xylophone' && value==='🎶') || (key==='whistle' && value==='📣')) {
    // Fixed vector artwork keeps legacy emoji values compatible with saved boards.
    const art=key==='xylophone'
      ? '<path d="M8 29h80M8 69h80" stroke="#674331" stroke-width="6"/>'+
        ['#e95b43','#ff9535','#fada4a','#48ba83','#469dd7','#9869da'].map((color,i)=>
          `<rect x="${4+i*15}" y="${12+i*4}" width="13" height="${74-i*8}" rx="4" fill="${color}" stroke="#382b24" stroke-width="1.5"/><circle cx="${10.5+i*15}" cy="48" r="2" fill="#49382c"/>`).join('')+
        '<path d="M50 10 85 39" stroke="#613f30" stroke-width="5" stroke-linecap="round"/><circle cx="48" cy="9" r="8" fill="#c84132" stroke="#613f30" stroke-width="2"/>'
      : '<g transform="rotate(-20 48 48)" stroke="#243e37" stroke-width="4" stroke-linejoin="round"><circle cx="11" cy="48" r="8" fill="none"/><path fill="#ffb744" d="M34 24H89V42L58 47A24 24 0 1 1 34 24Z"/><circle cx="34" cy="48" r="13" fill="#ff754d"/><path d="M42 25H57V33H42Z" fill="#243e37"/></g>';
    el.innerHTML='<svg class="tile-symbol" aria-hidden="true" viewBox="0 0 96 96" style="stroke:none">'+art+'</svg>';
    return;
  }
  const def = symbols.get(value);
  el.classList.toggle('initials',!def && /^\p{L}{2,}$/u.test(value));
  if (!def) { el.textContent=el.classList.contains('initials') ? tileText(value) : value; return; }
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 24 24'); svg.setAttribute('class','tile-symbol');
  svg.setAttribute('aria-hidden','true');
  const path = document.createElementNS(svg.namespaceURI,'path');
  path.setAttribute('d',def[1]); svg.append(path); el.replaceChildren(svg);
}
function renderPickers() {
  const cp = $('#color-picker'); cp.replaceChildren();
  const curColor = draftExtras?.colorOverride || draft?.color || COLORS[0];
  for (const hex of TinyLibrary.palette) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'color-swatch';
    b.style.background = hex; b.setAttribute('role', 'radio'); b.setAttribute('aria-label', `Color ${hex}`);
    b.setAttribute('aria-checked', String(curColor.toLowerCase() === hex.toLowerCase()));
    b.onclick = () => {
      draft.color = hex;
      draftExtras.colorOverride = hex;
      $('#photo-preview').style.background = hex;
      sketch.style.background = hex;
      renderPickers();
    };
    cp.append(b);
  }
  const ep = $('#emoji-picker'); ep.replaceChildren();
  const curEmoji = draftExtras?.emojiOverride || draft?.emoji || '☺';
  for (const [em,[name]] of symbols) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'emoji-choice';
    paintSymbol(b,em); b.dataset.symbol=em; b.setAttribute('role', 'radio'); b.setAttribute('aria-label', name);
    b.setAttribute('aria-checked', String(curEmoji === em));
    b.onclick = () => {
      draft.emoji = em;
      draftExtras.emojiOverride = em;
      $('#emoji-input').value = '';
      updatePhotoPreview();
      renderPickers();
    };
    ep.append(b);
  }
  $('#emoji-input').value = curEmoji==='☺' || symbols.has(curEmoji) ? '' : curEmoji;
}
const graphemes=typeof Intl.Segmenter==='function' ? new Intl.Segmenter(undefined,{granularity:'grapheme'}) : null;
function tileText(value) {
  const text=value.trim();
  const first=graphemes
    ? graphemes.segment(text)[Symbol.iterator]().next().value?.segment
    : Array.from(text)[0];
  if (first && /[\p{Extended_Pictographic}\p{Regional_Indicator}\u20e3]/u.test(first)) return first.length<=16 ? first : '';
  return Array.from(text.toLocaleUpperCase()).filter(c=>/\p{L}/u.test(c)).slice(0,3).join('');
}
function capitalizeName(value) {
  return value.replace(/(^|\s)(\p{Ll})/gu,(_,space,c)=>space+c.toLocaleUpperCase()).slice(0,32);
}
$('#name').addEventListener('blur',e=>{ if (e.target.value!==draft?.name) e.target.value=capitalizeName(e.target.value); });
$('#emoji-input').oninput = (e) => {
  if (!draft || e.isComposing) return;
  const val=tileText(e.target.value);
  e.target.value=val;
  draft.emoji = val || '☺'; draftExtras.emojiOverride = draft.emoji;
  for (const b of $('#emoji-picker').children) b.setAttribute('aria-checked',String(b.dataset.symbol===val));
  updatePhotoPreview();
};
// Drawings use the same local image format, framing and backup path as photos.
const sketch = $('#sketch'), pen = sketch.getContext('2d');
function clearSketch() {
  sketch.style.background = draftExtras?.colorOverride || draft.color;
  pen.clearRect(0,0,sketch.width,sketch.height);
  $('#use-sketch').disabled=true;
}
$('#draw-icon').ontoggle = () => {
  if ($('#draw-icon').open && $('#use-sketch').disabled) clearSketch();
};
$('#reset-sketch').onclick=clearSketch;
function drawPoint(e) {
  const b = sketch.getBoundingClientRect();
  return [(e.clientX-b.left)*sketch.width/b.width,(e.clientY-b.top)*sketch.height/b.height];
}
sketch.onpointerdown = e => {
  if (!e.isPrimary || e.button!==0) return;
  sketch.setPointerCapture(e.pointerId);
  pen.lineWidth=16; pen.lineCap='round'; pen.lineJoin='round'; pen.strokeStyle=$('#ink').value;
  pen.beginPath(); pen.moveTo(...drawPoint(e)); pen.lineTo(...drawPoint(e)); pen.stroke();
  $('#use-sketch').disabled=false;
};
sketch.onpointermove = e => {
  if (!sketch.hasPointerCapture(e.pointerId)) return;
  pen.lineTo(...drawPoint(e)); pen.stroke();
};
$('#use-sketch').onclick = () => {
  const session = editorSession;
  if (photoPending) return;
  photoPending=true;
  $('#save').disabled=true;
  // Keep the ink on white so the tile tint can change independently after saving.
  const layer = document.createElement('canvas');
  layer.width=sketch.width; layer.height=sketch.height;
  const ctx=layer.getContext('2d');
  ctx.fillStyle='white'; ctx.fillRect(0,0,layer.width,layer.height); ctx.drawImage(sketch,0,0);
  layer.toBlob(blob=>{
    if (session!==editorSession) return;
    photoPending=false;
    $('#save').disabled=recordingPending;
    if (!blob) { editorError('Could not save the drawing. Please try again.'); return; }
    draft.emoji=draftExtras.emojiOverride='✎';
    draft.photo=blob; draftExtras.photoFrame={zoom:1,x:0,y:0};
    $('#draw-icon').open=false;
    updatePhotoPreview();
    $('#photo-preview').scrollIntoView({block:'center'});
  },'image/jpeg',.92);
};
function updatePhotoPreview() {
  if (photoURL) URL.revokeObjectURL(photoURL);
  photoURL = draft.photo ? URL.createObjectURL(draft.photo) : null;
  const drawing = photoURL && (draftExtras.emojiOverride || draft.emoji)==='✎';
  $('#icon-options').hidden = Boolean(photoURL);
  $('#color-options').hidden = $('#draw-icon').hidden = Boolean(photoURL && !drawing);
  const box = $('#photo-preview');
  box.style.background = draftExtras?.colorOverride || draft.color || COLORS[0];
  if (photoURL) {
    const img = document.createElement('img'); img.src = photoURL; img.alt = ''; img.draggable = false;
    if (drawing) img.classList.add('ink-layer');
    guardPhoto(img,draft.photo,draft.name,true);
    applyFrameStyle(img, draftExtras?.photoFrame);
    box.replaceChildren(img); box.classList.add('has-image');
    $('#photo-frame-controls').hidden = Boolean(drawing); $('#clear-photo').hidden = false;
    const z = draftExtras?.photoFrame?.zoom || 1;
    $('#photo-zoom').value = z; $('#photo-zoom-val').textContent = `${z.toFixed(1)}×`;
  } else {
    const span = document.createElement('span'); paintSymbol(span,draftExtras?.emojiOverride || draft.emoji || '☺',draftExtras?.bonusKey || savedBonusKey(draft));
    box.replaceChildren(span); box.classList.remove('has-image');
    $('#photo-frame-controls').hidden = true; $('#clear-photo').hidden = true;
  }
}
$('#photo-zoom').oninput = (e) => {
  if (!draftExtras) return;
  const z = Number(e.target.value);
  draftExtras.photoFrame = { ...(draftExtras.photoFrame || { x: 0, y: 0 }), zoom: z };
  $('#photo-zoom-val').textContent = `${z.toFixed(1)}×`;
  const img = $('#photo-preview img'); if (img) applyFrameStyle(img, draftExtras.photoFrame);
};
$('#photo-reset-frame').onclick = () => {
  if (!draftExtras) return;
  draftExtras.photoFrame = { zoom: 1, x: 0, y: 0 };
  $('#photo-zoom').value = 1; $('#photo-zoom-val').textContent = '1.0×';
  const img = $('#photo-preview img'); if (img) applyFrameStyle(img, draftExtras.photoFrame);
};
$('#clear-photo').onclick = () => { if (!draft) return;
  if ((draftExtras.emojiOverride || draft.emoji)==='✎') draft.emoji=draftExtras.emojiOverride='☺';
  draft.photo = null; draftExtras.photoFrame = null; updatePhotoPreview(); renderPickers(); };
// Drag-to-pan photo framing
let panState = null;
$('#photo-preview').addEventListener('pointerdown', (e) => {
  if (!draft?.photo || !draftExtras) return;
  e.preventDefault();
  $('#photo-preview').setPointerCapture(e.pointerId);
  const f = draftExtras.photoFrame || { zoom: 1, x: 0, y: 0 };
  panState = { x: e.clientX, y: e.clientY, fx: f.x || 0, fy: f.y || 0 };
});
$('#photo-preview').addEventListener('pointermove', (e) => {
  if (!panState || !draftExtras) return;
  const dx = (e.clientX - panState.x) / 65;
  const dy = (e.clientY - panState.y) / 65;
  draftExtras.photoFrame = {
    zoom: draftExtras.photoFrame?.zoom || 1,
    x: Math.max(-1, Math.min(1, panState.fx + dx)),
    y: Math.max(-1, Math.min(1, panState.fy + dy))
  };
  const img = $('#photo-preview img'); if (img) applyFrameStyle(img, draftExtras.photoFrame);
});
for (const ev of ['pointerup', 'pointercancel']) $('#photo-preview').addEventListener(ev, () => { panState = null; });

/* Audio waveform & trim tools */
function drawWaveform() {
  const canvas = $('#waveform'); if (!canvas || !currentWaveformBuffer) return;
  const ctx = canvas.getContext('2d'), w = canvas.width, h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  const data = currentWaveformBuffer.getChannelData(0);
  const s = Math.max(0, Math.min(0.95, Number($('#trim-start').value) || 0));
  const e = Math.max(s + 0.05, Math.min(1, Number($('#trim-end').value) || 1));
  const dur = currentWaveformBuffer.duration;
  $('#trim-start-val').textContent = `${(s * dur).toFixed(1)}s`;
  $('#trim-end-val').textContent = `${(e * dur).toFixed(1)}s`;
  // Shaded excluded regions
  ctx.fillStyle = 'rgba(38,62,52,0.12)';
  ctx.fillRect(0, 0, s * w, h);
  ctx.fillRect(e * w, 0, (1 - e) * w, h);
  // Bars
  const bars = 90, step = Math.max(1, Math.floor(data.length / bars));
  for (let i = 0; i < bars; i++) {
    let peak = 0;
    for (let j = 0; j < step; j++) peak = Math.max(peak, Math.abs(data[i * step + j] || 0));
    const bx = (i / bars) * w;
    const bh = Math.max(3, peak * h * 0.92);
    const inside = (i / bars) >= s && (i / bars) <= e;
    ctx.fillStyle = inside ? '#263e34' : '#9aa39b';
    ctx.fillRect(bx, (h - bh) / 2, Math.max(2, w / bars - 1.5), bh);
  }
}
let takes = [], takeIndex = -1, takeNumber = 0;
function takeSettings() {
  const {trimStart,trimEnd,volume,bonusKey} = draftExtras;
  return {trimStart,trimEnd,volume,bonusKey};
}
function showWaveform() {
  $('#audio-tools').hidden = !currentWaveformBuffer;
  $('#preview').hidden = !draft?.audio;
  $('#trim-start').value = draftExtras.trimStart;
  $('#trim-end').value = draftExtras.trimEnd;
  $('#clip-volume').value = draftExtras.volume;
  $('#clip-volume-val').textContent = Math.round(draftExtras.volume*100)+'%';
  drawWaveform();
}
async function selectTake(index) {
  if (recordingPending || !takes[index]) return;
  stopSound();
  if (takes[takeIndex]) takes[takeIndex].settings = takeSettings();
  takeIndex = index;
  const take = takes[index];
  Object.assign(draft, {audio:take.audio,demo:take.demo});
  Object.assign(draftExtras,take.settings);
  buffers.delete('preview');
  currentWaveformBuffer = take.buffer;
  $('#take-picker').hidden = takes.length<2;
  $('#takes').replaceChildren(...takes.map((t,i)=>new Option(t.name,i)));
  $('#takes').value=String(index);
  showWaveform();
  if (!take.buffer) {
    try {
      take.buffer = await decodeBlob(take.audio);
      if (takes[takeIndex] !== take) return;
      currentWaveformBuffer=take.buffer;
      showWaveform();
    } catch { if (takes[takeIndex]===take) editorError('Could not read this take. Choose another or record again.'); }
  }
}
function addTake(audio,buffer) {
  takes.push({name:'Take '+(++takeNumber),audio,buffer:attenuateBuffer(buffer),demo:false,
    settings:{...ClipTools.analyze(buffer),bonusKey:null}});
  if (takes.length>5) {
    const remove = takes[0].original ? 1 : 0;
    takes.splice(remove,1);
    takeIndex = takeIndex===remove ? -1 : takeIndex-1;
  }
  recordingPending=false;
  selectTake(takes.length-1);
  $('#extra-clips-section').hidden=false;
  $('#record-help').textContent = 'Preview and adjust the selected take. Only this take is saved. Up to five choices stay here while editing.';
}
$('#takes').onchange = e => selectTake(Number(e.target.value));
$('#auto-trim').onclick = () => {
  if (!currentWaveformBuffer) return;
  Object.assign(draftExtras,ClipTools.analyze(currentWaveformBuffer));
  showWaveform();
};
$('#reset-trim').onclick = () => {
  Object.assign(draftExtras,{trimStart:0,trimEnd:1,volume:1});
  showWaveform();
};
$('#import-clip').onclick = () => { if (!recordingPending) $('#clip-file').click(); };
$('#clip-file').onchange = async e => {
  const file=e.target.files[0], session=editorSession;
  e.target.value='';
  if (!file || recordingPending || !draft) return;
  if (/\.aiff?c?$/i.test(file.name)) return editorError('AIFF isn’t supported. Choose WAV, MP3 or M4A instead.');
  stopSound(); editorError(); recordingPending=true;
  $('#save').disabled=$('#takes').disabled=$('#import-clip').disabled=true;
  $('#import-clip').textContent='Reading audio…';
  try {
    const {audio,buffer}=await ClipTools.extract(file,Number($('#import-start').value));
    if (session===editorSession) {
      addTake(audio,buffer);
      $('#import-status').textContent=(file.type.startsWith('video/') ? 'Audio extracted from video. ' : 'Audio imported. ')+buffer.duration.toFixed(1)+' seconds ready to preview.';
    }
  } catch(err) { if (session===editorSession) editorError(err.message); }
  finally {
    if (session===editorSession) { recordingPending=false; resetRecordButtons(); $('#save').disabled=photoPending; }
  }
};
$('#trim-start').oninput = () => {
  let s = Number($('#trim-start').value), e = Number($('#trim-end').value);
  if (s >= e - 0.08) { s = Math.max(0, e - 0.08); $('#trim-start').value = s; }
  if (draftExtras) draftExtras.trimStart = s;
  drawWaveform();
};
$('#trim-end').oninput = () => {
  let s = Number($('#trim-start').value), e = Number($('#trim-end').value);
  if (e <= s + 0.08) { e = Math.min(1, s + 0.08); $('#trim-end').value = e; }
  if (draftExtras) draftExtras.trimEnd = e;
  drawWaveform();
};
$('#clip-volume').oninput = () => {
  const v = Number($('#clip-volume').value);
  if (draftExtras) draftExtras.volume = v;
  $('#clip-volume-val').textContent = `${Math.round(v * 100)}%`;
};

// Render edits to a standalone WAV for compatibility with existing backups and accounts.
const variationEdits=new WeakMap();
async function adjustVariation(clip,host) {
  const session=editorSession;
  if (host.children.length) { host.hidden=!host.hidden; return; }
  const edit=variationEdits.get(clip) || {original:clip.audio,trimStart:0,trimEnd:1,volume:1};
  variationEdits.set(clip,edit);
  try {
    edit.buffer ||= await decodeBlob(edit.original);
    if (session!==editorSession || !host.isConnected) return;
  } catch { if (session===editorSession) editorError('Could not open this variation.'); return; }
  const fields={};
  function display() {
    for (const [key,{input,label,title}] of Object.entries(fields)) {
      input.value=edit[key];
      label.textContent=title+' '+(key==='volume' ? Math.round(edit.volume*100)+'%' : (edit[key]*edit.buffer.duration).toFixed(1)+'s');
    }
  }
  function apply() {
    stopSound();
    clip.audio=edit.trimStart===0 && edit.trimEnd===1 && edit.volume===1 ? edit.original : ClipTools.variation(edit.buffer,edit);
    display();
  }
  for (const [key,title,min,max,step] of [['trimStart','Trim start',0,.9,.01],['trimEnd','Trim end',.1,1,.01],['volume','Volume',.2,1.5,.05]]) {
    const row=document.createElement('label'),label=document.createElement('span'),input=document.createElement('input');
    Object.assign(input,{type:'range',min,max,step});
    fields[key]={input,label,title};
    input.oninput=()=>{
      const v=Number(input.value);
      edit[key]=key==='trimStart' ? Math.min(v,edit.trimEnd-.08) : key==='trimEnd' ? Math.max(v,edit.trimStart+.08) : v;
      display();
    };
    input.onchange=apply;
    row.append(label,input);host.append(row);
  }
  const auto=iconButton('Trim silence & balance','Trim silence and balance variation');
  const reset=iconButton('Reset','Reset variation');
  auto.className=reset.className='text-button';
  auto.onclick=()=>{ Object.assign(edit,ClipTools.analyze(edit.buffer));apply(); };
  reset.onclick=()=>{ Object.assign(edit,{trimStart:0,trimEnd:1,volume:1});apply(); };
  host.append(auto,reset); display(); host.hidden=false;
}
function renderExtraClipsUI() {
  $('#extra-clips-section').hidden = !draft?.audio;
  const list = $('#extra-clips-list'); list.replaceChildren();
  const clips = draftExtras?.extraClips || [];
  clips.forEach((clip, idx) => {
    const row = document.createElement('div'); row.className = 'extra-clip-row';
    const label = document.createElement('span'); label.textContent = `Variation ${idx + 1}`;
    const acts = document.createElement('div'); acts.className = 'photo-btn-row';
    const pbtn = document.createElement('button'); pbtn.type = 'button'; pbtn.className = 'text-button'; pbtn.textContent = '▷ Play';
    pbtn.onclick = () => previewTake(pbtn,clip.audio);
    const rbtn = document.createElement('button'); rbtn.type = 'button'; rbtn.className = 'text-button'; rbtn.textContent = 'Remove';
    rbtn.onclick = () => { draftExtras.extraClips = draftExtras.extraClips.filter(c => c.id !== clip.id); renderExtraClipsUI(); };
    const adjust=iconButton('Adjust','Adjust variation '+(idx+1)),host=document.createElement('div');
    host.hidden=true; host.className='variation-tools'; adjust.className='text-button';
    adjust.onclick=async()=>{ adjust.disabled=true; await adjustVariation(clip,host); adjust.disabled=false; adjust.textContent=host.hidden?'Adjust':'Done'; };
    acts.append(pbtn,adjust,rbtn); row.append(label,acts);list.append(row,host);
  });
  $('#record-extra').disabled = clips.length >= MAX_EXTRA_CLIPS;
  $('#record-extra').textContent = clips.length >= MAX_EXTRA_CLIPS ? 'Max 2 added' : 'Record variation';
}
function renderLabelClipUI() {
  const has = Boolean(draftExtras?.spokenLabel);
  $('#preview-label-clip').hidden = !has;
  $('#clear-label-clip').hidden = !has;
  $('#record-label-clip').textContent = has ? 'Re-record' : 'Record name';
  $('#label-clip-status').textContent = has ? (prefs.spokenLabels==='off' ? 'Name recorded. Choose before or after in Modes → Spoken labels to hear it on Play.' : 'This name will play '+prefs.spokenLabels+' the sound.') : 'Record yourself saying the name (e.g., “Cow” or “Grandma”).';
}
async function previewTake(button,audio,main=false) {
  if (!audio || recordingPending) return;
  if (button.dataset.playing) { stopSound(); return; }
  const original=button.textContent;
  button.dataset.playing='yes'; button.textContent='Stop preview';
  stopSound();
  try {
    await playSound({id:'preview',audio},{forceMain:true,skipLabels:true,noIndicator:true,waitForEnd:true,
      previewExtras:main ? draftExtras : {},overrideBuffer:main ? currentWaveformBuffer : null});
  } finally { delete button.dataset.playing; button.textContent=original; }
}
$('#preview-label-clip').onclick = e => previewTake(e.currentTarget,draftExtras?.spokenLabel);
$('#clear-label-clip').onclick = () => { if (draftExtras) { draftExtras.spokenLabel = null; renderLabelClipUI(); } };

function openEditor(item) {
  editorSession++;
  draft = item ? { ...item } : { id: crypto.randomUUID(), name: '', emoji: '☺', color: COLORS[board.length % COLORS.length], photo: null, audio: null, demo: false, kind: 'custom', catalogKey: null, active: activeItems().length < playLimit() };
  draftExtras = cloneExtras(item ? itemExtras[item.id] : {});
  $('#save').textContent = item ? 'Save changes' : 'Save sound';
  $('#editor-title').textContent = item ? 'Edit sound' : 'Add a sound'; $('#name').value = draft.name;
  $('#photo-file').value = ''; $('#camera-file').value = ''; $('#record-label').textContent = 'Record sound'; $('#record-time').textContent = 'Up to 15 seconds';
  $('#record').classList.remove('recording'); $('#record').disabled = false; $('#preview').hidden = !draft.audio;
  $('#record-help').textContent = 'Record here or import a file below.'; $('#save').disabled = false;
  $('#editor-active').checked = draft.active !== false;
  const replace = $('#editor-replace');
  replace.replaceChildren(new Option('Choose a tile…',''));
  for (const tile of activeItems()) replace.add(new Option(tile.name,tile.id));
  $('#editor-active').onchange = () => {
    const full = draft.active === false && activeItems().length >= playLimit();
    replace.required = full && $('#editor-active').checked;
    $('#swap-choice').hidden = !replace.required;
    $('#editor-play-help').textContent = full
      ? 'Play is full. Choose which tile to replace if you want this one on Play. Both stay in Sounds.'
      : TinyLibrary.isLibrary(draft) ? 'Changing the name, photo or main sound creates a copy. If this tile is on Play, the copy takes its place when checked.'
      : 'Unchecked sounds stay in Sounds for later.';
  };
  $('#editor-active').onchange();
  $('#draw-icon').open=false;
  clearSketch();
  editorError(); updatePhotoPreview(); renderPickers(); renderExtraClipsUI(); renderLabelClipUI();
  takes=[]; takeIndex=-1; takeNumber=0; currentWaveformBuffer=null;
  $('#import-options').open=false;
  $('#import-status').textContent='Choose a file under 25 MB.';
  $('#voice-focus').checked=false;
  $('#import-start').value=0; $('#take-picker').hidden=true; $('#audio-tools').hidden=true;
  if (draft.audio) {
    takes.push({name:'Original',original:true,audio:draft.audio,demo:draft.demo,settings:takeSettings()});
    selectTake(0);
  }
  $('#editor').showModal();
  $('#editor').scrollTop=0;
  $('#emoji-picker').scrollTop=0;
}
function closeEditor() {
  if (saving) return;
  editorSession++; cleanupRecording(); takes=[]; draft = null; draftExtras = null; currentWaveformBuffer = null; buffers.delete('preview'); if (photoURL) URL.revokeObjectURL(photoURL); photoURL = null;
  photoPending = false; $('#editor').close(); stopSound();
}
document.querySelectorAll('.close-editor').forEach(el => el.onclick = closeEditor);
$('#editor').addEventListener('cancel', e => {
  // A file input's cancel event bubbles when a native picker is dismissed.
  if (e.target !== e.currentTarget) return;
  e.preventDefault();
  closeEditor();
});
$('#pick-photo').onclick = () => $('#photo-file').click(); $('#take-photo').onclick = () => $('#camera-file').click();
async function choosePhoto(event) {
  const file = event.target.files[0]; if (!file) return;
  const session = editorSession; photoPending = true; $('#save').disabled = true; editorError();
  let imageURL;
  try {
    if (file.size > 20 * 1024 * 1024) throw new Error('Choose a photo smaller than 20 MB.');
    imageURL = URL.createObjectURL(file); const image = new Image(); image.src = imageURL; await image.decode();
    const scale = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas'); canvas.width = Math.max(1, Math.round(image.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const ctx = canvas.getContext('2d'); ctx.fillStyle = '#f6f2e9'; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', .9)); if (!blob) throw new Error('This photo could not be processed. Try another photo.');
    if (session !== editorSession) return;
    let frame = {zoom:1,x:0,y:0};
    if (window.FaceDetector) {
      try {
        const faces = await new FaceDetector({fastMode:true}).detect(canvas);
        if (faces.length === 1) {
          const box=faces[0].boundingBox;
          const zoom=Math.min(2,Math.max(1,canvas.height/(box.height*2.5)));
          const center=(v,size)=>Math.max(-1,Math.min(1,(.5-v/size)*zoom/.35));
          frame={zoom,x:center(box.x+box.width/2,canvas.width),y:center(box.y+box.height/2,canvas.height)};
        }
      } catch { /* Manual framing remains available. */ }
    }
    if (session !== editorSession) return;
    if ((draftExtras.emojiOverride || draft.emoji)==='✎') draft.emoji=draftExtras.emojiOverride='☺';
    draft.photo = blob; draftExtras.photoFrame = frame; updatePhotoPreview();
  } catch (error) { if (session === editorSession) editorError(error.message === 'The source image cannot be decoded.' ? 'Could not open this photo. Try a JPEG or PNG.' : error.message); }
  finally { if (imageURL) URL.revokeObjectURL(imageURL); if (session === editorSession) { photoPending = false; $('#save').disabled = false; } }
}
$('#photo-file').onchange = choosePhoto; $('#camera-file').onchange = choosePhoto;

// Keep decoding, take selection and storage identical across both capture paths.
function nativeRecorder(plugin, seconds) {
  const id = crypto.randomUUID();
  return {
    state:'inactive', mimeType:'audio/wav',
    async start() {
      await plugin.start({id, seconds});
      this.state='recording';
    },
    cancel() { plugin.cancel({id}).catch(()=>{}); },
    async stop() {
      this.state='inactive';
      try {
        const {audio} = await plugin.stop({id});
        const bytes = Uint8Array.from(atob(audio), ch=>ch.charCodeAt(0));
        this.ondataavailable?.({data:new Blob([bytes], {type:this.mimeType})});
        this.onstop?.();
      } catch { this.onerror?.(); }
    }
  };
}
let micSource;
function releaseMicrophone() {
  micSource?.disconnect(); micSource=null;
  if (stream) stream.getTracks().forEach(track => track.stop()); stream = null; }
// Wrap the current recording control without moving any of its hit area.
function voiceRing(button){
  const ns='http://www.w3.org/2000/svg';
  const svg=document.createElementNS(ns,'svg');
  svg.classList.add('voice-ring');
  svg.setAttribute('aria-hidden','true');
  const lines=Array.from({length:3},()=>svg.appendChild(document.createElementNS(ns,'path')));
  button.append(svg);
  let level=0;
  function draw(strength){
    if(!svg.isConnected || quietFeedback())return;
    level=Math.max(strength,level*.76);
    const w=button.clientWidth,h=button.clientHeight,mid=w/2,r=h/2,span=Math.max(0,mid-r);
    const phase=performance.now()*.004;
    // Sample the two semicircles and the long sides of the pill at even intervals.
    const length=2*Math.PI*r+4*span;
    lines.forEach((path,i)=>{
      let d='';
      for(let k=0;k<96;k++){
        const a=k*Math.PI/48, s=k*length/96;
        const pad=1.5+i*1.7+level*(3+1.6*Math.sin(3*a+phase+i)+1.4*Math.cos(5*a-phase-i));
        let x,y;
        if(s<2*span){x=r+s;y=-pad;}
        else if(s<2*span+Math.PI*r){
          const angle=(s-2*span)/r;
          x=w-r+(r+pad)*Math.sin(angle);y=r-(r+pad)*Math.cos(angle);
        }else if(s<4*span+Math.PI*r){x=w-r-(s-2*span-Math.PI*r);y=h+pad;}
        else{
          const angle=(s-4*span-Math.PI*r)/r;
          x=r-(r+pad)*Math.sin(angle);y=r+(r+pad)*Math.cos(angle);
        }
        d+=(k?'L':'M')+x.toFixed(1)+' '+y.toFixed(1);
      }
      path.setAttribute('d',d+'Z');
    });
  }
  draw(0);
  return draw;
}
function resetRecordButtons() {
  $('#editor .voice-ring')?.remove();
  $('#voice-focus').disabled=false;
  $('#record-meter').hidden=true;
  $('#record-time').textContent='Up to 15 seconds';
  for (const control of document.querySelectorAll('#preview,#preview-label-clip,#extra-clips-list button')) control.disabled=false;
  $('#import-clip').disabled=$('#takes').disabled=false;
  $('#import-clip').textContent='Choose file';
  $('#preview').hidden = !draft?.audio;
  $('#record').disabled = false; $('#record').classList.remove('recording'); $('#record-label').textContent = 'Record sound';
  if ($('#record-help').textContent.startsWith('Listening')) $('#record-help').textContent='Record here or import a file below.';
  $('#record-extra').disabled = (draftExtras?.extraClips || []).length >= MAX_EXTRA_CLIPS;
  $('#record-extra').classList.remove('recording-active');
  if ((draftExtras?.extraClips || []).length < MAX_EXTRA_CLIPS) $('#record-extra').textContent = 'Record variation';
  $('#record-label-clip').disabled = false; $('#record-label-clip').classList.remove('recording-active');
  renderLabelClipUI();
}
function cleanupRecording() {
  clearInterval(recordTimer); recordingPending = false; recorderTarget = null;
  if (recorder) {
    recorder.ondataavailable = recorder.onstop = recorder.onerror = null;
    if (recorder.cancel) recorder.cancel();
    else if (recorder.state !== 'inactive') recorder.stop();
    recorder = null;
  }
  releaseMicrophone();
  resetRecordButtons();
}
function stopRecording() { if (recorder?.state === 'recording') { recorder.stop(); clearInterval(recordTimer); } }
async function beginRecording(target) {
  if (recorder?.state === 'recording') { stopRecording(); return; }
  if (recordingPending || photoPending) return;
  const native = window.localEdition && window.Capacitor?.Plugins?.SoundRecorder;
  if (!native && (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder)) { editorError('Recording needs a supported browser on HTTPS or localhost. Try current Safari or Chrome.'); return; }
  const session = editorSession; recordingPending = true; recorderTarget = target; $('#save').disabled = true; editorError(); stopSound();
  const maxSecs = target === 'label' ? 5 : 15;
  const focus=$('#voice-focus').checked;
  $('#voice-focus').disabled=true;
  const activeBtn = target === 'main' ? $('#record') : target === 'extra' ? $('#record-extra') : $('#record-label-clip');
  for (const button of [$('#record'),$('#record-extra'),$('#record-label-clip'),$('#takes'),$('#import-clip')]) button.disabled=true;
  (target==='main' ? $('#record-label') : activeBtn).textContent = 'Opening mic…';
  try {
    let active;
    if (native) {
      active = nativeRecorder(native,maxSecs);
    } else {
      const captured = await navigator.mediaDevices.getUserMedia({audio:{noiseSuppression:focus,echoCancellation:focus,autoGainControl:focus}});
      if (session !== editorSession || document.hidden) {
        captured.getTracks().forEach(t=>t.stop());
        if (session===editorSession) { cleanupRecording(); $('#save').disabled=false; }
        return;
      }
      stream = captured;
      const type = ['audio/mp4','audio/webm;codecs=opus','audio/ogg;codecs=opus'].find(t=>MediaRecorder.isTypeSupported(t));
      active = new MediaRecorder(stream,type ? {mimeType:type} : undefined);
    }
    recorder = active;
    const chunks = []; active.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    active.onerror = () => { if (session === editorSession) { cleanupRecording(); $('#save').disabled = false; editorError('Recording failed. Please try again.'); } };
    active.onstop = async () => {
      clearInterval(recordTimer); releaseMicrophone(); recorder = null;
      const doneTarget = recorderTarget; recorderTarget = null;
      if (session !== editorSession) return;
      try {
        let blob = new Blob(chunks, { type: active.mimeType || chunks[0]?.type });
        if (!blob.size) throw new Error('No sound was captured. Please record again.');
        const buf = await decodeBlob(blob);
        if (!buf.getChannelData(0).some(v=>Math.abs(v)>.0001)) throw new Error('silent');
        if (session !== editorSession) return;
        if (focus) blob=ClipTools.wav(ClipTools.softenPauses(buf));
        if (doneTarget === 'main') {
          addTake(blob,buf);
        } else if (doneTarget === 'extra') {
          draftExtras.extraClips.push({ id: crypto.randomUUID(), audio: blob });
          renderExtraClipsUI();
        } else if (doneTarget === 'label') {
          draftExtras.spokenLabel = blob;
          renderLabelClipUI();
        }
      } catch (error) {
        if (session===editorSession) editorError(error.message==='silent'
          ? 'No sound detected. Speak closer to the microphone and try again.'
          : 'Could not read this recording. Please record again.');
      }
      finally { if (session === editorSession) { recordingPending = false; $('#save').disabled = false; resetRecordButtons(); } }
    };
    await active.start();
    if (session !== editorSession) return;
    if (document.hidden) { cleanupRecording(); $('#save').disabled=false; return; }
    recordStarted = performance.now(); activeBtn.disabled = false;
    if (target === 'main') { activeBtn.classList.add('recording'); $('#record-label').textContent = 'Stop recording'; $('#preview').hidden = true; $('#record-help').textContent = 'Listening… tap stop when you’re done.'; }
    else { activeBtn.classList.add('recording-active'); activeBtn.textContent = 'Stop'; }
    const meter=$('#record-meter'), wave=$('#mic-wave');
    const bars=Array.from({length:30},()=>document.createElement('i'));
    wave.replaceChildren(...bars);
    let analyser,samples,reading=false;
    if (stream) {
      const ctx=audioEngine();
      ctx.resume().catch(()=>{});
      analyser=ctx.createAnalyser();
      analyser.fftSize=1024;
      micSource=ctx.createMediaStreamSource(stream);
      micSource.connect(analyser);
      samples=new Float32Array(analyser.fftSize);
    }
    const drawRing=voiceRing(activeBtn);
    function pushLevel(db) {
      if (recorder!==active || quietFeedback()) return;
      const strength=Math.min(1,Math.max(0,(db+65)/55));
      drawRing(strength);
      const bar=bars.shift();bars.push(bar);
      bar.style.height=(4+Math.round(strength*32))+'px';
      wave.append(bar);
    }
    for (const control of document.querySelectorAll('#preview,#preview-label-clip,#extra-clips-list button')) control.disabled=true;
    activeBtn.after(meter);
    meter.hidden=false;
    wave.hidden=!native?.level && !analyser;
    $('#meter-message').textContent=target==='label' ? 'Recording name' : target==='extra' ? 'Recording variation' : 'Recording sound';
    $('#record-time').textContent='';
    const tick = () => {
      const elapsed = (performance.now() - recordStarted) / 1000;
      if (elapsed >= maxSecs) { stopRecording(); return; }
      if (quietFeedback()) return;
      if (native?.level && !reading) {
        reading=true;
        native.level().then(({db})=>pushLevel(db)).catch(()=>{wave.hidden=true;}).finally(()=>{reading=false;});
      } else if (analyser) {
        analyser.getFloatTimeDomainData(samples);
        pushLevel(10*Math.log10(samples.reduce((sum,v)=>sum+v*v,0)/samples.length || 1e-10));
      }
    };
    tick(); recordTimer = setInterval(tick, 65);
  } catch (error) {
    if (session !== editorSession) return;
    cleanupRecording(); $('#save').disabled = false;
    if (native && error.message==='Microphone denied') editorError('Allow Tiny Sounds in Settings → Privacy & Security → Microphone, then try again.');
    else if (error.name==='NotAllowedError') editorError('Allow microphone access in your browser’s site settings, then try again.');
    else if (error.name==='NotFoundError') editorError('No microphone found. Connect one and try again.');
    else editorError('Could not start recording. Check your microphone and try again.');
  }
}
$('#record').onclick = () => beginRecording('main');
$('#record-extra').onclick = () => beginRecording('extra');
$('#record-label-clip').onclick = () => beginRecording('label');
$('#preview').onclick = e => previewTake(e.currentTarget,draft?.audio,true);

$('#editor-form').onsubmit = async event => {
  event.preventDefault(); if (saving || photoPending || recordingPending || busyBoard) { editorError('Finish recording or wait for the current change to save.'); return; }
  editorError();
  const typed=$('#name').value.trim();
  const name = typed===draft.name ? typed : capitalizeName(typed); if (!name) { editorError('Give this button a name.'); $('#name').focus(); return; }
  if (!draft.audio) { editorError('Record or import a sound first.'); return; }
  const original = board.find(item => item.id === draft.id), library = original && TinyLibrary.isLibrary(original);
  const personalized = library && (name !== original.name || draft.photo !== original.photo || draft.audio !== original.audio);
  const customNew = !original || personalized;
  if (customNew && customItems().length >= MAX_CUSTOM) { editorError('Your 25 custom sound spaces are full. Delete a saved recording before adding another.'); return; }
  const active = $('#editor-active').checked;
  const item = { ...draft, name, active, ...(personalized ? { id: crypto.randomUUID(), kind: 'custom', catalogKey: null, demo: false } : {}) };
  if (!library || personalized) {
    item.color = draftExtras.colorOverride || item.color;
    item.emoji = draftExtras.emojiOverride || item.emoji || '☺';
  } else {
    item.color = original.color;
    item.emoji = original.emoji;
  }
  const next = personalized ? board.flatMap(old => old.id === original.id ? [{ ...old, active: false }, item] : [old]) : original ? board.map(old => old.id === item.id ? item : old) : [...board, item];
  if (active && $('#editor-replace').required) {
    const index = next.findIndex(i=>i.id===$('#editor-replace').value && i.active!==false);
    if (index<0) { editorError('Choose a tile to move back to Sounds.'); return; }
    const old = next[index];
    next[next.indexOf(item)] = {...old,active:false};
    next[index] = item;
  }
  if (next.filter(i => i.active !== false).length > playLimit()) { editorError('The play screen is full. Save this one with Show on the play screen unchecked, then swap it in.'); return; }
  saving = true; $('#save').disabled = true;
  try {
    const extra = cloneExtras(draftExtras);
    if (!library || personalized) { extra.colorOverride = null; extra.emojiOverride = null; }
    const data = { ...profile(), itemExtras: { ...itemExtras, [item.id]: extra } };
    await writeBoard(next, { profile: data, backup: Boolean(original && !personalized) });
    board = next; itemExtras = data.itemExtras; unreadableAudio.delete(item.id);
    for (const key of [...buffers.keys()]) if (key.startsWith(item.id)) buffers.delete(key);
    if (!boardMedia()) await decodeSound(item).catch(() => {});
    render();
    saving = false; closeEditor(); notify(name+' saved to Sounds.'); navigator.storage?.persist?.().catch(() => {});
  } catch (error) { editorError(storageMessage(error)); } finally { saving = false; $('#save').disabled = false; }
};
$('#keep').onclick = () => $('#delete-dialog').close();
$('#confirm-delete').onclick = async () => {
  if (busyBoard) return; busyBoard = true; $('#confirm-delete').disabled = true; $('#keep').disabled = true;
  try {
    const next = board.filter(item => item.id !== deleteId);
    const data = { ...profile(), itemExtras: { ...itemExtras },
      prefs: {...prefs, favorites: prefs.favorites.filter(id=>id!==deleteId)} };
    delete data.itemExtras[deleteId];
    await writeBoard(next, { profile:data, backup:true });
    applyProfile(data);
    for (const key of [...buffers.keys()]) if (key.startsWith(deleteId)) buffers.delete(key);
    stopSound(); board = next; render(); $('#delete-dialog').close();
    notify('Sound deleted.');
  } catch (error) { $('#delete-error').textContent = storageMessage(error); $('#delete-error').hidden = false; }
  finally { busyBoard = false; $('#confirm-delete').disabled = false; $('#keep').disabled = false; }
};
$('#delete-dialog').addEventListener('cancel', e => { if (busyBoard) e.preventDefault(); });
// Do not rebuild all cards and photo URLs when iOS moves the keyboard or toolbar.
window.addEventListener('resize', () => {
  if (!initialized) return;
  const tiles = document.querySelectorAll('#grid .sound-tile');
  const span = layoutGrid($('#grid'), tiles.length);
  tiles.forEach((tile,i)=>tile.style.gridColumn='span '+span(i));
});
document.addEventListener('visibilitychange', () => { if (document.hidden) { cancelHold(); stopSound(); releaseAudioSession(); if (recorder?.state === 'recording') stopRecording(); } });
window.addEventListener('pagehide', () => {
  cancelHold(); stopSound(); releaseAudioSession(); editorSession++; cleanupRecording(); photoPending = false;
  if (draft) {
    $('#record').disabled = saving; $('#save').disabled = saving; $('#record').classList.remove('recording');
    $('#record-label').textContent = 'Record sound'; $('#record-time').textContent = 'Up to 15 seconds'; $('#preview').hidden = !draft.audio;
    $('#record-help').textContent = 'Ready when you are. Record again if your last take was interrupted.';
  }
});
window.addEventListener('blur', cancelHold);
document.addEventListener('contextmenu', e => { if ($('#parents').hidden && !$('#gate').open) e.preventDefault(); });
// Keep real scrolling and horizontal gestures, block rubber-banding at dialog edges.
let touchY=0;
document.addEventListener('touchstart',e=>{touchY=e.touches[0].clientY;},{passive:true});
document.addEventListener('touchmove',e=>{
  const panel=e.target.closest('dialog[open]');
  if (!panel || e.touches.length!==1 || e.target.closest('input[type=range],canvas,#photo-preview')) return;
  const y=e.touches[0].clientY,dy=y-touchY; touchY=y;
  for (let node=e.target;node && panel.contains(node);node=node.parentElement) {
    if (node!==panel && !/auto|scroll/.test(getComputedStyle(node).overflowY)) continue;
    if ((dy>0 && node.scrollTop>0) || (dy<0 && node.scrollTop+node.clientHeight<node.scrollHeight-1)) return;
  }
  if (dy && e.cancelable) e.preventDefault();
},{passive:false});
document.addEventListener('touchmove', e => { if ($('#parents').hidden && !$('#gate').open && !e.target.closest('#story-queue')) e.preventDefault(); }, { passive: false });

// Read user media without decoding every sound into memory. Never discard a damaged recording.
const unreadableAudio = new Set();
async function checkMedia(items) {
  unreadableAudio.clear();
  const damaged = new Set();
  let repaired = false;
  const checked = [];
  for (let item of items) {
    const ex = extrasFor(item);
    if (TinyLibrary.isLibrary(item)) {
      const audio = TinyLibrary.audio(item.catalogKey);
      // Always use the installed bundle, even if an old IndexedDB reference went stale.
      item = {...item,audio};
    }
    const files = [TinyLibrary.isLibrary(item) ? null : item.audio, item.photo, ex.spokenLabel,
      ...(ex.extraClips || []).map(c=>c.audio)];
    for (const [index,file] of files.entries()) {
      if (!file && (index || TinyLibrary.isLibrary(item))) continue;
      try {
        if (!file?.size || !(await file.arrayBuffer()).byteLength) throw new Error('Empty file');
      } catch {
        const audio = index === 0 && syncAdapter.recoverAudio(item);
        if (audio) { item = {...item,audio}; repaired = true; }
        else {
          damaged.add(item.name);
          if (index===0) unreadableAudio.add(item.id);
        }
      }
    }
    checked.push(item);
  }
  const warning = $('#media-warning');
  warning.hidden = !damaged.size;
  warning.textContent = damaged.size ? 'Some files could not be read. Check these sounds or restore a backup — ' + [...damaged].join(', ') : '';
  return {checked,repaired};
}
(async () => {
  try {
    db = await openDatabase(); storageOK = true; const saved = await readBoard();
    const [keepAwake, vibrate] = await Promise.all([awake.id,haptic.id].map(key=>storedValue(key)));
    await loadInsights();
    gateSetting.checked=(await storedValue('gate')) ?? Boolean(window.localEdition);
    awake.checked = Boolean(keepAwake); haptic.checked = Boolean(vibrate);
    if (saved === undefined) { board = defaultBoard(); await writeBoard(board, { system: true }); } else {
      board = upgradeDemoSounds(saved);
      const upgraded = board.some((item,index)=>item!==saved[index]);
      const {checked,repaired} = await checkMedia(board);
      board = checked;
      if (upgraded || repaired) await writeBoard(board, { system: true });
    }
  } catch (error) { storageOK = false; if (!board.length) board = defaultBoard(); notify('Device storage is unavailable. Demo play works, but changes cannot be saved.'); }
  applyThemePrefs();
  // Warm the play board without blocking the first paint.
  initialized = true; render(); setupOffline();
  if (!boardMedia()) Promise.allSettled(activeItems().map(item => decodeSound(item)));
  if (storageOK) window.TinySoundsSync?.start(syncAdapter).catch(() => { $('#sync-status').textContent = 'Sync could not start. Your saved board still plays on this device.'; });
  else {
    $('#open-account').onclick = () => $('#account').showModal();
    $('#close-account').onclick = () => $('#account').close();
    $('#sync-status').textContent = 'Enable device storage to use private sync.'; $('#sync-login').inert = true; }
})();
