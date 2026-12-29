const test=require('node:test');
const assert=require('node:assert/strict');
const Players=require('../profiles');
const board=Array.from({length:10},(_,id)=>({id:String(id),active:true}));
const prefs={playerId:'home',playerName:'Home',favorites:['1'],maxVolume:.5,players:[]};
test('switch keeps independent settings and order without nesting player histories',()=>{
  const child={settings:{...prefs,players:undefined,playerId:'child',playerName:'A',toddler:true,maxVolume:.4},ids:['9','7','6','5','4','3','2']};
  const next=Players.switchTo(board,prefs,child);
  assert.deepEqual(next.board.filter(i=>i.active).map(i=>i.id),child.ids.slice(0,6));
  const home=Players.switchTo(next.board,next.prefs,next.prefs.players[0]);
  assert.deepEqual(home.board,board);
  assert.equal(home.prefs.maxVolume,.5);
  assert.equal(Players.valid(home.prefs),true);
  assert.equal(home.prefs.players[0].settings.players,undefined);
});
test('profiles never duplicate or resurrect missing sounds',()=>{
  const result=Players.select(board,['3','3','gone','6'],6);
  assert.equal(result.length,board.length);
  assert.deepEqual(result.filter(i=>i.active).map(i=>i.id),['3','6']);
  assert.equal(Players.valid({...prefs,players:[Players.snapshot(board,prefs)]}),false);
});
