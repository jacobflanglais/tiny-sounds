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

test('speech focus quiets pauses while leaving speech peaks intact',()=>{
  const samples=new Float32Array(2000).fill(.008);
  samples.fill(.4,800,1200);
  tools.softenPauses(buffer(samples));
  assert.ok(samples[700]<.003 && samples[900]>.39);
});
test('variation trim and level are baked into the exported WAV',async()=>{
  const original=new Float32Array(1000).fill(.5);
  const wav=tools.variation(buffer(original),{trimStart:.25,trimEnd:.75,volume:.5});
  assert.equal(wav.size,1044);
  assert.equal(new DataView(await wav.arrayBuffer()).getInt16(44,true),8192);
  assert.equal(original[0],.5);
});
