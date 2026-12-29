const test = require('node:test');
const assert = require('node:assert/strict');
const tools = require('../clip-tools');
function buffer(data) { return {sampleRate:1000,getChannelData:()=>data}; }

test('trim preserves padding and keeps gain within the editor range',()=>{
  const samples = new Float32Array(2000);
  samples.fill(.05,500,1500);
  assert.deepEqual(tools.analyze(buffer(samples)),{trimStart:.19,trimEnd:.81,volume:1.5});
  assert.deepEqual(tools.analyze(buffer(new Float32Array(500))),{trimStart:0,trimEnd:1,volume:1});
});

test('WAV contains only bounded mono PCM samples',async()=>{
  const file=tools.wav(buffer([-2,0,2]));
  const view=new DataView(await file.arrayBuffer());
  assert.equal(file.type,'audio/wav');
  assert.equal(view.getUint32(40,true),6);
  assert.equal(view.getInt16(44,true),-32767);
  assert.equal(view.getInt16(48,true),32767);
});
