'use strict';
const $ = (s) => document.querySelector(s),
  main = $('main'),
  dialog = $('dialog');
const nativePlay = window.tinyPlay;
const childPlay = () => nativePlay && !nativePlay.adult;
const icons = {
  words: 'M4 4h16a1 1 0 0 1 1 1v11H10l-6 5ZM8 9h9M8 12h5',
  find: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6',
  gear: 'M10 3h4l.6 2.3 2 .9 2.2-.8 2 3.4-1.8 1.6v3.2l1.8 1.6-2 3.4-2.2-.8-2 .9L14 21h-4l-.6-2.3-2-.9-2.2.8-2-3.4L5 13.6v-3.2L3.2 8.8l2-3.4 2.2.8 2-.9ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  farm: 'M3 11 12 3l9 8v10h-6v-7H9v7H3Z',
  games: 'M4 3h6v6H4ZM15 3h6v6h-6ZM4 15h6v6H4Zm14-2v8m-4-4h8',
  garden: 'M12 21V11Q2 12 3 3q9 0 9 8m0 6q-1-10 10-10 0 10-10 10M6 21h12',
  family: 'M16 21v-2a7 6 0 0 0-14 0v2M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM17 4q6 3 0 7m1 3q5 1 4 7',
  settings: 'M4 7h4m4 0h8M4 17h8m4 0h4M12 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0Zm4 10a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z',
  volume: 'M3 9v6h4l6 5V4L7 9Zm14-1q4 4 0 8m3-11q6 7 0 14',
  mute: 'M3 9v6h4l6 5V4L7 9Zm14 1 5 5m0-5-5 5',
  mic: 'M9 6a3 3 0 1 1 6 0v6a3 3 0 1 1-6 0ZM5 10v2a7 7 0 0 0 14 0v-2m-7 9v3',
  moon: 'M21 15A10 10 0 0 1 9 3 9.5 9.5 0 1 0 21 15Z',
  play: 'M6 4v16l14-8Z',
  stop: 'M6 6h12v12H6Z',
  right: 'M9 5l7 7-7 7',
  close: 'M5 5l14 14M5 19 19 5',
  repeat: 'M5 8a8 8 0 1 1-1 6M5 3v5h5',
  music: 'M8 17V6l12-3v12m-12 2a3 3 0 1 1-3-3h3m12 1a3 3 0 1 1-3-3h3',
  story: 'M12 6Q7 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14',
  listen: 'M4 12v1m4-6v10m4-14v18m4-14v10m4-5v1',
};
const icon = (k) =>
  '<svg class="ico" aria-hidden="true" viewBox="0 0 24 24"><path d="' + icons[k] + '"/></svg>';
const heading = (tag, name, info = '', extra = '') =>
  `<div class="heading bar"><div><small>${tag}</small><h1>${name}</h1>${info ? '<p>' + info + '</p>' : ''}</div>${extra}</div>`;
const btn = (action, label, c = '', attrs = '') =>
  `<button class="${c}" data-do="${action}" ${attrs}>${label}</button>`;
const circle = (action, k, label) =>
  btn(action, icon(k), 'circle', 'aria-label="' + label + '" title="' + label + '"');
const seg = (name, items, value) =>
  '<div class="seg">' +
  Object.entries(items)
    .map(([k, v]) => btn(name + ':' + k, v, '', 'aria-pressed="' + (k === value) + '"'))
    .join('') +
  '</div>';
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const escapeText = (s) => s.replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const blank = () => ({ garden: [], events: {}, stage: 'Explore' });
const defaults = {
  voice: 'willow',

  volume: 0.65,
  mute: false,
  quiet: false,
  rewards: true,
  style: 'Art',
  child: 0,
  children: [blank(), blank()],
  guide: true,
  cheer: true,
  prefer: true,
};
const activityCap = Math.min(0.75, window.tinyPlay?.limits.volume ?? 0.75);
const activityQuiet = () => prefs.quiet || !!window.tinyPlay?.limits.quiet;
let prefs;
try {
  prefs = { ...defaults, ...JSON.parse(localStorage.getItem('ts-design-1')) };
} catch {
  prefs = defaults;
}
const child = () => prefs.children[prefs.child];
function save() {
  try {
    localStorage.setItem('ts-design-1', JSON.stringify(prefs));
  } catch {
    toast('Changes will last until you leave.');
  }
}
let message;
function toast(t) {
  clearTimeout(message);
  $('#notice').textContent = t;
  message = setTimeout(() => ($('#notice').textContent = ''), 2200);
}
let ctx,
  output,
  turn = 0;
const tracks = new Set(),
  buffers = new Map();
const fitScene = new ResizeObserver((entries) => {
  for (const { target, contentRect: r } of entries) {
    target.firstElementChild.setAttribute(
      'preserveAspectRatio',
      r.width > 1.5 * r.height ? 'none' : 'xMidYMid slice',
    );
  }
});
// WebKit can otherwise choose the ambient session, which follows the ringer.
function unlock() {
  try {
    if (navigator.audioSession && navigator.audioSession.type !== 'playback')
      navigator.audioSession.type = 'playback';
  } catch { /* Earlier iOS versions use the native session below. */ }
  if (!ctx) {
    ctx = new AudioContext();
    output = ctx.createGain();
    output.connect(ctx.destination);
  }
  output.gain.value = prefs.mute ? 0 : Math.min(activityCap, prefs.volume) * (page === 'bed' ? 0.38 : 1);
  if (ctx.state === 'suspended' || ctx.state === 'interrupted')
    ctx.resume().catch(() => toast('Tap again to start sound.'));
}
async function preparePlayback() {
  if (!nativePlay || prefs.mute) return;
  const media = window.Capacitor?.Plugins?.BoardMedia;
  if (media?.preparePlayback) await media.preparePlayback();
}
function stop() {
  turn++;
  band.clear();
  document.querySelectorAll('[data-do^="sample:"]').forEach((b) => (b.innerHTML = icon('play')));
  for (const s of tracks) {
    s.stop();
    s.disconnect();
  }
  tracks.clear();
  document.querySelectorAll('.playing').forEach((b) => b.classList.remove('playing'));
}
const points = [
  0, 3, 4.85, 6.17, 7.77, 8.97, 10.87, 12.33, 15.83, 18.53, 19.57, 20.61, 21.65, 22.69, 23.73, 24.77, 25.95,
  33.25, 38.55, 43.65, 50.05, 56.15, 62.5, 69.0, 75.75, 82.95, 89.45, 95,
];
const lines = [
  "Look, we're at the farm. I wonder who's here.",
  'Can you find the cow?',
  'You found it!',
  "Let's listen again.",
  'Watch me.',
  'Can you make that sound?',
  "Who's speaking?",
  "It's getting late. Let's help everyone get to bed.",
  'Good night, little ones. Sleep well.',
  'Cow.',
  'Duck.',
  'Sheep.',
  'Pig.',
  'Horse.',
  'Puppy.',
  'Your turn.',
  'Pip lost his red hat. The wind blew it right off his head! Should we look by the pond, or in the barn?',
  'At the pond, Duck spotted something red under a lily pad. How could we reach it?',
  'In the barn, Cow heard a rustle up in the hay. How could we get up there?',
  'Duck dove under the lily pad and came back with a bright red mitten. There was a tiny feather inside.',
  'Pig waded into the mud and pulled out a red boot. A little feather was stuck to the toe.',
  'Horse stood on tiptoe and nudged a red scarf out of the hay. A feather floated down with it.',
  'Sheep made a soft step for Pip to climb. Up in the hay, he found a red sock full of feathers.',
  'A feather! Maybe a bird took the hat. Should we follow the chirping, or let Puppy sniff out the trail?',
  "The chirping led them to an apple tree. On a low branch sat three baby birds, fast asleep in Pip's red hat.",
  "Puppy followed the scent to a little wheelbarrow. Three baby birds were tucked inside Pip's red hat.",
  'Pip smiled. He could borrow a hat from Dad. For now, the birds needed his more.',
  ...newAnimals.map((k) => 'Find the ' + k + '.'),
  'Nice work!',
  'Well done!',
];
async function buffer(key) {
  if (typeof key !== 'string') return key;
  if (!buffers.has(key)) {
    const src = soundMap.has(key)
      ? 'data:audio/mpeg;base64,' + (DEMO_SOUNDS[key] || BONUS_SOUNDS[key])
      : 'voice/' + key + '-spoken.mp3';
    buffers.set(
      key,
      fetch(src)
        .then((r) => {
          // Capacitor serves bundled MP3s as URLResponse, without an HTTP status.
          const localMedia =
            location.protocol === 'capacitor:' && src.startsWith('voice/') && r.status === 0;
          if (!r.ok && !localMedia) throw Error('Audio request failed for ' + key + ' (' + r.status + ')');
          return r.arrayBuffer();
        })
        .then((b) => ctx.decodeAudioData(b)),
    );
  }
  try {
    return await buffers.get(key);
  } catch (err) {
    buffers.delete(key);
    throw err;
  }
}
async function play(key, button = null, token = turn, limit = 3.5, voice = prefs.voice, excerpt = null) {
  const spoken = typeof key === 'number';
  const own = spoken && !excerpt && prefs.prefer && clips.find((c) => c.line === key);
  try {
    const extra = key === 2 ? 8 : key >= 35 ? key - 26 : key >= 27 ? key - 27 : null;
    const alt = spoken && extra !== null;
    const [b] = await Promise.all([
      buffer(own ? own.audio : spoken ? voice + (alt ? '-more' : '') : key),
      preparePlayback(),
    ]);
    if (token !== turn) return false;
    const s = ctx.createBufferSource(),
      gain = ctx.createGain();
    s.buffer = b;
    const start =
      spoken && !own
        ? alt
          ? extra < 8
            ? extra * 1.8
            : 14.4 + (extra - 8) * 1.5
          : (excerpt?.start ?? points[key])
        : 0;
    const dur =
      spoken && !own
        ? alt
          ? extra < 8
            ? 1.8
            : 1.5
          : (excerpt?.end ?? points[key + 1]) - start
        : Math.min(limit, b.duration);

    const now = ctx.currentTime,
      end = now + dur;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(1, now + 0.012);
    gain.gain.setValueAtTime(1, Math.max(now + 0.012, end - 0.085));
    gain.gain.linearRampToValueAtTime(0, end);
    s.connect(gain);
    gain.connect(output);
    tracks.add(s);
    button?.classList.add('playing');
    return await new Promise((resolve) => {
      s.onended = () => {
        tracks.delete(s);
        gain.disconnect();
        if (token === turn) button?.classList.remove('playing');
        resolve(token === turn);
      };
      s.start(0, start, dur);
    });
  } catch {
    if (token === turn) toast('Could not play that clip. Please try again.');
    return false;
  }
}
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
let page,
  seen = new Set(),
  asleep = new Set(),
  mode = 'sound',
  promptIndex = 0,
  step = 0,
  sequence = [],
  misses = 0,
  round = 0,
  busy = false;
let guestNumber = 0;
let clips = [],
  story = [],
  promptLine = 0,
  recording = null,
  disposal = 0;

const tabs = {
  farm: window.tinyPlay ? 'Farm' : 'Play',
  games: 'Activities',
  garden: 'Garden',
  family: 'Family',
  settings: 'Settings',
};
const activities = {
  farm: ['Sound Safari', 'Explore six friends in the meadow.', 'cow'],
  who: ['Who’s That?', 'Match a familiar voice to a person.', 'family'],
  echo: ['Echo Echo', 'Listen, imitate and play it back.', 'mic'],
  bed: ['Goodnight Friends', 'Help the farm fall asleep.', 'moon'],
  find: ['Find a Friend', 'Listen for a sound or a name.', 'find'],
  copy: ['Copy the Pattern', 'Watch a sequence and tap it back.', 'listen'],
  words: ['First Words', 'Hear a name and try saying it.', 'words'],
  band: ['Build a Band', 'Layer instruments and keep a beat.', 'music'],
  story: ['Story Adventures', 'Help Pip find his missing red hat.', 'story'],
  board: ['Free Play', 'Browse every sound or play your picks.', 'games'],
};
// Every bundled clip belongs to one browse collection. Never change the
// grown-up's Free Play picks when a child explores a collection.
const collections = {
  vehicles: ['Vehicles', '🚗', ['car','train','racecar','firetruck','airplane','boat']],
  nature: ['Nature', '🌧️', ['rain','water','thunder','bird','frog','bee']],
  everyday: ['Everyday', '🔔', ['bell','doorbell','applause','whistle']],
  music: ['Music', '🎹', ['drum','guitar','piano','xylophone','lullaby']],
  fun: ['Silly', '🫧', ['boing','bubbles','sparkle']],
};
const grouped = new Set(Object.values(collections).flatMap(([, , items]) => items));
collections.animals = ['Animals', '🐾', animals.map(d => d.key).filter(key => !grouped.has(key))];
let collection = '';
function browseSounds() {
  return '<div class="collections" role="group" aria-label="Explore sounds">' +
    Object.entries(collections).map(([id,[title,emoji]]) =>
      '<a href="#board/' + id + '"' + (id===collection ? ' aria-current="page"' : '') +
      '><span aria-hidden="true">' + emoji + '</span>' + title + '</a>').join('') +
    '</div>';
}
const tiles = (list, action = 'tile') =>
  '<div class="grid">' +
  list
    .map((k) =>
      btn(
        action + ':' + k,
        picture(k, false, prefs.style === 'Art') + soundMap.get(k).name,
        'tile',
        'style="background:' + soundMap.get(k).color + '"',
      ),
    )
    .join('') +
  '</div>';
const progress = (set) =>
  '<div class="progress" aria-label="' +
  set.size +
  ' of 6"><span class="' +
  (set === asleep ? friends : chosen('farm'))
    .map((k) => (set.has(k) ? 'found' : '') + '">' + picture(k, set === asleep && set.has(k)) + '</span>')
    .join('<span class="') +
  '</div>';
function discover(key) {
  const c = child();
  c.events[key] = (c.events[key] || 0) + 1;
  if (prefs.rewards && !c.garden.includes(key)) {
    c.garden.push(key);
    if (page !== 'garden' && (c.garden.length === 1 || page === 'farm' || page === 'board'))
      toast('🌼 ' + soundTitle(key) + ' grew a flower in your garden!');
  }
  save();
}
function tools() {
  $('.tools').innerHTML =
    circle('sound', prefs.mute ? 'mute' : 'volume', prefs.mute ? 'Turn on sound' : 'Mute sound') +
    (childPlay() ? circle('adultHold', 'gear', 'Hold for 3 seconds for Grownups')
      : circle('voices', 'mic', 'Try narrators'));
}
function scene(bed) {
  const set = bed ? asleep : seen;
  return (
    heading(
      bed ? 'Bedtime' : 'Sound Safari',
      bed ? 'Goodnight Friends' : 'The little farm',
      bed ? 'Tap each friend to tuck them in.' : 'Tap a picture to hear its sound.',
      bed
        ? ''
        : '<div class="row">' +
            (nativePlay ? '' : btn('chooseSounds:farm', 'Choose sounds')) +
            btn('go:board', icon('games') + 'Free Play') +
            '</div>',
    ) +
    '<div class="scene ' +
    (bed ? 'night' : '') +
    '" style="--dusk:' +
    (bed ? asleep.size * 0.045 : 0) +
    '">' +
    farm(bed) +
    (bed ? friends : chosen('farm'))
      .map((k) =>
        btn(
          'animal:' + k,
          picture(k, bed && set.has(k)),
          'critter',
          'aria-label="' + (bed ? 'Tuck in ' : 'Hear ') + k + '"',
        ),
      )
      .join('') +
    '</div><div class="tray">' +
    progress(set) +
    (set.size === 6
      ? btn('again', 'Again', 'push') + (!bed ? btn('go:garden', icon('garden') + 'Garden', 'primary') : '')
      : btn('intro', icon('play') + (bed ? 'Goodnight' : 'Meet them'), 'primary push')) +
    '</div>'
  );
}
const soundTitle = (k) => soundMap.get(k)?.name || activities[k]?.[0] || 'Discovery';
function gardenPage() {
  const all = child().garden,
    first = chosen('farm')[0];
  const rows = Math.ceil(all.length / 4);
  const hint = !prefs.rewards
    ? 'Growing is paused. Turn on Grow a garden in Settings to plant more.'
    : all.length
      ? 'Tap a flower to hear its sound or visit its game. Try a new sound to grow another!'
      : 'Tap the picture to hear a sound and grow your first flower!';
  const flowers = all
    .map((k, i) => {
      const sound = soundMap.get(k);
      const center = sound
        ? TinyLibrary.instrumentArt(k) || sound.emoji
        : { story: '📖', who: '💬', copy: '🎶', echo: '🎙️', find: '🔎', bed: '🌙' }[k] || '⭐';
      return btn(
        'bloom:' + k,
        svg(
          flower(30, 24, ['#ff8176', '#ffcd41', '#fffceb', '#feb1d6', '#dfb3ff'][i % 5], 1.92),
          '0 0 60 80',
        ) +
          '<span>' +
          center +
          '</span>',
        'sprout',
        'aria-label="' + (sound ? 'Play ' : 'Open ') + escapeText(soundTitle(k)) + '"',
      );
    })
    .join('');
  return (
    heading('Explorer ' + (prefs.child + 1), 'Sound Garden', hint) +
    '<div class="scene plot" style="min-height:' +
    Math.max(260, rows * 100 + 115) +
    'px">' +
    farm(false, true) +
    (all.length
      ? '<div class="flowers">' + flowers + '</div>'
      : prefs.rewards
        ? btn('plant:' + first, picture(first) + '<strong>Tap to grow 🌱</strong>', 'seed')
        : '') +
    '</div><div class="tray"><h3>' +
    all.length +
    ' flower' +
    (all.length === 1 ? '' : 's') +
    '</h3>' +
    btn('go:farm', 'Explore sounds', 'primary push') +
    '</div>'
  );
}
function menu() {
  return (
    heading('Explore sounds', 'Activities', 'Tap a collection to listen and grow your garden.',
      btn('go:board', icon('games') + 'Free Play')) +
    browseSounds() + '<h2 class="games-heading">Games & stories</h2><div class="grid">' +
    Object.entries(activities).filter(([key]) => key !== 'board')
      .map(
        ([k, [title, desc, img]], i) =>
          '<a class="card" href="#' +
          k +
          '"><div class="art" style="background:' +
          paper[i % 6] +
          '">' +
          (friends.includes(img) ? animal(img) : icon(img)) +
          '</div><h3>' +
          title +
          '</h3><p>' +
          desc +
          '</p></a>',
      )
      .join('') +
    '</div>'
  );
}
const gameHead = (desc, action = '') => heading('Activities', activities[page][0], desc, action);
const stages = levels.map((l) => l.name);
function game() {
  const list = roundAnimals();
  if (page === 'board')
    return (
      gameHead(
        'Choose a collection or play your picks. Tap again to stop.',
        nativePlay ? '' : seg('style', { Art: 'Illustrations', Emoji: 'Emoji' }, prefs.style),
      ) +
      (nativePlay ? '' : btn('chooseSounds:board', 'Choose sounds')) +
      browseSounds() +
      '<div class="bar collection-heading"><h2>' + (collection ? collections[collection][0] : 'Your picks') +
      '</h2>' + (collection ? btn('go:board','Your picks') : '') + '</div>' +
      tiles(collection ? collections[collection][2] : chosen('board')) +
      '<div class="tray">' +
      btn('go:games', 'All activities') +
      '</div>'
    );
  if (page === 'words')
    return gameHead('Tap a friend, say its name, then hear its sound.') + tiles(friends) + joinEcho();
  if (page === 'echo')
    return gameHead('Tap a friend. When you’re ready, try making its sound.') + tiles(friends) + joinEcho();
  if (page === 'band')
    return (
      gameHead('Tap to start or stop a loop. Try two together.') +
      '<div class="grid">' +
      ['drum', 'guitar', 'piano', 'bell']
        .map((k, i) =>
          btn(
            'loop:' + k,
            icon('music') + cap(k),
            'tile',
            'style="background:' + paper[i] + '" aria-pressed="false"',
          ),
        )
        .join('') +
      '</div><div class="tray">' +
      btn('silence', 'Stop all', 'primary') +
      '<label>Speed <input type="range" min=".75" max="1.25" value="1" step=".05" id="tempo"></label></div>'
    );
  if (page === 'story') return storyPage();
  if (page === 'who') {
    const people = speakers();
    return (
      gameHead('Listen, then choose the person you heard.') +
      (people.length >= 2
        ? challenge() +
          '<div class="grid">' +
          people.map((i) => btn('guess:' + i, speakerName(i), 'tile speaker')).join('') +
          '</div>'
        : '') +
      '<div class="panel stack"><h3>' +
      people.length +
      (people.length === 1 ? ' voice ready' : ' voices ready') +
      '</h3>' +
      (people.length === 1 ? '<strong>' + speakerName(people[0]) + '</strong>' : '') +
      '<p>Play with any two or more people. Try two guests, or open a family with messages from different members. Your voice is optional.</p>' +
      (nativePlay ? '<p>Ask a grown-up to hold the gear for 3 seconds to add voices.</p>' :
      '<div class="row">' +
      btn('guest', icon('mic') + 'Record a guest', 'primary') +
      btn('add', icon('mic') + 'Record my voice') +
      '</div>' +
      '<p>Use a different name for each guest. Guest voices clear when you leave activities.</p>' +
      btn('go:family', 'Open family messages')) +
      '</div>'
    );
  }
  return (
    gameHead(
      page === 'copy'
        ? 'Watch which friends light up, then tap them in order.'
        : 'Match what you hear to a friend.',
      page === 'find' ? seg('mode', { sound: 'Sound', name: 'Name' }, mode) : '',
    ) +
    challenge() +
    '<div id="answers">' +
    tiles(list, 'guess') +
    '</div><div class="tray wrap">' +
    (nativePlay ? '' : btn('chooseSounds:find', 'Choose animals') +
    btn('go:settings', level().name + ' · Level')) +
    '</div>'
  );
}
const challenge = () =>
  '<div class="panel bar challenge"><div class="ear" aria-hidden="true">' +
  icon('listen') +
  '</div><h3 id="instruction"  aria-live="polite">Ready to listen?</h3>' +
  btn('round', icon('play') + 'Start listening', 'primary', 'id="round"') +
  '</div><br>';
const joinEcho = () =>
  '<div class="tray">' +
  (nativePlay ? btn('echoHold', icon('gear') + 'Hold 3 seconds to record', 'primary')
    : btn('imitate', icon('mic') + 'Try my voice', 'primary')) +
  '<p>Plays back once, then disappears.</p></div>';
function voicePanel() {
  return (
    '<div class="stack"><p>AI narration samples from Sound. Tap play to compare the same line.</p><select id="phrase" aria-label="Sample phrase">' +
    lines
      .map(
        (t, i) =>
          '<option value="' + i + '" ' + (promptLine === i ? 'selected' : '') + '>' + t + '</option>',
      )
      .join('') +
    '</select>' +
    ['willow', 'theo']
      .map(
        (v) =>
          '<div class="panel bar">' +
          circle('sample:' + v, 'play', 'Listen to ' + v) +
          '<div><h3>' +
          cap(v) +
          '</h3><p>' +
          (v === 'willow' ? 'Warm & clear' : 'Calm & direct') +
          '</p></div>' +
          btn(
            'voice:' + v,
            prefs.voice === v ? 'Selected' : 'Use',
            'push',
            'aria-pressed="' + (prefs.voice === v) + '"',
          ) +
          '</div>',
      )
      .join('') +
    btn('own', icon('mic') + 'Record this phrase') +
    '<p class="note">Temporary takes clear when you leave activities. Your recording takes priority for this line.</p></div>'
  );
}
function toggle(k, t) {
  return (
    '<label class="bar">' +
    t +
    '<input type="checkbox" data-pref="' +
    k +
    '" ' +
    (prefs[k] ? 'checked' : '') +
    '></label>'
  );
}
function levelGuide() {
  return (
    levels
      .map(
        (l) =>
          '<p class="level ' +
          (level() === l ? 'current' : '') +
          '"><strong>' +
          l.name +
          '</strong> ' +
          l.description +
          '</p>',
      )
      .join('') +
    '<p>Find a Friend and Copy the Pattern share this level. Patterns grow every two completed rounds.</p>'
  );
}
function settings() {
  const events = child().events;
  return (
    heading('Grown-ups', 'Settings', 'These settings apply to activities on this device.') +
    '<div class="stack"><div class="panel stack"><div class="bar"><h3>Child profile</h3>' +
    seg('child', { 0: 'Explorer 1', 1: 'Explorer 2' }, String(prefs.child)) +
    '</div><label class="bar">Matching level<select id="stage">' +
    stages
      .map((s) => '<option ' + (child().stage === s ? 'selected' : '') + '>' + s + '</option>')
      .join('') +
    '</select></label><div id="levels">' +
    levelGuide() +
    '</div>' +
    btn('chooseSounds:find', 'Choose matching animals') +
    (nativePlay ? btn('chooseSounds:farm', 'Choose farm sounds') +
      btn('chooseSounds:board', 'Choose Free Play sounds') +
      seg('style', { Art: 'Illustrations', Emoji: 'Emoji' }, prefs.style) +
      btn('go:family', 'Family & recordings') : '') +
    '</div>' +
    '<div class="panel stack"><div class="bar"><h3>Narrator · ' +
    cap(prefs.voice) +
    '</h3>' +
    btn('voices', 'Compare voices') +
    '</div><label>Volume limit<input id="volume" type="range" min=".1" max="' +
    activityCap +
    '" step=".05" value="' +
    Math.min(activityCap, prefs.volume) +
    '"></label>' +
    toggle('prefer', 'Prefer family phrases') +
    toggle('guide', 'Spoken guidance') +
    toggle('cheer', 'Spoken encouragement') +
    toggle('quiet', 'Reduce motion') +
    toggle('rewards', 'Grow a garden') +
    (nativePlay ? btn('resetGarden', 'Reset Explorer ' + (prefs.child+1) + '’s garden', '', child().garden.length ? '' : 'disabled') : '') +
    '</div>' +
    '<div class="panel"><h3>Play insights · Explorer ' +
    (prefs.child + 1) +
    '</h3><p>' +
    animals.filter(({ key }) => events[key]).length +
    ' of ' +
    animals.length +
    ' animals explored. ' +
    (Object.keys(events).length
      ? 'Most revisited · ' + cap(Object.keys(events).sort((a, b) => events[b] - events[a])[0])
      : 'Try the farm to begin.') +
    '</p></div>' +
    '<details><summary>Activity privacy & credits</summary><p>Settings and discoveries stay on this device. Local takes disappear on reload. Only messages you explicitly share in Family go to your private family space. They stay there until deleted. No audio goes to a voice provider. <a href="../SOUND-CREDITS.md">Sound credits</a></p></details>' +
    (window.tinyPlay ? '' : btn('feedback', 'Save my feedback')) +
    '</div>'
  );
}
function speakerName(id) {
  if (id.startsWith('guest-')) return escapeText(clips.find((c) => c.author === id).title);
  if (id === 'me' || id === actor) return 'Me';
  return escapeText(group?.members.find((m) => m.id === id)?.name || 'Family');
}
function speakers() {
  return [
    ...new Set(clips.filter((c) => c.line === null).map((c) => (c.author === actor ? 'me' : c.author))),
  ];
}
function show(title, body) {
  dialog.innerHTML =
    '<div class="bar"><h2 id="title">' +
    title +
    '</h2>' +
    circle('close', 'close', 'Close') +
    '</div><br>' +
    body;
  if (!dialog.open) dialog.showModal();
}
function clean() {
  clearTimeout(message);
  $('#notice').textContent = '';
  disposal++;
  if (recording) recording.cancel();
  stop();
  busy = false;
}
function close() {
  clean();
  dialog.close();
}
dialog.oncancel = (e) => {
  e.preventDefault();
  close();
};
function render() {
  fitScene.disconnect();
  document.body.classList.toggle('calm', activityQuiet());
  tools();
  const active = page in tabs ? page : 'games';
  const visibleTabs = !nativePlay ? tabs : nativePlay.adult
    ? { settings: 'Settings', family: 'Family', [returnActivity]: 'Resume' }
    : { farm: 'Farm', games: 'Activities', garden: 'Garden' };
  $('nav').innerHTML = Object.entries(visibleTabs)
    .map(
      ([k, name]) =>
        '<a href="#' +
        k +
        '" ' +
        (active === k ? 'aria-current="page"' : '') +
        '>' +
        icon(icons[k] ? k : 'play') +
        name +
        '</a>',
    )
    .join('');
  main.innerHTML =
    page === 'farm' || page === 'bed'
      ? scene(page === 'bed')
      : page === 'games'
        ? menu()
        : page === 'garden'
          ? gardenPage()
          : page === 'family'
            ? familyPage()
            : page === 'settings'
              ? settings()
              : game();
  setAnswers(false);
  if ($('.scene')) fitScene.observe($('.scene'));
}
let returnActivity = 'games';
function route() {
  close();
  page = location.hash.slice(1) || (joining ? 'family' : 'farm');
  collection = page.startsWith('board/') && Object.hasOwn(collections,page.slice(6)) ? page.slice(6) : '';
  if (collection) page = 'board';
  if (!Object.hasOwn(activities, page) && !Object.hasOwn(tabs, page)) page = 'farm';
  if (nativePlay) {
    if (childPlay() && ['family', 'settings'].includes(page)) {
      nativePlay.panels.clear();
      history.replaceState(null, '', '#' + returnActivity);
      return route();
    }
    if (!['family', 'settings'].includes(page)) {
      if (nativePlay.adult) nativePlay.panels.clear();
      nativePlay.lock();
      returnActivity = collection ? 'board/' + collection : page;
    }
    nativePlay.panels.visit(collection ? 'board/' + collection : page);
  }
  if (!['family', 'who'].includes(page)) lockFamily();
  sequence = [];
  busy = false;
  wholeStory = false;
  story = [];
  round = 0;
  misses = 0;
  step = 0;
  $('#notice').textContent = '';
  render();
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);
function navigate(to) {
  if (location.hash === '#' + to) route();
  else location.hash = to;
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    close();
    ctx?.suspend();
    nativePlay?.lock();
    lockFamily();
    if (nativePlay && ['family','settings'].includes(page)) return route();
    if (page === 'family' || page === 'who') render();
    if (page === 'band' || page === 'story' || $('#round')) {
      sequence = [];
      render();
    }
  }
});
window.addEventListener('pagehide', () => {
  clean();
  nativePlay?.lock();
  clips = [];
  lockFamily();
});
function setAnswers(ready) {
  $('.challenge')?.classList.toggle('intro', !ready && page !== 'copy');

  document.querySelectorAll('[data-do^="guess:"]').forEach((b) => {
    b.disabled = !ready;
    b.hidden = !ready && page !== 'copy';
  });
}
async function startRound(repeat = false) {
  if (busy) return;
  setAnswers(false);
  if (prefs.mute) {
    $('#instruction').textContent = 'Turn sound on, then tap Start.';
    return;
  }

  stop();
  const t = turn;
  busy = true;
  const who = page === 'who',
    copy = page === 'copy';
  if (!who && !repeat) {
    matchList = roundAnimals();
    $('#answers').innerHTML = tiles(matchList, 'guess');
    setAnswers(false);
  }
  const pool = who ? speakers() : matchList;
  const pick = () => pool[Math.floor(Math.random() * pool.length)];
  if (!repeat || !sequence.length) {
    const last = promptIndex;
    sequence = Array.from({ length: copy ? Math.min(1 + Math.floor(round / 2), level().steps) : 1 }, pick);
    if (sequence[0] === last) sequence[0] = pool[(pool.indexOf(last) + 1) % pool.length];
    promptIndex = sequence[0];
    misses = 0;
  }
  step = 0;
  const label = $('#instruction'),
    roundBtn = $('#round');
  roundBtn.disabled = true;
  roundBtn.textContent = 'Listening…';
  document.querySelectorAll('.hint').forEach((b) => b.classList.remove('hint'));
  label.textContent = copy ? 'Watch the friends…' : 'Listen…';
  if (copy && prefs.guide) {
    await play(4, null, t);
  }
  for (const k of sequence) {
    if (t !== turn) return;
    let speech;
    if (who) {
      try {
        speech = await takeAudio(
          clips.find((c) => (c.author === actor ? 'me' : c.author) === k && c.line === null),
        );
      } catch {
        if (t === turn) {
          busy = false;
          roundBtn.disabled = false;
          roundBtn.textContent = 'Retry';
          label.textContent = 'Reopen Family to refresh recordings.';
        }
        return;
      }
      if (t !== turn) return;
    }
    const key = who
      ? speech
      : copy || mode === 'sound'
        ? k
        : friends.includes(k)
          ? 9 + friends.indexOf(k)
          : 27 + newAnimals.indexOf(k);
    const tile = document.querySelector('[data-do="guess:' + k + '"]');
    if (copy) tile.classList.add('hint');
    const heard = await play(key, null, t, who ? 5 : 1.55);
    if (t !== turn) return;
    if (!heard || prefs.mute) {
      busy = false;
      roundBtn.disabled = false;
      label.textContent = 'Try the clue again.';
      roundBtn.textContent = 'Repeat';
      return;
    }
    if (copy) tile.classList.remove('hint');
    if (t !== turn) return;
    if (copy) await delay(230);
  }
  if (t !== turn) return;
  label.textContent = copy
    ? 'Your turn · 1 of ' + sequence.length
    : who
      ? 'Who’s speaking?'
      : 'Which friend?';
  if (copy && prefs.guide) await play(15, null, t);
  if (t !== turn) return;
  if (misses >= 2) document.querySelector('[data-do="guess:' + sequence[0] + '"]').classList.add('hint');
  busy = false;
  roundBtn.disabled = false;
  roundBtn.textContent = 'Repeat';
  setAnswers(true);
}
async function guess(k, button) {
  if (busy) return;
  if (!sequence.length) return;
  const t = turn;
  busy = true;
  if (sequence[step] !== k) {
    setAnswers(false);
    misses++;
    $('#instruction').textContent = 'Let’s listen again';
    if (prefs.guide) await play(3, null, t);
    else await delay(600);
    if (t === turn) {
      busy = false;
      startRound(true);
    }
    return;
  }
  button.classList.remove('hint');
  if (page !== 'who') discover(k);
  if (++step < sequence.length) {
    $('#instruction').textContent = 'Your turn · ' + (step + 1) + ' of ' + sequence.length;
    await play(k, button, t, 0.6);
    if (t === turn) busy = false;
    return;
  }
  discover(page);
  round++;
  const praise = [2, 35, 36][(round - 1) % 3];
  $('#instruction').textContent = lines[praise];
  setAnswers(false);
  $('#round').disabled = true;
  $('#round').textContent = 'Next clue';
  sequence = [];
  if (prefs.cheer) await play(praise, button, t);
  else await delay(500);
  if (t === turn) {
    busy = false;
    $('#round').disabled = false;
  }
}
async function getTake(type, index, echoApproved = false) {
  if (childPlay() && !(type === 'imitate' && echoApproved)) return;
  if (type !== 'imitate' && clips.filter((c) => !c.remote).length >= 24) {
    toast('Remove a take before adding another.');
    return;
  }
  stop();
  if (page === 'who') {
    sequence = [];
    busy = false;
    render();
  }
  const ticket = ++disposal;
  const phrase =
    type === 'own' ? lines[promptLine] : type === 'guest' ? 'Guest recording · no account or upload.' : '';
  const echo = type === 'imitate';
  if (echo && prefs.mute) {
    toast('Turn on sound to hear your echo.');
    return;
  }
  let stream, rec, frame, timer;
  show(
    echo ? 'Echo Echo' : 'Record a take',
    '<div class="stack"><p>' +
      escapeText(phrase || 'Ask a grown-up to allow the microphone.') +
      '</p><p id="recStatus">Connecting…</p><div id="captureArea"></div></div>',
  );
  const current = () => ticket === disposal && dialog.open;
  function release() {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    stream?.getTracks().forEach((track) => track.stop());
  }
  recording = {
    cancel() {
      if (rec?.cancel) rec.cancel();
      else if (rec?.state === 'recording') rec.stop();
      release();
      recording = null;
    },
  };
  try {
    let input, meter, data;
    const chunks = [];
    if (window.tinyPlay) rec = window.tinyPlay.recorder();
    else {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { noiseSuppression: true, echoCancellation: true },
      });
      if (!current()) {
        release();
        return;
      }
      input = ctx.createMediaStreamSource(stream);
      meter = ctx.createAnalyser();
      meter.fftSize = 1024;
      input.connect(meter);
      data = new Float32Array(meter.fftSize);
      rec = new MediaRecorder(stream);
    }
    rec.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    rec.onerror = () => {
      release();
      if (current()) $('#recStatus').textContent = 'Recording stopped. Please try again.';
    };
    $('#recStatus').textContent = 'Ready when you are. Up to 8 seconds.';
    $('#captureArea').innerHTML = '<button id="capture">' + icon('mic') + 'Start recording</button>';
    const button = $('#capture');
    button.onclick = async () => {
      unlock();
      if (rec.state === 'recording') {
        button.disabled = true;
        rec.stop();
        return;
      }
      button.disabled = true;
      try {
        await rec.start();
      } catch {
        if (current()) {
          $('#recStatus').textContent =
            'Could not start recording. Check microphone access in Settings and try again.';
          button.disabled = false;
        }
        return;
      }
      if (!current()) return;
      button.disabled = false;
      button.className = 'live';
      button.innerHTML = icon('stop') + 'Stop recording';
      $('#recStatus').textContent = 'Listening…';
      const draw = async () => {
        let rms;
        if (meter) {
          meter.getFloatTimeDomainData(data);
          rms = Math.sqrt(data.reduce((s, v) => s + v * v, 0) / data.length);
        } else {
          rms = await rec.level().catch(() => 0);
          await delay(60);
        }
        if (!current() || rec.state !== 'recording') return;
        if (!activityQuiet() && !matchMedia('(prefers-reduced-motion: reduce)').matches)
          button.style.setProperty('--meter', 3 + Math.min(12, 100 * rms) + 'px');
        frame = requestAnimationFrame(draw);
      };
      draw();
      timer = setTimeout(() => {
        if (rec.state === 'recording') rec.stop();
      }, 8000);
    };
    rec.onstop = async () => {
      release();
      input?.disconnect();
      if (!current()) return;
      recording = null;
      try {
        button.disabled = true;
        button.className = '';
        button.textContent = 'Checking…';
        const audio = await ctx.decodeAudioData(
          await new Blob(chunks, { type: rec.mimeType }).arrayBuffer(),
        );
        if (!current()) return;
        let peak = 0;
        for (const v of audio.getChannelData(0)) peak = Math.max(peak, Math.abs(v));
        if (audio.duration < 0.25 || peak < 0.003)
          throw Error('Too quiet. Try again closer to the microphone.');
        if (echo) {
          $('#recStatus').textContent = 'Here’s your echo!';
          button.textContent = 'Playing…';
          unlock();
          await play(audio, null, turn, 8);
          if (current()) {
            close();
            discover('echo');
          }
          return;
        }
        $('#recStatus').textContent =
          peak < 0.045 ? 'A little quiet. Listen before keeping it.' : 'Your take is ready.';
        $('#captureArea').innerHTML =
          '<div class="stack"><label>' +
          (type === 'guest' ? 'Guest name' : 'Take name') +
          '<input type="text" maxlength="38" autocomplete="off"></label><div class="row">' +
          btn('audition', 'Listen') +
          btn('keep', 'Keep for now', 'primary') +
          '</div></div>';
        const field = $('#captureArea input');
        field.value = type === 'guest' ? 'Guest ' + (guestNumber + 1) : phrase || 'My message';
        const listen = $('[data-do="audition"]');
        listen.onclick = async (event) => {
          event.stopPropagation();
          const playing = listen.classList.contains('playing');
          stop();
          listen.textContent = 'Listen';
          if (playing) {
            $('#recStatus').textContent = 'Stopped.';
            return;
          }
          if (prefs.mute || prefs.volume === 0) {
            $('#recStatus').textContent = 'Sound is off. Keep the take and turn sound on to listen.';
            return;
          }
          unlock();
          const token = turn;
          listen.textContent = 'Stop';
          $('#recStatus').textContent = 'Playing your take…';
          const heard = await play(audio, listen, token, 8);
          if (current() && token === turn) {
            listen.textContent = 'Listen';
            $('#recStatus').textContent = heard
              ? 'Play it again or keep it.'
              : 'Playback failed. Tap Listen to retry.';
          }
        };
        $('[data-do="keep"]').onclick = (event) => {
          event.stopPropagation();
          if (!current()) return;
          const title = field.value.trim();
          if (
            type === 'guest' &&
            (!title ||
              speakers().some((id) => speakerName(id).toLowerCase() === escapeText(title).toLowerCase()))
          ) {
            $('#recStatus').textContent = 'Choose a different name for this guest.';
            field.focus();
            return;
          }
          clips.unshift({
            author: type === 'guest' ? 'guest-' + ++guestNumber : 'me',
            title: field.value.trim() || 'Message',
            line: type === 'own' ? promptLine : null,
            audio,
          });

          close();
          render();
          toast('Ready for this session');
        };
      } catch (e) {
        if (current()) {
          $('#recStatus').textContent = e.message.startsWith('Too quiet')
            ? e.message
            : 'Could not read this take. Try again.';
          button.remove();
        }
      }
    };
  } catch {
    release();
    if (current())
      $('#recStatus').textContent =
        'Microphone unavailable. Check browser permissions and open the preview in Safari or Chrome.';
  }
}
let band = new Map();
async function loop(k, b) {
  const t = turn;
  if (band.has(k)) {
    band.get(k).stop();
    band.delete(k);
    b.setAttribute('aria-pressed', 'false');
    b.classList.remove('playing');
    return;
  }
  b.disabled = true;
  try {
    const [sound] = await Promise.all([buffer(k), preparePlayback()]);
    if (t !== turn) return;
    const s = ctx.createBufferSource(),
      g = ctx.createGain();
    g.gain.value = 0.44;
    s.buffer = sound;
    s.loop = true;
    s.playbackRate.value = Number($('#tempo').value);
    s.connect(g);
    g.connect(output);
    s.start();
    band.set(k, s);
    tracks.add(s);
    s.onended = () => {
      tracks.delete(s);
      g.disconnect();
    };
    b.classList.add('playing');
    b.setAttribute('aria-pressed', 'true');
  } catch {
    if (t === turn) toast('Could not play the loop. Tap to try again.');
  } finally {
    b.disabled = false;
  }
}
function stopBand() {
  stop();
  band.clear();
  document.querySelectorAll('[data-do^="loop:"]').forEach((b) => b.setAttribute('aria-pressed', 'false'));
}
function feedback() {
  show(
    'Preview notes',
    '<div class="stack"><p>Save a text file to share with your feedback. No recordings are included.</p><label>First choice<select id="favorite">' +
      Object.values(activities)
        .map((a) => '<option>' + a[0] + '</option>')
        .join('') +
      '</select></label><textarea rows="5" maxlength="3000" placeholder="What worked? What felt confusing?" aria-label="Your notes"></textarea>' +
      btn('download', 'Download notes', 'primary') +
      '</div>',
  );
}
document.addEventListener('click', async (e) => {
  const b = e.target.closest('button[data-do]');
  if (!b) return;
  const [a, k] = b.dataset.do.split(':');
  if (a === 'adultHold' || a === 'echoHold') {
    if (childPlay() && !dialog.open && !verifying) toast('Hold for 3 seconds for Grownups.');
    return;
  }
  if (childPlay() && !['go','close','sound','again','mode','loop','silence','round','guess',
    'intro','animal','plant','bloom','tile','read','choose','undo','replay','stopStory'].includes(a)) return;
  if (['chooseSounds', 'pick', 'clear', 'all', 'defaults', 'apply'].includes(a)) return pickerAction(a, k);
  if (a === 'close') return close();
  if (a === 'go') return navigate(k);
  if (a === 'sound') {
    prefs.mute = !prefs.mute;
    save();
    tools();
    if (ctx) unlock();
    if (prefs.mute && $('#round')) {
      stop();
      busy = false;
      sequence = [];
      render();
    }
    return;
  }
  if (a === 'again') {
    if (page === 'story') scrollTo(0, 0);
    if (page === 'bed') asleep.clear();
    if (page === 'farm') seen.clear();
    route();
    return;
  }
  if (a === 'feedback') return feedback();
  if (a === 'download') {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(
      new Blob(
        [
          'Tiny Sounds preview\nFavorite activity — ' +
            $('#favorite').value +
            '\nNarrator — ' +
            prefs.voice +
            '\n' +
            $('textarea').value,
        ],
        { type: 'text/plain' },
      ),
    );
    link.download = 'Tiny-Sounds-notes.txt';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 5000);
    return;
  }
  if (a === 'voices') {
    stopBand();
    stopStory();
    busy = false;
    if ($('#round')) {
      sequence = [];
      setAnswers(false);
      $('#round').disabled = false;
      $('#round').textContent = 'Start';
      $('#instruction').textContent = 'Ready to listen?';
    }
    show('Choose a voice', voicePanel());
    return;
  }
  if (a === 'voice') {
    stop();
    prefs.voice = k;
    save();
    show('Choose a voice', voicePanel());
    if (page === 'settings') render();
    return;
  }
  if (a === 'manage') return manage();
  if (a === 'publish') return familyAction('share', k);
  if (a === 'family-unlock') return;
  if (a.startsWith('family-')) return familyAction(a.slice(7), k);
  if (a === 'resetGarden' && nativePlay?.adult && page === 'settings') {
    show('Reset Explorer ' + (prefs.child+1) + '’s garden?',
      '<p>Remove this explorer’s flowers so they can grow again. Sounds, recordings, play insights and other gardens stay the same.</p>' +
      '<div class="tray">' + btn('close', 'Cancel') + btn('clearGarden', 'Reset garden', 'primary') + '</div>');
    return;
  }
  if (a === 'clearGarden' && nativePlay?.adult && page === 'settings' && dialog.open && dialog.contains(b)) {
    child().garden = [];
    close();
    save();
    render();
    return;
  }
  if (a === 'child') {
    stop();
    prefs.child = Number(k);
    seen.clear();
    asleep.clear();
    save();
    render();
    return;
  }
  if (a === 'style') {
    stop();
    prefs.style = k;
    save();
    render();
    return;
  }
  if (a === 'mode') {
    mode = k;
    route();
    return;
  }
  if (a === 'remove' && clips[k] && !clips[k].remote)
    return show(
      'Remove this take?',
      '<div class="stack"><p>' +
        escapeText(clips[k].title) +
        '</p>' +
        btn('confirm:' + k, 'Remove my take', 'primary') +
        '</div>',
    );
  if (a === 'confirm' && clips[k] && !clips[k].remote) {
    clips.splice(Number(k), 1);
    close();
    render();
    return;
  }
  unlock();
  if (['own', 'guest', 'add', 'imitate'].includes(a)) return getTake(a, k);
  if (a === 'loop') return loop(k, b);
  if (a === 'silence') return stopBand();
  if (a === 'round') return startRound(sequence.length > 0);
  if (a === 'guess') return guess(k, b);
  const wasPlaying = b.classList.contains('playing');
  stop();
  const t = turn;
  if (a === 'take') {
    if (wasPlaying) return;
    try {
      return await play(await takeAudio(clips[k]), b, t, 8);
    } catch {
      toast('Message unavailable. Refresh Family.');
    }
    return;
  }
  if (a === 'sample') {
    if (wasPlaying) return;
    if (prefs.mute) return toast('Turn on sound to hear the narrator.');
    const prefer = prefs.prefer;
    prefs.prefer = false;
    const playing = play(promptLine, b, t, 6, k);
    prefs.prefer = prefer;
    b.innerHTML = icon('stop');
    await playing;
    if (!b.classList.contains('playing')) b.innerHTML = icon('play');
    return;
  }
  if (a === 'intro') {
    if (prefs.mute) return toast('Turn on sound to hear the introduction.');
    if (wasPlaying || b.dataset.pending) return;
    const normal = b.innerHTML;
    b.dataset.pending = 'true';
    b.innerHTML = icon('stop') + 'Stop';
    try {
      await play(page === 'bed' ? 7 : 0, b, t, 6);
    } finally {
      delete b.dataset.pending;
      b.innerHTML = normal;
    }
    return;
  }
  if (a === 'animal') {
    if (wasPlaying) return;
    const bed = page === 'bed',
      set = bed ? asleep : seen;
    if (bed && set.has(k)) return;
    set.add(k);
    if (!bed) discover(k);
    render();
    const tile = document.querySelector('[data-do="animal:' + k + '"]');
    if (!bed || set.size < 6) await play(k, tile, t, bed ? 1.1 : 2.5);
    if (t === turn && set.size === 6 && bed) {
      discover('bed');
      if (prefs.guide) await play(8, null, t, 6);
    }
    return;
  }
  if (a === 'plant' || a === 'bloom') {
    if (!soundMap.has(k)) return navigate(k);
    if (a === 'plant') {
      discover(k);
      render();
    }
    const bloom = $('[data-do="bloom:' + k + '"]');
    if (!wasPlaying) await play(k, bloom, t);
    return;
  }
  if (a === 'tile' && page !== 'story') {
    if (wasPlaying) return;
    discover(k);
    if (page === 'words') {
      await play(9 + friends.indexOf(k), b, t);
      await delay(850);
    }
    if (t !== turn) return;
    await play(k, b, t, 2.1);
    if (page === 'echo' && t === turn && prefs.guide) await play(5, null, t);
    return;
  }
  if (page === 'story' && ['read', 'replay', 'choose', 'undo', 'stopStory'].includes(a))
    return storyAction(a, k, t);
});
document.addEventListener('input', ({ target: x }) => {
  if (x.id === 'tempo') {
    for (const s of band.values()) s.playbackRate.value = Number(x.value);
  }
  if (x.id === 'volume' && !childPlay()) {
    prefs[x.id] = Number(x.value);
    if (ctx) unlock();
    save();
  }
});
document.addEventListener('change', ({ target: x }) => {
  if (childPlay()) return;
  if (x.id === 'phrase') {
    stop();
    promptLine = Number(x.value);
  }
  if (x.id === 'stage') {
    child().stage = x.value;
    $('#levels').innerHTML = levelGuide();
    save();
  }
  if (x.dataset.pref) {
    prefs[x.dataset.pref] = x.checked;
    save();
    document.body.classList.toggle('calm', activityQuiet());
  }
});
route();
resumeInvitation();
