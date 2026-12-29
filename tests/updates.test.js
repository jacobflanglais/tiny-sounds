const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const vm = require('node:vm');

test('release version and precache cover every startup script',()=>{
  const html=readFileSync('index.html','utf8'), worker=readFileSync('sw.js','utf8');
  const version=html.match(/name="app-version" content="([^"]+)"/)[1];
  assert.ok(worker.includes("const VERSION = '"+version+"'"));
  for(const [,file] of html.matchAll(/<script src="([^"]+)"/g)) assert.ok(worker.includes("'"+file+"'"),file);
});

async function setup() {
  const ui={}, listeners={}, messages=[];
  const $ = key => ui[key] ??= {};
  const registration = {addEventListener(){},async update(){}};
  const sw = {controller:{},register:async()=>registration,addEventListener:(k,fn)=>listeners[k]=fn};
  let editing=false, reloads=0;
  const env = {
    $, navigator:{serviceWorker:sw,onLine:true}, storageOK:true, activeSources:new Set(),
    document:{querySelector:key=>key.startsWith('meta')?{content:'test'}:null,addEventListener:(k,fn)=>listeners[k]=fn},
    location:{reload:()=>reloads++}, notify(){}, addEventListener(){},setTimeout(){},clearTimeout(){},
    syncAdapter:{busy:()=>editing}, recordingPending:false, storyMode:false,findMode:false,bedtimeEndsAt:0
  };
  await vm.runInNewContext(readFileSync('updates.js','utf8')+'\nsetupOffline()',env);
  return {$,messages,registration,sw,listeners,reloads:()=>reloads,edit:v=>editing=v,
    offer(){registration.waiting={postMessage:msg=>messages.push(msg.type)};},
    activate(){registration.waiting=null;sw.controller={};listeners.controllerchange();}};
}

test('footer applies a waiting update and reloads only after activation',async()=>{
  const app=await setup();
  app.offer();
  await app.$('#check-update').onclick();
  assert.deepEqual(app.messages,['SKIP_WAITING']);
  assert.equal(app.reloads(),0);
  app.activate();
  assert.equal(app.reloads(),1);
});

test('an already activated update reloads without waiting for another controller change',async()=>{
  const app=await setup();
  app.activate();
  assert.equal(app.reloads(),0);
  app.$('#refresh-app').onclick();
  assert.equal(app.reloads(),1);
});

test('foreground update defers while editing, then applies on idle play',async()=>{
  const app=await setup();
  app.$('#parents').hidden=true;
  app.offer(); app.edit(true);
  app.listeners.visibilitychange();
  assert.equal(app.messages.length,0);
  app.edit(false); app.listeners.visibilitychange();
  assert.equal(app.messages.length,1);
  app.activate();
  assert.equal(app.reloads(),1);
});
