'use strict';
const sounds = [...TinyLibrary.definitions, ...TinyLibrary.bonusDefinitions];
const soundMap = new Map(sounds.map((sound) => [sound.key, sound]));
const animals = sounds.filter((s) => s.category === 'Animals');
const newAnimals = ['kitty', 'rooster', 'elephant', 'frog', 'owl', 'monkey', 'bee', 'bird'];
const levels = [
  {
    name: 'Discover',
    count: 2,
    steps: 1,
    description: 'Two familiar choices stay in place. Copy one sound at a time.',
  },
  {
    name: 'Explore',
    count: 2,
    steps: 2,
    description: 'Two choices rotate through your animals. Copy up to two sounds.',
  },
  {
    name: 'Learn',
    count: 4,
    steps: 3,
    description: 'Up to four choices per round. Copy up to three sounds.',
  },
  {
    name: 'Create',
    count: 6,
    steps: 4,
    description: 'Up to six choices per round. Copy up to four sounds.',
  },
];
const level = () => levels.find((l) => l.name === child().stage) || levels[1];
const chooseConfig = {
  farm: ['Farm sounds', 6, 6],
  board: ['Free Play sounds', 1, 12],
  find: ['Matching animals', 2, animals.length],
};
let selection,
  selectionMode,
  matchList = [];
function chosen(mode) {
  const list = child()[mode];
  return Array.isArray(list) && list.length >= chooseConfig[mode][1] && list.every((k) => soundMap.has(k))
    ? list
    : friends;
}
function picture(k, asleep = false, art = true) {
  if (art && friends.includes(k)) return animal(k, asleep);
  return (
    TinyLibrary.instrumentArt(k) ||
    '<span class="emoji" aria-hidden="true">' + soundMap.get(k).emoji + '</span>'
  );
}
function chooseSounds(mode) {
  stop();
  busy = false;
  if ($('#round')) {
    sequence = [];
    render();
  }
  selectionMode = mode;
  selection = [...chosen(mode)];
  const available = mode === 'find' ? animals : sounds;
  show(
    chooseConfig[mode][0],
    '<div class="stack"><p id="rules"></p><div class="row wrap">' +
      btn('defaults', 'Reset') +
      (mode === 'find' ? btn('all', 'All animals') : btn('clear', 'Clear')) +
      '</div><div class="picker">' +
      available
        .map((s) =>
          btn(
            'pick:' + s.key,
            '<span>' + (TinyLibrary.instrumentArt(s.key) || s.emoji) + '</span>' + s.name,
          ),
        )
        .join('') +
      '</div><div class="bar apply"><strong id="amount" aria-live="polite"></strong>' +
      btn('apply', 'Save choices', 'primary') +
      '</div></div>',
  );
  dialog.scrollTop = 0;
  refreshPicker();
}
function refreshPicker() {
  const [, min, max] = chooseConfig[selectionMode];
  const full = selection.length >= max;
  for (const b of dialog.querySelectorAll('[data-do^="pick:"]')) {
    const selected = selection.includes(b.dataset.do.split(':')[1]);
    b.setAttribute('aria-pressed', selected);
    b.disabled = full && !selected;
  }
  $('#rules').textContent =
    selectionMode === 'farm'
      ? 'Choose six sounds. Deselect a tile to make room. Bedtime keeps its own animals.'
      : selectionMode === 'find'
        ? 'Choose at least two animals. Your level controls how many appear together. Animals rotate after each win.'
        : 'Pick up to twelve sounds. These choices stay with this explorer.';
  if (selectionMode === 'find' && level().name === 'Discover')
    $('#rules').textContent =
      'Discover keeps two animals in place. Pick another to change the pair. Other levels rotate through your selection. Current pair · ' +
      selection
        .slice(0, 2)
        .map((k) => soundMap.get(k).name)
        .join(' and ');
  $('#amount').textContent = selection.length + ' of ' + max + ' selected';
  $('[data-do="apply"]').disabled = selection.length < min || selection.length > max;
}
function pickerAction(a, k) {
  if (a === 'chooseSounds') return chooseSounds(k);
  if (a === 'pick') {
    if (selection.includes(k)) selection = selection.filter((s) => s !== k);
    else if (selectionMode === 'find') selection.unshift(k);
    else selection.push(k);
  } else if (a === 'all') selection = animals.map((s) => s.key);
  else if (a === 'defaults') selection = [...friends];
  else if (a === 'clear') selection = [];
  else if (a === 'apply') {
    child()[selectionMode] = selection;
    if (selectionMode === 'farm') seen.clear();
    save();
    close();
    sequence = [];
    matchList = [];
    round = 0;
    render();
    return;
  }
  refreshPicker();
}
function roundAnimals() {
  const pool = chosen('find'),
    n = Math.min(level().count, pool.length);
  const start = child().stage === 'Discover' ? 0 : round % pool.length;
  return Array.from({ length: n }, (_, i) => pool[(start + i) % pool.length]);
}
