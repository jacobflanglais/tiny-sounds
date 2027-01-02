'use strict';
// Each page has a narrated passage, then two picture choices. Keep the actual trail for replay.
const paths = {
  16: [
    [17, 'duck', 'By the pond'],
    [18, 'cow', 'In the barn'],
  ],
  17: [
    [19, 'duck', 'Ask Duck to dive'],
    [20, 'pig', 'Wade with Pig'],
  ],
  18: [
    [21, 'horse', 'Reach with Horse'],
    [22, 'sheep', 'Climb with Sheep'],
  ],
  19: [
    [24, 'bird', 'Follow the chirping'],
    [25, 'puppy', 'Follow Puppy'],
  ],
};
const choices = (id) => paths[id] || (id >= 20 && id <= 22 ? paths[19] : []);
const passage = (id) => (id >= 19 && id <= 22 ? [id, 23] : id >= 24 ? [id, 26] : [id]);
function redHat(found = false) {
  const red = '#cf4932';
  return svg(
    oval(80, 127, 65, 8, '#365a371c') +
      path('M31 103Q33 39 77 37Q129 33 129 103Z', red) +
      path('M31 83Q80 94 128 83L129 99Q80 110 31 99Z', '#ffb94a') +
      oval(80, 105, 74, 14, '#af342d') +
      (found
        ? oval(80, 103, 57, 9, '#732923') +
          many(3, (i) => {
            const x = 44 + 36 * i,
              y = 89 - (i % 2) * 12;
            return (
              oval(x, y, 18, 19, '#ffd45f') +
              oval(x - 7, y - 4, 2, 3, ink) +
              oval(x + 7, y - 4, 2, 3, ink) +
              path('M' + (x - 5) + ' ' + y + 'l5 7 5 -7', '#dc742b')
            );
          })
        : ''),
  );
}
let wholeStory = false;
// Both bundled narrators pause at these boundaries. Omit questions and the repeated “A feather!”.
const excerpts = {
  16: { end: 30.1 },
  17: { end: 37.16 },
  18: { end: 41.92 },
  23: { start: 70.05, end: 71.93 },
};
function recap() {
  return [16, ...story].map((id, i) => ({
    id,
    label: i ? choices(i === 1 ? 16 : story[i - 2]).find(([to]) => to === id)[2] : 'Pip loses his hat',
    parts: passage(id).map((n) => ({
      n,
      excerpt: excerpts[n],
      text: excerpts[n] ? lines[n].replace(/ [^.!?]+\?$/, '').replace(/^A feather! /, '') : lines[n],
    })),
  }));
}
function storyPicture(id) {
  return id === 16 || id >= 24
    ? redHat(id >= 24)
    : animal(['duck', 'cow', 'duck', 'pig', 'horse', 'sheep'][id - 17]);
}
function fullPage() {
  const content = recap()
    .map(({ id, label, parts }) => {
      const art =
        id >= 24
          ? '<span class="scene-icon" aria-hidden="true">' + (id === 24 ? '🌳' : '🐶') + '</span>'
          : storyPicture(id);
      return (
        '<section class="chapter">' +
        art +
        '<div><small>' +
        label +
        '</small><p class="passage">' +
        parts.map((part) => part.text).join(' ') +
        '</p></div></section>'
      );
    })
    .join('');
  return (
    gameHead('Pip and the missing hat') +
    '<article class="panel stack"><div class="bar playback">' +
    btn('replay', icon('play') + 'Play story', 'primary', 'id="whole-control"') +
    btn('again', 'Start over') +
    '</div>' +
    content +
    '</article>'
  );
}
async function replayStory(t) {
  wholeStory = true;
  render();
  window.scrollTo(0, 0);
  const control = $('#whole-control');
  control.dataset.do = 'stopStory';
  control.innerHTML = icon('stop') + 'Stop story';
  const chapters = recap();
  for (const [pos, chapter] of chapters.entries()) {
    if (t !== turn) return;
    const section = document.querySelectorAll('.chapter')[pos];
    section.classList.add('reading');
    if (pos > 0 && section.getBoundingClientRect().bottom > innerHeight - 95)
      section.scrollIntoView({ block: 'center' });
    for (const { n, excerpt } of chapter.parts) {
      if (t !== turn) return;
      if (!(await play(n, null, t, 8, prefs.voice, excerpt))) {
        if (t === turn) stopStory();
        return;
      }
    }
    section.classList.remove('reading');
  }
  if (t === turn) stopStory();
}
function stopStory() {
  const control = $('#whole-control');
  if (!control) return;
  control.dataset.do = 'replay';
  control.innerHTML = icon('play') + 'Play story';
  $('.reading')?.classList.remove('reading');
}
function storyPage() {
  if (wholeStory) return fullPage();
  const id = story.at(-1) || 16;
  const options = choices(id);
  const paragraph = passage(id)
    .map((n) => lines[n])
    .join(' ');
  const pic = storyPicture(id);
  return (
    gameHead('Pip and the missing hat') +
    '<section class="panel stack"><div class="bar"><small>Page ' +
    (story.length + 1) +
    ' of 4</small>' +
    btn('read', icon('volume') + 'Listen', 'primary') +
    '</div><div class="picture">' +
    pic +
    '</div><p class="passage" aria-live="polite">' +
    paragraph +
    '</p>' +
    (options.length
      ? '<div class="branches">' +
        options
          .map(([to, key, label], i) =>
            btn(
              'choose:' + to,
              (key === 'bird' ? redHat(true) : animal(key)) + label,
              'tile',
              'style="background:' + paper[i + 1] + '"',
            ),
          )
          .join('') +
        '</div>'
      : btn('replay', icon('repeat') + 'Hear your whole adventure', 'primary')) +
    '<div class="bar">' +
    (story.length ? btn('undo', 'Go back') + btn('again', 'Start over') : '') +
    '</div></section>'
  );
}
async function narrate(id, t) {
  for (const n of passage(id)) {
    if (t !== turn || !(await play(n, null, t, 8))) return false;
  }
  return true;
}
async function storyAction(action, k, t) {
  if (action === 'replay') return replayStory(t);
  if (action === 'stopStory') return stopStory();
  if (action === 'undo') story.pop();
  if (action === 'choose') {
    const choice = choices(story.at(-1) || 16).find(([dest]) => dest === Number(k));
    if (!choice) return;
    story.push(choice[0]);
    if (story.length === 3) discover('story');
  }
  render();
  const id = story.at(-1) || 16;
  if (action === 'read' || prefs.guide) {
    $('.picture').classList.add('playing');
    await narrate(id, t);
    if (t === turn) $('.picture')?.classList.remove('playing');
  }
}
