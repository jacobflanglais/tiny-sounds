const test=require('node:test');
const assert=require('node:assert/strict');
const Learning=require('../learning');
test('adaptive level responds to recent first-try results',()=>{
  for(const [wins,expected] of [[0,0],[3,1],[7,2]])assert.equal(Learning.level('auto',Array(wins).fill(true)),expected);
  assert.equal(Learning.level('auto',[false,false,false,false,false,true,true,true,true,true]),0);
  assert.equal(Learning.level('easy',Array(8).fill(true)),0);
});
test('practice always includes a familiar sound without mutating the board',()=>{
  const input=Array.from({length:12},(_,id)=>({id}));
  const pool=Learning.pool(input,0,[],[9,9,4]);
  assert.equal(pool[0].id,9);assert.equal(pool.length,2);assert.equal(input[0].id,0);
});
