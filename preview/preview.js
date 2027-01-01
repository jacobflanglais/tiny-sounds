'use strict';
const $ = (s) => document.querySelector(s),
  main = $('main'),
  dialog = $('dialog');
const icons = {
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
  speed: 1,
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
function unlock() {
  if (!ctx) {
    ctx = new AudioContext();
    output = ctx.createGain();
    output.connect(ctx.destination);
  }
  output.gain.value = prefs.mute ? 0 : Math.min(0.75, prefs.volume) * (page === 'bed' ? 0.38 : 1);
  if (ctx.state === 'suspended') ctx.resume().catch(() => toast('Tap again to start sound.'));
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
const points = [0, 4.4, 6.9, 9.35, 11.9, 15.4, 17.9, 20.4, 25.4, 29.95, 31.88, 33.9, 35.95, 38, 39.98, 42];
const lines = [
  "Welcome to the farm! Who's hiding in the grass?",
  'Can you find the cow?',
  'You found it!',
  "Let's listen again.",
  "Watch me. Now it's your turn.",
  'Can you make that sound?',
  "Who's speaking?",
  "The sun is setting. Let's tuck our friends in.",
  'Goodnight, little friends. Sweet dreams.',
  'Cow.',
  'Duck.',
  'Sheep.',
  'Pig.',
  'Horse.',
  'Puppy.',
];
async function buffer(key) {
  if (typeof key !== 'string') return key;
  if (!buffers.has(key)) {
    const src = DEMO_SOUNDS[key] ? 'data:audio/mpeg;base64,' + DEMO_SOUNDS[key] : 'voice/' + key + '.mp3';
    buffers.set(
      key,
      fetch(src)
        .then((r) => {
          if (!r.ok) throw Error();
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
async function play(key, button = null, token = turn, limit = 3.5, voice = prefs.voice) {
  const spoken = typeof key === 'number';
  const own = spoken && prefs.prefer && clips.find((c) => c.line === key);
  try {
    const b = await buffer(own ? own.audio : spoken ? voice : key);
    if (token !== turn) return false;
    const s = ctx.createBufferSource(),
      gain = ctx.createGain();
    s.buffer = b;
    const start = spoken && !own ? points[key] : 0;
    const dur = spoken && !own ? points[key + 1] - start : Math.min(limit, b.duration);
    const speed = spoken && !own ? prefs.speed : 1;
    s.playbackRate.value = speed;
    const now = ctx.currentTime,
      end = now + dur / speed;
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
let activeMember = 0,
  clips = [],
  story = [],
  requestList = [],
  promptLine = 0,
  recording = null,
  disposal = 0;
const members = ['Me', 'Taylor', 'Grandma'];
const tabs = {
  farm: 'Play',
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
  find: ['Find a Friend', 'Listen for a sound or a name.', 'duck'],
  copy: ['Copy the Pattern', 'Watch a sequence and tap it back.', 'listen'],
  words: ['First Words', 'Hear a name and try saying it.', 'sheep'],
  band: ['Build a Band', 'Layer instruments and keep a beat.', 'music'],
  story: ['Story Adventures', 'Choose the next sound in your tale.', 'story'],
  board: ['Sound Board', 'Compare drawings and emoji.', 'puppy'],
};
const tiles = (list, action = 'tile') =>
  '<div class="grid">' +
  list
    .map((k) =>
      btn(
        action + ':' + k,
        (prefs.style === 'Art'
          ? animal(k)
          : '<span class="emoji">' + emoji[friends.indexOf(k)] + '</span>') + cap(k),
        'tile',
        'style="background:' + paper[friends.indexOf(k)] + '"',
      ),
    )
    .join('') +
  '</div>';
const progress = (set) =>
  '<div class="progress" aria-label="' +
  set.size +
  ' of 6"><span class="' +
  friends
    .map((k) => (set.has(k) ? 'found' : '') + '">' + animal(k, set === asleep && set.has(k)) + '</span>')
    .join('<span class="') +
  '</div>';
function discover(key) {
  const c = child();
  c.events[key] = (c.events[key] || 0) + 1;
  if (prefs.rewards && !c.garden.includes(key)) c.garden.push(key);
  save();
}
function tools() {
  $('.tools').innerHTML =
    circle('sound', prefs.mute ? 'mute' : 'volume', prefs.mute ? 'Turn on sound' : 'Mute sound') +
    circle('voices', 'mic', 'Try narrators');
}
function scene(bed) {
  const set = bed ? asleep : seen;
  return (
    heading(
      bed ? 'Bedtime' : 'Sound Safari',
      bed ? 'Goodnight Friends' : 'The little farm',
      bed ? 'Tap each friend to tuck them in.' : 'Tap an animal to hear its sound.',
    ) +
    '<div class="scene ' +
    (bed ? 'night' : '') +
    '" style="--dusk:' +
    (bed ? asleep.size * 0.045 : 0) +
    '">' +
    farm(bed) +
    friends
      .map((k) =>
        btn(
          'animal:' + k,
          animal(k, bed && set.has(k)),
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
function gardenPage() {
  const all = child().garden;
  return (
    heading(
      'Explorer ' + (prefs.child + 1),
      'Sound Garden',
      prefs.rewards
        ? all.length
          ? 'Each new discovery plants a flower. Your garden never wilts.'
          : 'Meet an animal on the farm to grow your first flower.'
        : 'Growing is paused in Settings. Your flowers are safe.',
    ) +
    '<div class="scene">' +
    farm(false, true) +
    all
      .map((k, i) =>
        btn(
          'bloom:' + k,
          svg(
            flower(30, 25, ['#ff7f70', '#ffcf45', '#fffceb', '#fca3c4', '#e2bcff'][i % 5], 1.45),
            '0 0 60 70',
          ),
          'sprout',
          'aria-label="Revisit ' +
            k +
            '" style="left:' +
            (14 + (i % 4) * 24) +
            '%;top:' +
            (48 + Math.floor(i / 4) * 19) +
            '%"',
        ),
      )
      .join('') +
    '</div><div class="tray"><h3>' +
    all.length +
    ' flower' +
    (all.length === 1 ? '' : 's') +
    '</h3>' +
    btn('go:farm', 'Visit farm', 'primary push') +
    '</div>'
  );
}
function menu() {
  return (
    heading('Try a little of each', 'Activities', 'Choose an activity. You can switch at any time.') +
    '<div class="grid">' +
    Object.entries(activities)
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
const stages = ['Discover', 'Explore', 'Learn', 'Create'];
function game() {
  const n = stages.indexOf(child().stage),
    list = friends.slice(0, [2, 2, 4, 6][n]);
  if (page === 'board')
    return (
      gameHead(
        'Tap to play. Tap again to stop.',
        seg('style', { Art: 'Illustrations', Emoji: 'Emoji' }, prefs.style),
      ) + tiles(friends)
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
  if (page === 'story')
    return (
      gameHead('Choose who comes next. Play back your six-sound story together.') +
      '<div class="panel stack"><h3 id="line">Something stirred behind the barn. Who was there?</h3><div class="row" id="tale"></div><div class="row">' +
      btn('replay', icon('play') + 'Play story', 'primary') +
      btn('undo', 'Undo') +
      btn('again', 'Reset') +
      '</div></div><br>' +
      tiles(friends)
    );
  if (page === 'who') {
    const voices = clips.filter((c) => c.line === null);
    const people = [...new Set(voices.map((c) => c.author))];
    return (
      gameHead('Listen, then choose the person you heard.') +
      (people.length < 2
        ? '<div class="panel stack"><h3>Two familiar voices</h3><p>In Family, record a message for two different people. You can pass the phone between turns.</p>' +
          btn('go:family', 'Record together', 'primary') +
          '</div>'
        : challenge() +
          '<div class="grid">' +
          people.map((i) => btn('guess:' + i, members[i], 'tile')).join('') +
          '</div>')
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
    tiles(list, 'guess')
  );
}
const challenge = () =>
  '<div class="panel bar"><h3 id="instruction" aria-live="polite">Ready to listen?</h3>' +
  btn('round', icon('play') + 'Start', 'primary', 'id="round"') +
  '</div><br>';
const joinEcho = () =>
  '<div class="tray">' +
  btn('imitate', icon('mic') + 'Try my voice', 'primary') +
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
          (v === 'willow' ? 'Gentle & soft' : 'Bright & playful') +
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
    '<label>Narration speed<input type="range" id="speed" min=".8" max="1.15" step=".05" value="' +
    prefs.speed +
    '"></label>' +
    btn('own', icon('mic') + 'Record this phrase') +
    '<p class="note">Family takes stay in this tab until reload. Choose a family member in Family before recording.</p></div>'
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
function settings() {
  const events = child().events;
  return (
    heading('Grown-ups', 'Settings', 'This preview has its own local settings.') +
    '<div class="stack"><div class="panel stack"><div class="bar"><h3>Child profile</h3>' +
    seg('child', { 0: 'Explorer 1', 1: 'Explorer 2' }, String(prefs.child)) +
    '</div><label class="bar">Matching level<select id="stage">' +
    stages
      .map((s) => '<option ' + (child().stage === s ? 'selected' : '') + '>' + s + '</option>')
      .join('') +
    '</select></label><p>Discover and Explore start with two choices. Learn adds four, Create offers six. You can change this at any time.</p></div>' +
    '<div class="panel stack"><div class="bar"><h3>Narrator · ' +
    cap(prefs.voice) +
    '</h3>' +
    btn('voices', 'Compare voices') +
    '</div><label>Volume limit<input id="volume" type="range" min=".1" max=".75" step=".05" value="' +
    prefs.volume +
    '"></label>' +
    toggle('prefer', 'Prefer family phrases') +
    toggle('guide', 'Spoken guidance') +
    toggle('cheer', 'Spoken encouragement') +
    toggle('quiet', 'Reduce motion') +
    toggle('rewards', 'Grow a garden') +
    '</div>' +
    '<div class="panel"><h3>Play insights · Explorer ' +
    (prefs.child + 1) +
    '</h3><p>' +
    friends.filter((k) => events[k]).length +
    ' of 6 animals explored. ' +
    (Object.keys(events).length
      ? 'Most revisited · ' + cap(Object.keys(events).sort((a, b) => events[b] - events[a])[0])
      : 'Try the farm to begin.') +
    '</p></div>' +
    '<details><summary>What’s coming first?</summary><p>First test · Farm, natural narration, simpler matching and clearer guidance.</p><p>Next · Family voices, Echo Echo, Garden and bedtime, based on feedback. Keep family access and accessibility in the core.</p><p>Later · Try more worlds, expanded stories and instrument packs before considering paid extras.</p></details>' +
    '<details><summary>Preview privacy & credits</summary><p>This is a separate web prototype with no sign-in. Settings and discoveries stay in this browser. Recordings live in memory until you delete them, close or reload. No audio goes to a voice provider. <a href="../SOUND-CREDITS.md">Sound credits</a></p></details>' +
    btn('feedback', 'Save my feedback') +
    '</div>'
  );
}
function familyPage() {
  return (
    heading('Grown-ups', 'Family collections', 'Try different member roles on one device.') +
    '<div class="stack"><div class="panel stack"><div class="bar"><h3>Acting as</h3>' +
    seg('member', members, String(activeMember)) +
    '</div><p>This is a role preview. Everyone can listen. Each person can add and remove their own takes. Nothing syncs or sends invitations here.</p><div class="row">' +
    btn('add', icon('mic') + 'New message', 'primary') +
    btn('ask', 'Request a sound') +
    '</div></div>' +
    requestList
      .map(
        (r, i) =>
          '<div class="panel bar"><div><h3>' +
          members[r.from] +
          ' asked ' +
          members[r.to] +
          '</h3><p>' +
          escapeText(r.note) +
          '</p></div>' +
          (r.to === activeMember ? btn('reply:' + i, 'Reply') : '') +
          '</div>',
      )
      .join('') +
    members
      .map(
        (person, i) =>
          '<div class="panel stack"><h3>' +
          person +
          (i === activeMember ? ' · You' : '') +
          '</h3>' +
          (clips
            .map((c, j) =>
              c.author !== i
                ? ''
                : '<div class="row">' +
                  circle('take:' + j, 'play', 'Play ' + person) +
                  '<span>' +
                  escapeText(c.title) +
                  '</span>' +
                  (i === activeMember ? btn('remove:' + j, 'Remove', 'push') : '') +
                  '</div>',
            )
            .join('') || '<p>No takes yet.</p>') +
          '</div>',
      )
      .join('') +
    btn('go:who', 'Try Who’s That?') +
    '<p>Reloading clears all messages, requests and family phrases.</p></div>'
  );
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
  document.body.classList.toggle('calm', prefs.quiet);
  tools();
  const active = page in tabs ? page : 'games';
  $('nav').innerHTML = Object.entries(tabs)
    .map(
      ([k, name]) =>
        '<a href="#' +
        k +
        '" ' +
        (active === k ? 'aria-current="page"' : '') +
        '>' +
        icon(k) +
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
  if ($('.scene')) fitScene.observe($('.scene'));
}
function route() {
  close();
  page = location.hash.slice(1);
  if (!Object.hasOwn(activities, page) && !Object.hasOwn(tabs, page)) page = 'farm';
  sequence = [];
  busy = false;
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
    if (page === 'band') render();
  }
});
window.addEventListener('pagehide', () => {
  clean();
  clips = [];
  requestList = [];
});
async function startRound(repeat = false) {
  stop();
  const t = turn;
  busy = true;
  const who = page === 'who',
    copy = page === 'copy',
    n = stages.indexOf(child().stage);
  const pool = who
    ? [...new Set(clips.filter((c) => c.line === null).map((c) => String(c.author)))]
    : friends.slice(0, [2, 2, 4, 6][n]);
  const pick = () => pool[Math.floor(Math.random() * pool.length)];
  if (!repeat || !sequence.length) {
    const last = sequence[0];
    sequence = Array.from(
      { length: copy ? Math.min(1 + Math.floor(round / 2), [1, 2, 3, 4][n]) : 1 },
      pick,
    );
    if (sequence[0] === last) sequence[0] = pool[(pool.indexOf(last) + 1) % pool.length];
    misses = 0;
  }
  step = 0;
  const label = $('#instruction'),
    roundBtn = $('#round');
  roundBtn.textContent = 'Repeat';
  document.querySelectorAll('.hint').forEach((b) => b.classList.remove('hint'));
  label.textContent = copy ? 'Watch the friends…' : 'Listen…';
  if (copy && prefs.guide) {
    await playSlice(12, 13.5, t);
  }
  for (const k of sequence) {
    if (t !== turn) return;
    const key = who
      ? clips.find((c) => String(c.author) === k && c.line === null).audio
      : copy || mode === 'sound'
        ? k
        : 9 + friends.indexOf(k);
    const tile = document.querySelector('[data-do="guess:' + k + '"]');
    if (copy) tile.classList.add('hint');
    await play(key, null, t, who ? 5 : 1.55);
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
  if (copy && prefs.guide) await playSlice(13.5, 15.4, t);
  if (t !== turn) return;
  if (misses >= 2) document.querySelector('[data-do="guess:' + sequence[0] + '"]').classList.add('hint');
  busy = false;
}
async function playSlice(start, end, t) {
  const b = await buffer(prefs.voice);
  if (t !== turn) return;
  const clip = ctx.createBuffer(1, Math.floor((end - start) * b.sampleRate), b.sampleRate);
  clip.copyToChannel(
    b.getChannelData(0).subarray(Math.floor(start * b.sampleRate), Math.floor(end * b.sampleRate)),
    0,
  );
  await play(clip, null, t);
}
async function guess(k, button) {
  if (busy) return;
  if (!sequence.length) return startRound();
  const t = turn;
  busy = true;
  if (sequence[step] !== k) {
    misses++;
    $('#instruction').textContent = 'Let’s listen again';
    if (prefs.guide) await play(3, null, t);
    else await delay(600);
    if (t === turn) startRound(true);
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
  $('#instruction').textContent = ['You found it!', 'You did it!', 'Nicely done!'][(round - 1) % 3];
  $('#round').textContent = 'Next';
  sequence = [];
  if (prefs.cheer) await play(2, button, t);
  else await delay(500);
  if (t === turn) busy = false;
}
async function getTake(type, index) {
  if (type !== 'imitate' && clips.length >= 24) {
    toast('Remove a take before adding another.');
    return;
  }
  stop();
  const ticket = ++disposal;
  const phrase = type === 'own' ? lines[promptLine] : type === 'reply' ? requestList[index].note : '';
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
      if (rec?.state === 'recording') rec.stop();
      release();
      recording = null;
    },
  };
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { noiseSuppression: true, echoCancellation: true },
    });
    if (!current()) {
      release();
      return;
    }
    const input = ctx.createMediaStreamSource(stream),
      meter = ctx.createAnalyser();
    meter.fftSize = 1024;
    input.connect(meter);
    const data = new Float32Array(meter.fftSize),
      chunks = [];
    rec = new MediaRecorder(stream);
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
    button.onclick = () => {
      unlock();
      if (rec.state === 'recording') {
        rec.stop();
        return;
      }
      rec.start();
      button.className = 'live';
      button.innerHTML = icon('stop') + 'Stop recording';
      $('#recStatus').textContent = 'Listening…';
      const draw = () => {
        meter.getFloatTimeDomainData(data);
        const rms = Math.sqrt(data.reduce((s, v) => s + v * v, 0) / data.length);
        if (!prefs.quiet && !matchMedia('(prefers-reduced-motion: reduce)').matches)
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
      input.disconnect();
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
          '<div class="stack"><input type="text" maxlength="38" aria-label="Take name"><div class="row">' +
          btn('audition', 'Listen') +
          btn('keep', 'Keep in tab', 'primary') +
          '</div></div>';
        const field = $('#captureArea input');
        field.value = phrase || 'Hello from ' + members[activeMember];
        $('[data-do="audition"]').onclick = () => {
          unlock();
          stop();
          play(audio, null, turn, 8);
        };
        $('[data-do="keep"]').onclick = () => {
          if (!current()) return;
          clips.unshift({
            author: activeMember,
            title: field.value.trim() || 'Message',
            line: type === 'own' ? promptLine : null,
            audio,
          });
          if (type === 'reply') requestList.splice(index, 1);
          close();
          render();
          toast('Saved in this tab');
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
    const sound = await buffer(k);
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
  if (a === 'close') return close();
  if (a === 'go') return navigate(k);
  if (a === 'sound') {
    prefs.mute = !prefs.mute;
    save();
    tools();
    if (ctx) unlock();
    return;
  }
  if (a === 'again') {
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
    busy = false;
    if ($('#round')) {
      sequence = [];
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
  if (a === 'member') {
    stop();
    activeMember = Number(k);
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
  if (a === 'remove' && clips[k]?.author === activeMember)
    return show(
      'Remove this take?',
      '<div class="stack"><p>' +
        escapeText(clips[k].title) +
        '</p>' +
        btn('confirm:' + k, 'Remove my take', 'primary') +
        '</div>',
    );
  if (a === 'confirm' && clips[k]?.author === activeMember) {
    clips.splice(Number(k), 1);
    close();
    render();
    return;
  }
  if (a === 'ask')
    return show(
      'Request a sound',
      '<div class="stack"><p>Pass the device to the recipient to try replying.</p><select id="person" aria-label="Recipient">' +
        members
          .map((m, i) => (i !== activeMember ? '<option value="' + i + '">' + m + '</option>' : ''))
          .join('') +
        '</select><input type="text" id="request" maxlength="38" aria-label="Request" value="Say goodnight">' +
        btn('send', 'Add request', 'primary') +
        '</div>',
    );
  if (a === 'send') {
    requestList.push({
      from: activeMember,
      to: Number($('#person').value),
      note: $('#request').value.trim() || 'Say hello',
    });
    close();
    render();
    return;
  }
  unlock();
  if (['own', 'reply', 'add', 'imitate'].includes(a)) return getTake(a, k);
  if (a === 'loop') return loop(k, b);
  if (a === 'silence') return stopBand();
  if (a === 'round') return startRound(sequence.length > 0);
  if (a === 'guess') return guess(k, b);
  const wasPlaying = b.classList.contains('playing');
  stop();
  const t = turn;
  if (a === 'take') return wasPlaying ? null : play(clips[k].audio, b, t, 8);
  if (a === 'sample') {
    if (wasPlaying) return;
    if (prefs.mute) {
      prefs.mute = false;
      save();
      tools();
      unlock();
    }
    const prefer = prefs.prefer;
    prefs.prefer = false;
    const playing = play(promptLine, b, t, 6, k);
    prefs.prefer = prefer;
    b.innerHTML = icon('stop');
    await playing;
    if (!b.classList.contains('playing')) b.innerHTML = icon('play');
    return;
  }
  if (a === 'intro') return wasPlaying ? null : play(page === 'bed' ? 7 : 0, b, t, 6);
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
  if (a === 'bloom') return navigate(friends.includes(k) ? 'farm' : k);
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
  if (page === 'story') {
    if (a === 'replay') {
      if (!story.length) return toast('Pick a friend first.');
      if (prefs.guide) await play(0, null, t, 5);
      for (const f of story) {
        if (t !== turn) return;
        await play(f, $('[data-do="tile:' + f + '"]'), t, 1.5);
      }
      if (t === turn) discover('story');
      return;
    }
    if (a === 'undo') story.pop();
    else if (a === 'tile') {
      if (story.length >= 6) return toast('Play your story or undo a turn.');
      story.push(k);
      play(k, b, t, 1.3);
    }
    $('#tale').innerHTML = story.map((f) => '<div class="mini">' + animal(f) + '</div>').join('');
    $('#line').textContent =
      story.length === 6
        ? 'Everyone came home. Play your story!'
        : story.length
          ? {
              cow: 'The cow led everyone to a haystack. Who peeked out?',
              duck: 'The duck splashed into the pond. Who jumped in too?',
              sheep: 'The sheep found a soft patch of grass. Who curled up beside her?',
              pig: 'The pig rolled into a puddle. Who got muddy too?',
              horse: 'The horse trotted down the lane. Who came running?',
              puppy: 'The puppy chased a butterfly. Who caught up?',
            }[story.at(-1)]
          : 'Something stirred behind the barn. Who was there?';
  }
});
document.addEventListener('input', ({ target: x }) => {
  if (x.id === 'tempo') {
    for (const s of band.values()) s.playbackRate.value = Number(x.value);
  }
  if (['speed', 'volume'].includes(x.id)) {
    prefs[x.id] = Number(x.value);
    if (ctx) unlock();
    save();
  }
});
document.addEventListener('change', ({ target: x }) => {
  if (x.id === 'phrase') {
    stop();
    promptLine = Number(x.value);
  }
  if (x.id === 'stage') {
    child().stage = x.value;
    save();
  }
  if (x.dataset.pref) {
    prefs[x.dataset.pref] = x.checked;
    save();
    document.body.classList.toggle('calm', prefs.quiet);
  }
});
route();
