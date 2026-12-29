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
async function conflict(item, recovered) {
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
      maybeSingle: async () => ({ data: { items: [], revision: 1 } })
    }),
    storage: { from: () => bucket },
    rpc: async (_, args) => { result.saved = args.p_items; return { data: { revision: 2 } }; }
  };
  const context = {
    Blob, crypto: webcrypto, navigator: { onLine: true },
    document: { getElementById: element, addEventListener() {} },
    MutationObserver: class { observe() {} }, addEventListener() {},
    setTimeout() {}, clearTimeout() {}, TINY_SOUNDS_CLOUD: {},
    supabase: { createClient: () => api },
    TinyLibrary: { isLibrary: () => false, assertLimits() {}, normalize: items => items }
  };
  context.window = context;
  vm.runInNewContext(readFileSync(require.resolve('../sync.js'), 'utf8'), context);
  await context.TinySoundsSync.start({
    snapshot: () => ({ items: [item], revision: 1, meta: { dirty: true } }),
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
