const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const vm = require('node:vm');

const context = vm.createContext({window:{}, Blob, atob, crypto});
for (const file of ['demo-sounds.js','bonus-sounds.js','catalog.js']) {
  vm.runInContext(readFileSync(require.resolve('../'+file),'utf8'), context);
}
const library = context.window.TinyLibrary;

test('saved bonus tiles recover from exact bundled swaps with and without local extras', async () => {
  const swaps = {boat:'pig', xylophone:'car', sparkle:'rooster', lullaby:'water', airplane:'bird'};
  for (const [key,wrong] of Object.entries(swaps)) {
    const tile = library.createBonus(key,true);
    const swapped = {...tile,audio:structuredClone(library.audio(wrong))};
    for (const hint of [key,undefined]) {
      let repairs = 0;
      const fixed = await library.restoreBonus(swapped,hint,()=>repairs++);
      assert.equal(fixed.audio,tile.audio);
      assert.deepEqual(fixed,tile);
      const reloaded = await library.restoreBonus(structuredClone(fixed),hint,()=>repairs++);
      assert.equal(reloaded.audio,tile.audio);
      assert.equal(repairs,1);
    }
  }
});

test('all 35 clips are distinct and bonus-to-bonus swaps of equal length are recovered', async () => {
  const files = [...library.definitions.map(d=>library.audio(d.key)),
                 ...library.bonusDefinitions.map(d=>library.bonusAudio(d.key))];
  const contents = await Promise.all(files.map(async f=>Buffer.from(await f.arrayBuffer()).toString('base64')));
  assert.equal(new Set(contents).size,35);
  const tile = library.createBonus('airplane');
  const wrong = library.bonusAudio('lullaby');
  assert.equal(tile.audio.size,wrong.size);
  assert.equal((await library.restoreBonus({...tile,audio:wrong})).audio,tile.audio);
});

test('same-length personal clips, changed labels and unreadable files stay intact', async () => {
  const tile = library.createBonus('airplane');
  const bytes = new Uint8Array(await tile.audio.arrayBuffer());
  bytes[bytes.length-1] ^= 1;
  const wrong = library.audio('bird');
  for (const item of [
    {...tile,audio:new Blob([bytes],{type:'audio/mpeg'})},
    {...tile,audio:wrong,name:'Family'},
    {...tile,audio:wrong,emoji:'X'},
    {...tile,audio:Object.assign(new Blob(['x'],{type:'audio/mpeg'}),{arrayBuffer:async()=>{throw Error()}})}
  ]) assert.equal(await library.restoreBonus(item,'airplane',()=>assert.fail()),item);
});
