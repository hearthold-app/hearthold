import { test } from 'node:test';
import assert from 'node:assert/strict';
import { convex, findSheet, locate, straighten, whiten } from '../src/home/scan.mjs';

const inside = (q, x, y) => q.every(([a, b], i) => { const [c, d] = q[(i + 1) % 4]; return (c - a) * (y - b) - (d - b) * (x - a) >= 0; });
/** A sheet on a table: a shadow across it, lines of writing, some noise that is the same each time. */
function photo(q, { w = 900, h = 1200, table = 60, paper = 215, shadow = 0.45, ink = true } = {}) {
  const data = new Uint8ClampedArray(w * h * 4); let r = 7;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    r = (r * 16807) % 2147483647; const noise = (r % 9) - 4, on = q && inside(q, x, y);
    let v = on ? paper * (1 - shadow * x / w) : table;
    if (on && ink && y % 40 < 6 && x % 11 < 6 && inside(q.map(([a, b]) => [a + (w / 2 - a) * 0.15, b + (h / 2 - b) * 0.15]), x, y)) v *= 0.25;
    data.set([v + noise, v + noise, v * 0.93 + noise, 255], (y * w + x) * 4);
  }
  return { data, width: w, height: h };
}
const SHEET = [[170, 130], [760, 190], [800, 1060], [110, 1010]];

test('scan: the corners of a sheet, straight or askew, under a shadow', () => {
  for (const q of [SHEET, [[150, 150], [750, 150], [750, 1000], [150, 1000]], [[260, 100], [820, 260], [640, 1100], [90, 930]]]) {
    const found = findSheet(photo(q)); assert.ok(found, 'found');
    found.forEach(([x, y], i) => assert.ok(Math.hypot(x - q[i][0], y - q[i][1]) < 18, `corner ${i}: ${[x, y]} for ${q[i]}`));
  }
});

test('scan: no sheet is made up when none stands out', () => {
  assert.equal(findSheet(photo(null)), null, 'a table alone'); assert.equal(findSheet(photo(SHEET, { table: 205, shadow: 0 })), null, 'a white table');
  assert.equal(findSheet(photo([[400, 500], [500, 500], [500, 600], [400, 600]])), null, 'a card far away');
  for (const [w, h] of [[1, 1], [2, 3]]) assert.equal(findSheet({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }), null);
});

test('scan: the page is A4, white where the paper is, dark where the ink is', () => {
  const page = straighten(photo(SHEET), SHEET); assert.ok(Math.abs(page.height / page.width - 297 / 210) < 0.01);
  whiten(page); const v = []; for (let i = 0; i < page.data.length; i += 4 * 97) v.push(page.data[i + 1]);
  v.sort((a, b) => a - b); assert.ok(v[Math.floor(v.length * 0.5)] >= 250, `paper ${v[Math.floor(v.length * 0.5)]}`); assert.ok(v[Math.floor(v.length * 0.02)] <= 90, `ink ${v[Math.floor(v.length * 0.02)]}`);
  for (const x of [0.1, 0.5, 0.9]) { let n = 0, white = 0; for (let y = 0; y < page.height; y += 3) { n++; white += page.data[(y * page.width + Math.floor(page.width * x)) * 4] > 240; } assert.ok(white / n > 0.75, `column ${x}: ${white / n}`); }
});

test('scan: what is in the page keeps its place, a photo printed on it stays dark', () => {
  const w = 600, h = 848, data = new Uint8ClampedArray(w * h * 4).fill(210);
  for (let y = 300; y < 500; y++) for (let x = 200; x < 400; x++) data.set([50, 60, 70, 255], (y * w + x) * 4);
  const page = whiten(straighten({ data, width: w, height: h }, [[0, 0], [w, 0], [w, h], [0, h]])), at = (x, y) => page.data[(Math.round(y * page.height) * page.width + Math.round(x * page.width)) * 4];
  assert.ok(at(0.5, 0.47) < 110, `photo ${at(0.5, 0.47)}`); assert.ok(at(0.1, 0.1) > 245 && at(0.9, 0.9) > 245);
  for (let y = 300; y < 500; y++) for (let x = 200; x < 400; x++) data.set([90, 160, 70, 255], (y * w + x) * 4); // a green one keeps its green
  const green = whiten({ data: data.slice(), width: w, height: h }).data.slice((400 * w + 300) * 4, (400 * w + 300) * 4 + 3); assert.ok(green[1] < 225 && green[1] - green[0] > 40 && green[0] > 50, `green ${green}`);
  const g = whiten({ data: new Uint8ClampedArray([200, 100, 50, 255, 200, 200, 200, 255, 200, 200, 200, 255, 200, 200, 200, 255]), width: 2, height: 2 }, { grey: true }).data; assert.ok(g[0] === g[1] && g[1] === g[2]);
});

test('scan: a creased sheet is followed along its edges, and a frame printed on the edge is not taken for a crease', () => {
  const w = 900, h = 1200, L = (y) => 110 + 22 * Math.sin(y / 170), R = (y) => 790 - 24 * Math.sin(y / 210), T = (x) => 90 + 14 * Math.sin(x / 120), B = (x) => 1100 - 12 * Math.sin(x / 150);
  const make = (l, r, t, b, extra = () => null) => { const data = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = extra(x, y) ?? (x > l(y) && x < r(y) && y > t(x) && y < b(x) ? 205 : 55); data.set([v, v, v, 255], (y * w + x) * 4); } return { data, width: w, height: h }; };
  const creased = make(L, R, T, B), q = findSheet(creased); assert.ok(q);
  const page = straighten(creased, q); let dark = 0; for (let i = 0; i < page.data.length; i += 4) dark += page.data[i] < 130;
  assert.ok(dark / (page.width * page.height) < 0.001, `table left on the page: ${(dark / page.width / page.height * 100).toFixed(2)} %`);
  const wood = { ...creased, data: creased.data.slice() }; // black on one side, a light wood on the other: as bright as paper in a shadow
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = (y * w + x) * 4; if (creased.data[o] < 100) wood.data.set(x < w / 2 ? [20, 20, 20] : [165, 122, 70], o); else for (let l = 0; l < 3; l++) wood.data[o + l] *= 1 - 0.25 * x / w; }
  const found = findSheet(wood); assert.ok(found, 'found beside a light wood'); const clean = straighten(wood, found); let brown = 0; for (let i = 0; i < clean.data.length; i += 4) brown += clean.data[i + 2] < 100;
  assert.ok(brown / (clean.width * clean.height) < 0.001, `wood left on the page: ${(brown / clean.width / clean.height * 100).toFixed(2)} %`);
  const box = make(() => 100, () => 800, () => 100, () => 1090, (x, y) => (x > 300 && x < 600 && y >= 100 && y < 140 ? 40 : null)), kept = straighten(box, [[100, 100], [800, 100], [800, 1090], [100, 1090]]);
  const mid = kept.width >> 1; let tall = 0; while (kept.data[(tall * kept.width + mid) * 4] < 130) tall++; assert.ok(tall / kept.height > 0.034, `frame cut: ${tall}`);
});

test('scan: what is printed along a side, a striped table, corners put by hand: the page is not cut, nor made larger', () => {
  const w = 600, h = 800, Q = [[100, 90], [510, 90], [510, 670], [100, 670]], BLUE = [30, 60, 110], DARK = [55, 50, 45];
  const make = (print = () => null, table = () => DARK) => { const data = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set([...(x >= 100 && x < 510 && y >= 90 && y < 670 ? print(x, y) ?? [212, 210, 205] : table(x, y)), 255], (y * w + x) * 4); return { data, width: w, height: h }; };
  /** The share of the middle column, or line, that has this look. */
  const share = (page, look, down = true) => { let n = 0; const size = down ? page.height : page.width; for (let i = 0; i < size; i++) { const o = (down ? i * page.width + (page.width >> 1) : (page.height >> 1) * page.width + i) * 4; n += look(page.data[o], page.data[o + 2]); } return n / size; };
  const blue = (r, b) => b > r + 40, brown = (r) => r < 100;
  assert.ok(share(straighten(make((x, y) => (y < 125 ? BLUE : null)), Q), blue) > 0.055, 'a band along the top is kept');
  assert.ok(share(straighten(make((x, y) => (y < 99 ? BLUE : null)), Q), blue) > 0.013, 'a thin one too');
  assert.ok(share(straighten(make((x) => (x < 125 ? BLUE : null)), Q), blue, false) > 0.055, 'a column along the left too');
  const wave = make((x, y) => (y < 90 + 35 * Math.sin(Math.PI * (x - 100) / 410) ? BLUE : null)); assert.ok(share(straighten(wave, findSheet(wave)), blue) > 0.045, 'a wave of colour that ends at the corners');
  assert.ok(share(straighten(make(undefined, (x, y) => ((y / 30 | 0) % 2 ? [228, 226, 222] : DARK)), Q), brown) < 0.01, 'a striped cloth stays outside');
  const part = [[116, 110], [494, 110], [494, 650], [116, 650]], ring = make((x, y) => (x < 112 || x >= 498 || y < 106 || y >= 654 ? [235, 205, 175] : null)), kept = straighten(ring, part);
  for (const down of [true, false]) assert.equal(share(kept, (r, b) => r > b + 40, down), 0, 'corners put by hand on a part of the page are kept');
});

test('scan: the corners are right beside a light table and with a band printed on top; in doubt, the person is asked', () => {
  const w = 600, h = 800, Q = [[100, 90], [510, 90], [510, 670], [100, 670]], DARK = [55, 50, 45], PAPER = [212, 210, 205];
  const make = ({ print = () => null, table = () => DARK, on = () => true, light = () => 1 }) => { const data = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set([...(x >= 100 && x < 510 && y >= 90 && y < 670 && on(x, y) ? print(x, y) ?? PAPER : table(x, y)).map((v) => v * light(x, y)), 255], (y * w + x) * 4); return { data, width: w, height: h }; };
  const off = (l) => Math.max(...l.corners.map(([x, y], i) => Math.hypot(x - Q[i][0], y - Q[i][1])));
  const right = { plain: {}, 'a grey table on the right': { table: (x) => (x >= 510 ? [150, 150, 150] : DARK) }, 'a dark band on top': { print: (x, y) => (y < 130 ? [30, 60, 110] : null) }, 'a dark column on the left': { print: (x) => (x < 125 ? [30, 60, 110] : null) },
    'the shadow of the phone at the bottom': { light: (x, y) => (y > 640 ? 0.45 : 1) } };
  for (const [what, o] of Object.entries(right)) { const l = locate(make(o)); assert.ok(l && off(l) < 10, `${what}: ${l && off(l)}`); assert.ok(l.sure || /shadow/.test(what), `${what}: sure`); } // in a shadow, asking is no fault
  const doubt = { 'a table as light as the paper on the right': { table: (x) => (x >= 510 ? [228, 226, 222] : DARK) }, 'a folded corner': { on: (x, y) => x - 100 + y - 90 > 90 } };
  for (const [what, o] of Object.entries(doubt)) { const l = locate(make(o)); assert.ok(!l?.sure || off(l) < 10, `${what}: not proposed as if it were right`); }
});

test('scan: a fold and a yellow light on one side leave no trace; what is printed keeps its colour', () => {
  const w = 900, h = 1270, bell = (t, k) => Math.exp(-t * t / (2 * k * k)), NONE = () => null;
  const page = ({ light = () => 1, tint = () => 1, print = NONE }) => { const data = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const text = x > 90 && x < 810 && y > 100 && y < 1170 && y % 20 < 9 && (x * 7 + (y / 20 | 0) * 13) % 11 < 4, p = text ? [0.2, 0.2, 0.2] : print(x, y) || [1, 1, 1], l = 205 * light(x, y); data.set([l * p[0], l * p[1], l * p[2] * tint(x, y), 255], (y * w + x) * 4); } return whiten({ data, width: w, height: h }).data; };
  const at = (d, x, y) => [...d.slice((y * w + x) * 4, (y * w + x) * 4 + 3)], worst = (d, spots) => Math.min(...spots.flatMap(([x, y]) => at(d, x, y)));
  const down = [40, 95, 575, 1015, 1235].flatMap((y) => [-8, -4, 0, 4, 8].map((x) => [450 + x, y])), across = [30, 60, 850, 880].flatMap((x) => [-8, -4, 0, 4, 8].map((y) => [x, 635 + y]));
  for (const [what, o, spots] of [['from top to bottom', { light: (x) => 1 - 0.3 * bell(x - 450, 5) }, down], ['from side to side', { light: (x, y) => 1 - 0.3 * bell(y - 635, 5) }, across],
    ['one half darker', { light: (x) => (1 - 0.25 * bell(x - 450, 4)) * (x > 450 ? 0.9 : 1) }, down], ['yellow light at the bottom left', { tint: (x, y) => 1 - 0.35 * Math.max(0, 1 - x / 250) * Math.max(0, Math.min(1, (y - 600) / 250)) }, [[5, 1200], [30, 1100], [60, 1235], [10, 1000]]]]) {
    const v = worst(page(o), spots); assert.ok(v > 240, `${what}: ${v}`);
  }
  for (const [what, print, spots] of [['a grey bar', (x) => (x > 440 && x < 458 ? [0.8, 0.8, 0.8] : null), [[449, 60], [449, 1230]]], ['a thin grey rule', (x) => (x === 449 || x === 450 ? [0.8, 0.8, 0.8] : null), [[449, 60], [449, 1230]]], ['a rule that stops before the edge', (x, y) => (Math.abs(x - 450) < 20 && y > 150 && y < 1100 ? [0, 0, 0].map(() => 1 - 0.3 * bell(x - 450, 4)) : null), [[450, 195], [450, 1055]]],
    ['a pink margin', (x) => (x > 60 && x < 66 ? [0.95, 0.7, 0.75] : null), [[62, 60], [62, 1230]]], ['a yellow box', (x, y) => (x < 250 && y > 1180 ? [1, 0.95, 0.65] : null), [[30, 1230], [200, 1200]]]]) {
    const v = Math.max(...spots.map(([x, y]) => Math.min(...at(page({ print }), x, y)))); assert.ok(v < 236, `${what} keeps its colour: ${v}`);
  }
});

test('scan: a photo of twelve million pixels takes seconds, not minutes', () => {
  const big = photo(SHEET.map(([x, y]) => [x * 3.33, y * 3.33]), { w: 3000, h: 4000 }), t = performance.now(), q = findSheet(big), page = whiten(straighten(big, q));
  assert.ok(Math.max(page.width, page.height) <= 2339); assert.ok(performance.now() - t < 8000, `${Math.round(performance.now() - t)} ms`); console.log(`scan: ${Math.round(performance.now() - t)} ms`);
});

test('scan: corners crossed or folded cannot be kept', () => {
  assert.ok(convex(SHEET)); const [a, b, c, d] = SHEET;
  for (const q of [[b, a, c, d], [a, c, b, d], [a, b, [300, 300], d], [a, a, c, d]]) assert.ok(!convex(q));
});
