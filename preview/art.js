'use strict';
// Original paper-cut animals. The same drawing is used in the landscape, board and games.
const friends = ['cow', 'duck', 'sheep', 'pig', 'horse', 'puppy'];
const emoji = ['🐮', '🦆', '🐑', '🐷', '🐴', '🐶'];
const paper = ['#ffedc1', '#d5edf4', '#dce9cd', '#ffddd3', '#f7e1bd', '#e4dcf1'];
function svg(body, view = '0 0 160 154') {
  return '<svg aria-hidden="true" focusable="false" viewBox="' + view + '">' + body + '</svg>';
}
const oval = (x, y, rx, ry, c) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${c}"/>`;
const path = (d, c, stroke = 'none', w = 0) =>
  `<path d="${d}" fill="${c}" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const line = (d, c = '#433429', w = 3) => path(d, 'none', c, w);
const both = (s) => s + '<g transform="translate(160 0) scale(-1 1)">' + s + '</g>';
const many = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
const ink = '#35302a',
  white = '#fff9e7',
  rose = '#f58e80';
function animal(key, sleep = false) {
  const i = friends.indexOf(key),
    fur = [white, '#ffd452', '#fff5d5', '#ffaca0', '#bb653f', '#f7c372'][i];
  const feet = both(path('M46 122 l2 16 q5 9 16 1 l1 -17', i === 1 ? '#f99431' : ink));
  const body =
    oval(80, 111, 41, 26, fur) +
    oval(80, 121, 24, 15, ['#eadbc2', '#fff0a1', white, '#ffd2bf', '#f1935c', '#ffedc5'][i]);
  const eye = (x, y) =>
    sleep
      ? line(`M${x - 7} ${y}q7 9 14 0`, ink, 3.8)
      : oval(x, y, 5.5, 7, ink) + oval(x - 1.5, y - 2.5, 1.6, 2, 'white');
  const smile = line('M73 92q7 7 14 0');
  const face = (x = 55, y = 68) => both(eye(x, y) + oval(x - 6, y + 13, 8, 4.5, rose));
  const nose = (c) => oval(80, 88, 32, 19, c) + both(oval(66, 86, 3.5, 4.8, '#9e5549')) + smile;
  const ear = both(
    path('M51 45 Q-1 19 12 50 Q28 76 50 57', fur) + path('M39 47Q9 33 22 50Q31 60 39 54', rose),
  );
  let head,
    arms = '';
  switch (key) {
    case 'cow':
      head =
        ear +
        both(path('M44 38Q24 33 39 7Q42 3 44 11L57 27', '#ffbc51')) +
        path('M80 20Q122 18 130 56Q144 106 80 109Q16 106 30 56Q38 18 80 20', white) +
        path(
          'M30 58Q36 19 80 20Q83 42 63 45Q42 44 42 62Q31 82 30 58M130 56Q125 36 108 28Q91 58 119 61L131 66',
          '#55443b',
        ) +
        face(54, 63) +
        nose('#ffb9aa') +
        path('M60 108 Q83 117 100 108 L99 117 Q78 125 61 117', '#cb5034') +
        oval(80, 121, 8, 8, '#ef9f25') +
        line('M74 123h12', '#9c5225', 2);
      break;
    case 'duck':
      head =
        path('M68 34Q44 0 73 17Q84 -1 85 24Q114 9 92 37', fur) +
        oval(80, 66, 48, 44, fur) +
        face(56, 62) +
        path('M51 82Q80 61 109 82Q113 93 81 98Q48 93 51 82', '#ff9223') +
        line('M57 86Q80 91 103 86', '#c25a1e', 2);
      arms = both(path('M45 100Q4 88 24 114Q40 131 55 110', '#f5b728'));
      break;
    case 'sheep':
      head =
        many(11, (n) => oval(80 + 37 * Math.sin(n * 0.571), 67 + 34 * Math.cos(n * 0.571), 20, 20, white)) +
        both(oval(35, 69, 19, 12, '#644f49')) +
        oval(80, 75, 40, 35, '#937167') +
        both(eye(61, 72) + oval(56, 85, 6, 4, rose)) +
        path('M74 85q6 -4 12 0q-6 10 -12 0', ink) +
        smile +
        many(4, (n) => oval(57 + n * 15, 43 - (n % 2) * 5, 15, 15, white));
      break;
    case 'pig':
      head =
        both(path('M35 57Q17 4 38 15L69 38', fur) + path('M36 43Q23 11 49 31', '#dd645e')) +
        oval(80, 67, 53, 44, fur) +
        face(55, 63) +
        oval(80, 83, 22, 13, '#ed756f') +
        both(oval(72, 83, 3, 5, '#943d3a')) +
        line('M74 100q6 5 12 0');
      break;
    case 'horse':
      head =
        both(path('M35 43Q25 -20 59 25L62 45', fur) + path('M42 38Q28 1 54 30', '#733724')) +
        oval(80, 65, 46, 49, fur) +
        path('M67 31L81 84L94 24', white) +
        path('M40 39Q55 0 104 14Q116 16 99 29Q97 43 56 49L61 38Z', '#633529') +
        face(55, 64) +
        nose('#fdd19e');
      break;
    case 'puppy':
      head =
        oval(80, 66, 51, 46, fur) +
        both(path('M50 26Q1 24 12 79Q17 93 28 82Q48 69 50 26', '#994e33')) +
        path('M74 21Q85 18 88 26L98 85H66Z', white) +
        face(55, 64) +
        oval(80, 86, 25, 20, white) +
        path('M71 90Q80 127 89 90', rose) +
        path('M70 79Q80 74 90 79Q80 96 70 79', ink) +
        line('M69 90Q74 97 80 89Q86 97 91 90');
      break;
  }
  return svg(oval(80, 140, 57, 8, '#33481230') + feet + body + arms + '<g class="head">' + head + '</g>');
}
const flower = (x, y, c, s = 1) =>
  `<g transform="translate(${x} ${y}) scale(${s})">${line('M0 0v28m0 -6l-8 -6m8 9l7 -8', '#528147', 3)}${many(6, (n) => oval(7 * Math.sin(n * 1.047), 7 * Math.cos(n * 1.047), 5, 5, c))}${oval(0, 0, 5, 5, '#ffbd2f')}</g>`;
function farm(night = false, garden = false) {
  const tree = (x, y, s) =>
    `<g transform="translate(${x} ${y}) scale(${s})">${path('M-7 0l3 -91 9 8 4 83', '#885e3a')}${oval(0, -107, 52, 62, '#609348')}${oval(-34, -87, 36, 36, '#659e4a')}${oval(38, -94, 35, 43, '#679446')}${oval(-14, -126, 41, 43, '#86b54d')}${many(9, (i) => oval(((i * 17) % 85) - 42, -((i * 39) % 68) - 77, 5, 6, i % 2 ? '#ff9859' : '#d95a3a'))}</g>`;
  const barn =
    path('M351 221V145L399 84L451 143V221Z', '#c95234') +
    path('M451 143H534V221H451Z', '#af4432') +
    many(7, (i) => line('M' + (458 + i * 11) + ' 151v68', '#913f32', 2)) +
    path('M399 84H486L539 144H451Z', '#3c635c') +
    line('M346 145L399 82L454 145H539', '#fff1ce', 7) +
    path('M376 220V163H426V220', '#853936', white, 5) +
    line('M377 163L426 219M426 163L377 219', white, 4) +
    path('M390 141v-19h18v19Z', '#492e31', white, 4) +
    path('M476 187v-24h31v24Z', '#542e29', white, 4);
  const cloud = (x, y) =>
    `<g transform="translate(${x} ${y})">${path('M0 0 Q-9 -17 16 -18Q32 -61 67 -26Q94 -32 96 -12Q118 0 86 0Z', '#ffffffbd')}</g>`;
  return svg(
    `<defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="${night ? '#2e3559' : '#99d8e8'}"/><stop offset="1" stop-color="${night ? '#d59385' : '#fff5c9'}"/></linearGradient></defs>` +
      path('M0 0H900V360H0Z', 'url(#sky)') +
      (night
        ? many(32, (i) => oval((i * 137) % 898, (i * 43) % 154, 2, 2, '#fffbd3')) +
          oval(596, 64, 34, 34, white) +
          oval(610, 51, 32, 32, '#545078')
        : cloud(180, 64) +
          cloud(663, 88) +
          cloud(493, 51) +
          many(
            12,
            (i) => `<g transform="rotate(${i * 30} 304 97)">${line('M304 44v9', '#ffde73', 5)}</g>`,
          ) +
          oval(304, 97, 35, 35, '#ffcf55') +
          bothSun()) +
      '<g class="land">' +
      path('M0 150Q111 75 257 149Q405 209 546 147Q732 60 900 150V332H0', '#9bbc65') +
      path('M0 122Q128 142 346 215Q606 108 900 167V332H0', '#bed767') +
      (garden ? '' : barn) +
      tree(208, 218, 0.74) +
      tree(140, 237, 1.21) +
      tree(594, 210, 0.51) +
      tree(720, 230, 0.95) +
      tree(789, 236, 1.35) +
      many(
        2,
        (i) =>
          `<g transform="translate(${i ? 491 : 120} 200)">${line('M0 9H245M0 24H245', '#fff1c6', 8)}${many(7, (n) => line('M' + n * 40 + ' 0v38', '#fff6d9', 10))}</g>`,
      ) +
      path('M0 198 Q300 255 533 215 Q757 190 900 224 V620H0', '#abd365') +
      path('M0 306Q244 212 514 295T900 273V620H0', '#91c25d') +
      path('M0 450Q190 295 440 393T900 333V620H0', '#a8d465') +
      path('M0 502Q238 411 512 493T900 416V620H0', '#88b954') +
      (garden
        ? ''
        : path(
            'M379 221Q452 259 400 292C253 396 614 359 468 446Q335 507 375 620H620Q503 540 573 472C730 340 316 398 453 291Q490 235 423 221',
            '#f4d799',
          )) +
      many(145, (i) => {
        let x = (i * 73) % 900,
          y = 245 + ((i * 61) % 362);
        return Math.abs(x - 457) < 90 ? '' : line(`M${x} ${y}l-4 -5m8 5l3 -7`, '#60994a80', 2);
      }) +
      many(39, (i) =>
        flower(
          (i * 167) % 900,
          263 + ((i * 71) % 316),
          [white, '#ff936c', '#ffe284'][i % 3],
          0.46 + (i % 4) * 0.09,
        ),
      ) +
      '</g>',
    '0 0 900 600',
  ).replace('aria-hidden', 'preserveAspectRatio="xMidYMid slice" aria-hidden');
}
function bothSun() {
  return oval(292, 94, 2.7, 4, ink) + oval(316, 94, 2.7, 4, ink) + line('M299 104q5 5 10 0', ink, 2);
}
