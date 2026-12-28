// Procedural illustration for the sample art channel and the community header.
import { writeFileSync } from 'node:fs';
let seed = 324;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const r = (n) => Math.round(n);
const grad = (id, colors) =>
  '<linearGradient id="' +
  id +
  '" x2="0" y2="1">' +
  colors
    .map((s, i) => '<stop offset="' + i / (colors.length - 1) + '" stop-color="#' + s + '"/>')
    .join('') +
  '</linearGradient>';
let out =
  '<svg viewBox="0 0 1100 470" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg"><defs>' +
  grad('sky', ['292067', '6952bf', 'e189c1', 'ffba99', 'ff9f83']) +
  grad('lake', ['fdb79d', 'aa79ca', '55499f', '241e60']) +
  grad('sun', ['fffad7', 'ffaf9a']) +
  grad('rock', ['9c63b2', '674895']) +
  '<radialGradient id="glow"><stop stop-color="#ff937e" stop-opacity=".74"/><stop offset="1" stop-color="#ffa485" stop-opacity="0"/></radialGradient><path id="pine" d="M-1 0V-9L-12 -6 -6 -13 -10 -12 -5 -19 -9 -18 -4 -26 -7 -24 -3 -31 -5 -31 0 -52 4 -32 2 -33 8 -23 4 -24 10 -15 5 -18 12 -8 2 -10 2 0Z"/></defs><path fill="url(#sky)" d="M0 0H1100V470H0Z"/><circle cx="652" cy="230" r="440" fill="url(#glow)"/>';
for (let i = 0; i < 175; i++)
  out +=
    '<circle cx="' +
    r(rand() * 1100) +
    '" cy="' +
    r(rand() * 203) +
    '" r="' +
    (0.3 + rand() * 1.75).toFixed(1) +
    '" fill="white" opacity="' +
    (0.25 + rand() * 0.7).toFixed(2) +
    '"/>';
out +=
  '<circle cx="637" cy="209" r="94" fill="url(#sun)"/><path fill="none" stroke="#ffe5d8" opacity=".64" stroke-width="3" d="M112 123L300 28M264 92L340 58M858 118L1010 42"/><path fill="#fff" d="M447 55l3 12 11 2-11 2-3 12-3-12-10-2 10-2Z M780 84l2 8 8 2-8 2-2 8-2-8-8-2 8-2Z"/>';
for (let i = 0; i < 26; i++) {
  let x = r(rand() * 1200) - 120,
    y = r(rand() * 119) + 127;
  out +=
    '<path fill="#ffc0b2" opacity=".42" d="M' +
    x +
    ' ' +
    y +
    'l119 -4 -31 -3 67 -2 27 4 78 3 -47 2 -118 2Z"/>';
}
function ridge(points, col, bump = 6) {
  let line = '';
  for (let i = 1; i < points.length; i++) {
    const [x, y] = points[i - 1],
      [u, v] = points[i];
    for (let j = x; j < u; j += 5)
      line += j + ',' + r(y + ((v - y) * (j - x)) / (u - x) + rand() * bump) + ' ';
  }
  out +=
    '<polygon points="0,470 ' + line + '1100,' + points.at(-1)[1] + ' 1100,470" fill="' + col + '"/>';
}
ridge(
  [
    [0, 140],
    [160, 242],
    [244, 190],
    [336, 250],
    [430, 208],
    [505, 261],
    [558, 245],
    [622, 281],
    [734, 224],
    [793, 242],
    [958, 149],
    [1100, 202],
  ],
  'url(#rock)',
);
out +=
  '<path fill="#ffabaf" opacity=".64" d="M430 208l75 53-56-23 10 15-44-32z M734 224l-84 48 70-21-14-2z M958 149L805 242 900 208 883 204 921 188Z"/>';
ridge(
  [
    [0, 212],
    [106, 167],
    [245, 256],
    [300, 234],
    [420, 287],
    [516, 294],
    [625, 321],
    [817, 256],
    [851, 267],
    [976, 206],
    [1100, 235],
  ],
  '#59448e',
);
ridge(
  [
    [0, 214],
    [138, 227],
    [255, 282],
    [353, 277],
    [486, 315],
    [570, 322],
    [722, 307],
    [872, 272],
    [940, 248],
    [1100, 270],
  ],
  '#38317b',
);
out += '<path fill="url(#lake)" d="M0 318H1100V470H0Z"/>';
for (let i = 0; i < 200; i++) {
  const y = r(rand() * 130),
    x = r(rand() * 800 + 140);
  out +=
    '<path stroke="' +
    (Math.abs(x - 605) < y / 2 + 28 ? '#ffe6b0' : '#f2b0e4') +
    '" stroke-width="' +
    (1 + rand() * 2).toFixed(1) +
    '" opacity="' +
    (0.18 + rand() * 0.43).toFixed(2) +
    '" d="M' +
    x +
    ' ' +
    (y + 320) +
    'h' +
    r(rand() * 84) +
    '"/>';
}
for (const side of [1, -1]) {
  out += '<g ' + (side === -1 ? 'transform="translate(1100) scale(-1 1)"' : '') + '>';
  for (const [w, base, d, col] of [
    [448, 345, 128, '#332669'],
    [355, 408, 174, '#201c4b'],
    [246, 465, 99, '#131332'],
  ]) {
    const edge = (x) => base - (1 - x / w) * d + 15 * Math.sin((6 * x) / w);
    let p = 'M0 ' + edge(0);
    for (let x = 0; x <= w; x += 4) {
      const y = r(edge(x) + rand() * 8);
      p += 'L' + x + ' ' + y;
      const scale = ((1 - x / w) * rand() * (w > 400 ? 1.7 : 3.2) + 0.1).toFixed(2);
      out +=
        '<use href="#pine" transform="translate(' +
        x +
        ' ' +
        (y + 4) +
        ') scale(' +
        scale +
        ')" fill="' +
        col +
        '"/>';
    }
    out += '<path d="' + p + 'L0 ' + (base + 32) + 'Z" fill="' + col + '"/>';
  }
  out += '</g>';
}
out +=
  '<path fill="#111432" d="M0 388Q177 378 261 419L413 447 538 435 573 469 741 466 824 451 1100 409V470H0Z"/><g fill="#29204e"><path d="M411 173q14 -4 21 6 6-15 22-12-15 2-21 19-9-12-22-13M472 155q9-2 16 4 2-10 14-12-11 7-12 17Z"/></g></svg>';
writeFileSync(new URL('../../apps/web/public/field.svg', import.meta.url), out);
