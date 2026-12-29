const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { readFileSync } = require('node:fs');
const { webcrypto } = require('node:crypto');

function missingFile() {
  const file = new Blob(['lost']);
  file.arrayBuffer = async () => { throw new DOMException('The object can not be found here.', 'NotFoundError'); };
  return file;
}

// Drive the public sync controls without contacting a real account.
async function conflict(item, recovered, profile = {}, remote = { items: [], revision: 1 }) {
  const elements = {}, result = { uploads: [] };
  const element = id => elements[id] ??= {};
  const bucket = {
    list: async () => ({ data: [] }),
    upload: async (_, file) => { result.uploads.push(file); return {}; },
    remove: async () => ({})
  };
  const api = {
    auth: {
      onAuthStateChange() {},
      getSession: async () => ({ data: { session: { user: { id: 'user' } } } })
    },
    from: () => ({
      select() { return this; }, eq() { return this; },
      maybeSingle: async () => ({ data: { ...remote } })
    }),
    storage: { from: () => bucket },
    rpc: async (_, args) => { result.saved = args.p_items; return { data: { revision: 2 } }; }
  };
  const context = {
    BoardSync: require('../board-sync.js'), Blob, crypto: webcrypto, navigator: { onLine: true },
    document: { getElementById: element, addEventListener() {} },
    MutationObserver: class { observe() {} }, addEventListener() {},
    setTimeout() {}, clearTimeout() {}, TINY_SOUNDS_CLOUD: {},
    supabase: { createClient: () => api },
    TinyLibrary: { isLibrary: () => false, assertLimits() {}, normalize: items => items }
  };
  context.window = context;
  vm.runInNewContext(readFileSync(require.resolve('../sync.js'), 'utf8'), context);
  await context.TinySoundsSync.start({
    snapshot: () => ({ ...profile, items: [item], revision: 1, meta: { dirty: true } }),
    hasBackup: () => false, checkCurrent() {}, busy: () => false,
    backup() {}, markUploaded() {}, recoverAudio: () => recovered,
    replace(items, meta, revision, backup) { result.backup = backup; }
  });
  await element('sync-now').onclick();
  assert.equal(element('sync-conflict').hidden, false);
  return async choice => {
    await element('sync-use-' + choice).onclick();
    result.error = element('sync-error').textContent;
    return result;
  };
}

test('account choice ignores unreadable cache entries and preserves the backup', async () => {
  const item = { audio: missingFile(), photo: missingFile() };
  const choose = await conflict(item);
  const result = await choose('cloud');
  assert.equal(result.error, '');
  assert.deepEqual(result.backup, [item]);
});

test('device choice uploads regenerated bonus audio as custom media', async () => {
  const bonus = new Blob(['bundled'], { type: 'audio/mpeg' });
  const choose = await conflict({ audio: missingFile() }, bonus);
  const result = await choose('local');
  assert.equal(result.error, '');
  assert.equal(result.uploads[0], bonus);
  assert.equal(result.saved[0].kind, 'custom');
});

for (const field of ['audio', 'photo']) {
  test('unreadable ' + field + ' names the button and prevents account overwrite', async () => {
    const choose = await conflict({ name: 'Grandma', audio: new Blob(['voice']), [field]: missingFile() });
    const result = await choose('local');
    assert.match(result.error, field === 'audio' ? /recording.*Grandma.*Re-record/ : /photo.*Grandma.*Replace/);
    assert.equal(result.saved, undefined);
  });
}

test('a changed account revision invalidates a previous board choice', async () => {
  const remote = {items:[],revision:3};
  const choose = await conflict({audio:new Blob(['audio'])}, null, {}, remote);
  remote.revision++;
  const result = await choose('local');
  assert.equal(result.saved,undefined);
  assert.equal(result.uploads.length,0);
});

test('extra clips and labels upload separately, preferences and presets stay in the manifest', async () => {
  const clip = text => new Blob([text],{type:'audio/webm'});
  const choose = await conflict({id:'dog',audio:clip('bark')},null,{
    prefs:{favorites:['dog']},customPresets:[{name:'Pet',ids:['dog']}],
    itemExtras:{dog:{extraClips:[{id:'two',audio:clip('woof')}],spokenLabel:clip('dog'),photoFrame:{zoom:2}}}
  });
  const result = await choose('local');
  assert.equal(result.uploads.length,3);
  const {settings,extras} = result.saved[0];
  assert.equal(settings.prefs.favorites[0],'dog');
  assert.equal(settings.customPresets[0].name,'Pet');
  assert.equal(extras.photoFrame.zoom,2);
  assert.match(extras.extraClips[0].audio.path,/^user\//);
  assert.match(extras.spokenLabel.path,/^user\//);
});
