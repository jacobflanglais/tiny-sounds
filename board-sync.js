'use strict';
// Pure comparisons of wire manifests. Postgres jsonb can reorder object keys.
const BoardSync = (() => {
  function canonical(value) {
    if (Array.isArray(value)) return value.map(canonical);
    if (!value || typeof value !== 'object') return value;
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
  }
  const equal = (a,b) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
  const byId = items => new Map(items.map(({settings, ...item}) => [item.id, item]));
  const ids = items => items.map(i => i.id);

  function differences(local, remote) {
    const a = byId(local), b = byId(remote), lines = [];
    for (const [id, item] of a) {
      const other = b.get(id);
      if (!other) lines.push('Device only · ' + item.name);
      else if (!equal(item, other)) {
        const fields = [];
        if (item.active !== other.active) fields.push(item.active ? 'on play here' : 'on play in account');
        for (const [key,label] of Object.entries({audio:'audio',photo:'photo',extras:'customization',emoji:'icon',color:'color'}))
          if (!equal(item[key],other[key])) fields.push(label);
        const name = item.name === other.name ? item.name : item.name + ' / ' + other.name;
        lines.push(name + ' · ' + (fields.join(', ') || 'details differ'));
      }
    }
    for (const [id,item] of b) if (!a.has(id)) lines.push('Account only · ' + item.name);
    if (!equal(ids(local).filter(id=>b.has(id)),ids(remote).filter(id=>a.has(id)))) lines.push('Sound order differs');
    if (!equal(local[0]?.settings,remote[0]?.settings)) lines.push('Preferences, favorites or presets differ');
    return lines;
  }

  // Merge independent edits only when both boards descend from the same confirmed revision.
  function merge(base, local, remote) {
    if (!base?.length || !remote.length || !local.length) return null;
    // Tile order belongs to the selected player. Never mix two players' edits.
    const player = board => board[0].settings?.prefs?.playerId || 'home';
    if (player(local)!==player(remote)) return null;
    const [original, here, there] = [base,local,remote].map(byId);
    const conflict = Symbol();
    function pick(old,a,b) {
      if (equal(a,b) || equal(old,b)) return a;
      if (equal(old,a)) return b;
      return conflict;
    }
    const merged = new Map();
    for (const id of new Set([...here.keys(),...there.keys()])) {
      const value = pick(original.get(id), here.get(id), there.get(id));
      if (value === conflict) return null;
      if (value) merged.set(id,value);
    }
    const common = list => ids(list).filter(id => original.has(id) && merged.has(id));
    const order = pick(common(base),common(local),common(remote));
    if (order === conflict) return null;
    for (const list of [local,remote]) {
      for (const [i,id] of ids(list).entries()) {
        if (original.has(id) || order.includes(id)) continue;
        const next = list.slice(i+1).find(item=>order.includes(item.id));
        order.splice(next ? order.indexOf(next.id) : order.length,0,id);
      }
    }
    const settings = pick(base[0].settings,local[0].settings,remote[0].settings);
    if (settings === conflict || !order.length) return null;
    const result = order.map(id=>merged.get(id));
    if (settings) result[0].settings = settings;
    if (result.length > 50 || result.filter(i=>i.kind==='custom').length > 25 ||
        result.filter(i=>i.active!==false).length > (settings?.prefs?.toddler ? 6 : 12)) return null;
    return result;
  }
  function validateProfile({prefs,customPresets,itemExtras}) {
    const invalid = () => { throw new Error('Invalid settings or recording data. Your board is unchanged.'); };
    if (!prefs || typeof prefs !== 'object' || Array.isArray(prefs) ||
        !Array.isArray(customPresets) || customPresets.some(p=>typeof p?.name!=='string' || !Array.isArray(p.ids) ||
        new Set(p.ids).size!==p.ids.length || p.ids.some(id=>typeof id!=='string'))) invalid();
    if (prefs.players !== undefined && !(typeof Players==='undefined' ? require('./profiles.js') : Players).valid(prefs)) invalid();
    if (prefs.favorites !== undefined && (!Array.isArray(prefs.favorites) || prefs.favorites.some(key=>typeof key!=='string'))) invalid();
    if (prefs.maxVolume !== undefined && !(Number.isFinite(prefs.maxVolume) && prefs.maxVolume>=0.15 && prefs.maxVolume<=0.85)) invalid();
    for (const ex of Object.values(itemExtras)) {
      if (!Array.isArray(ex.extraClips) || ex.extraClips.length>2) invalid();
      const blobs=ex.extraClips.map(c=>c.audio);
      if (ex.spokenLabel) blobs.push(ex.spokenLabel);
      if (blobs.some(b=>!(b instanceof Blob) || !b.type.startsWith('audio/') || !b.size)) invalid();
      if (ex.volume !== undefined && !(Number.isFinite(ex.volume) && ex.volume>=0 && ex.volume<=1.5)) invalid();
    }
  }
  return { merge, differences, validateProfile };
})();
if (typeof module !== 'undefined') module.exports = BoardSync;
