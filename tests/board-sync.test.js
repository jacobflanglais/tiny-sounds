const test = require('node:test');
const assert = require('node:assert/strict');
const { merge, differences, validateProfile } = require('../board-sync');

const sound = id => ({id, name:id, active:true, kind:'custom'});
const base = ['Dog','Cat','Duck'].map(sound);

test('independent changes survive reordering and JSON key reordering', () => {
  const local = [base[1],{...base[0], active:false}, base[2]];
  const remote = [base[0],base[1],{...base[2], name:'Mallard'}];
  assert.deepEqual(merge(base,local,remote),[base[1],local[1],remote[2]]);
  assert.deepEqual(differences([base[0]],[{kind:'custom',active:true,name:'Dog',id:'Dog'}]),[]);
});

test('combine additions, honor deletions and reject delete versus edit', () => {
  assert.deepEqual(merge(base,base.slice(1),[...base,sound('Cow')]),[...base.slice(1),sound('Cow')]);
  assert.equal(merge(base,base.slice(1),[{...base[0],active:false},...base.slice(1)]),null);
  assert.equal(merge(null,base,base),null);
});

test('require a choice for incompatible order, settings or capacity', () => {
  assert.equal(merge(base,[base[1],base[0],base[2]],[...base].reverse()),null);
  const edited = value => [{...base[0],settings:{value}},...base.slice(1)];
  assert.equal(merge(base,edited(1),edited(2)),null);
  const full = Array.from({length:11},(_,i)=>sound(String(i)));
  assert.equal(merge(full,[...full,sound('A')],[...full,sound('B')]),null);
});

test('bad backups cannot introduce duplicate preset tiles or empty extra clips', () => {
  const profile = {prefs:{},customPresets:[],itemExtras:{}};
  assert.throws(()=>validateProfile({...profile,customPresets:[{name:'a',ids:['a','a']}]}));
  assert.throws(()=>validateProfile({...profile,itemExtras:{a:{extraClips:[{audio:new Blob()}]}}}));
});

test('switching players on one device cannot merge another player’s tiles',()=>{
  const other = [{...base[0],settings:{prefs:{playerId:'other'}}}, ...base.slice(1)];
  assert.equal(merge(base, other, base.slice().reverse()), null);
  const toddler = [{...base[0],settings:{prefs:{toddler:true}}}, ...base.slice(1)];
  const more = (...names) => [...toddler,...names.map(sound)];
  assert.equal(merge(toddler, more('a','b'), more('c','d')), null);
});

test('reject invalid player data before importing a profile',()=>{
  const check = prefs => validateProfile({prefs,customPresets:[],itemExtras:{}});
  check({players:[],playerId:'home'});
  assert.throws(()=>check({players:[],playerName:42}),/Invalid settings/);
  assert.throws(()=>check({players:[{settings:{playerId:'home'}}]}),/Invalid settings/);
});

test('review keeps unique IDs and requires a decision for edits to the same sound',()=>{
  const {review,combine}=require('../board-sync');
  const local=[{...sound('dog'),settings:{prefs:{theme:'farm'}}},sound('a')];
  const remote=[{...sound('dog'),name:'Puppy',settings:{prefs:{theme:'ocean'}}},{...sound('b'),name:'a'}];
  assert.equal(review(local,remote).length,3);
  assert.throws(()=>combine(local,remote,'account',new Map()),/Choose/);
  const picks=new Map([['dog','device']]);
  const result=combine(local,remote,'account',picks);
  assert.deepEqual(result.map(i=>i.id),['dog','b','a']);
  assert.equal(result[0].name,'dog');
  assert.equal(result[0].settings.prefs.theme,'ocean');
  assert.equal(result[2].active,false);
  assert.equal(local[1].active,true);
  picks.set('a','omit');
  assert.equal(combine(local,remote,'account',picks).length,2);
});

test('a manual combination never silently discards excess recordings',()=>{
  const {combine}=require('../board-sync');
  const items=Array.from({length:25},(_,i)=>({...sound('ID'+i),active:false}));
  assert.throws(()=>combine(items,[sound('extra')],'device',new Map()),/Too many/);
});
