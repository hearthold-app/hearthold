// A photo of a sheet made into a clean page, on the phone itself: nothing is sent, nothing is fetched.
// Pictures are { data: RGBA bytes, width, height }, as a canvas gives them; corners are [x, y] from the top left, clockwise.
const A4 = 297 / 210, LONG = 2339; // A4 at 200 dots per inch: enough to be read, light enough to be sent

const luma = (d, i) => (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
/** How white: a light wood has as much light as paper in a shadow, not as much of its weakest colour. */
const white = (d, i) => Math.min(d[i], d[i + 1], d[i + 2]);

/** A small grey copy: each pixel is the mean of what it stands for. */
function small({ data, width, height }, long, read = luma) {
  const k = Math.max(1, Math.max(width, height) / long), w = Math.max(1, Math.floor(width / k)), h = Math.max(1, Math.floor(height / k)), g = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0, n = 0;
    const y1 = Math.min(height, Math.ceil((y + 1) * k)), x1 = Math.min(width, Math.ceil((x + 1) * k)), step = Math.max(1, k >> 2);
    for (let v = Math.floor(y * k); v < y1; v += step) for (let u = Math.floor(x * k); u < x1; u += step) { s += read(data, (v * width + u) * 4); n++; }
    g[y * w + x] = s / n;
  }
  return { g, w, h, k };
}

/** The grey level that best splits the picture in two (Otsu), and how far apart the two halves are. */
function split(g) {
  const count = new Array(256).fill(0); for (const v of g) count[v]++;
  let sum = 0; for (let i = 0; i < 256; i++) sum += i * count[i];
  let best = 0, at = 0, gap = 0, below = 0, low = 0;
  for (let i = 0; i < 255; i++) {
    below += count[i]; low += i * count[i]; const above = g.length - below; if (!below || !above) continue;
    const a = low / below, b = (sum - low) / above, v = below * above * (b - a) ** 2;
    if (v > best) { best = v; at = i; gap = b - a; }
  }
  return { at, gap };
}

const area = (q) => Math.abs(q.reduce((s, [x, y], i) => { const [u, v] = q[(i + 1) % 4]; return s + x * v - u * y; }, 0)) / 2;

/** The four corners of the sheet, or null when it does not stand out: a white table, a sheet larger than the picture. */
export const findSheet = (image) => locate(image)?.corners ?? null;

/** { corners, sure } or null. Not sure: a side is not seen all along (a table as light as the paper on one side, a folded corner), the person looks first. */
export function locate(image) {
  const [r, g, b] = [0, 1, 2].map((l) => small(image, 320, (d, i) => d[i + l])), { w, h, k } = r, size = w * h, rgb = [r.g, g.g, b.g];
  const colour = (u, v) => { const x = Math.floor(u), y = Math.floor(v); return x < 0 || y < 0 || x >= w || y >= h ? null : rgb.map((c) => c[y * w + x]); };
  let best = null;
  // How white first; a coloured sheet is not white: its light is then what tells.
  for (const read of [(i) => Math.min(rgb[0][i], rgb[1][i], rgb[2][i]), (i) => (rgb[0][i] * 77 + rgb[1][i] * 150 + rgb[2][i] * 29) >> 8]) {
    const f = Uint8Array.from({ length: size }, (_, i) => read(i)), { at, gap } = split(f);
    if (gap < 35) continue;
    const top = split(f.filter((v) => v > at)), more = top.gap >= 12 ? [[top.at, 255], [at, top.at]] : []; // a light table on one side: between it and the paper there is another level
    for (const [low, high] of [[at, 255], ...more]) {
      const q = blob(f, w, h, low, high); if (!q) continue;
      const full = whole(q, colour), seen = sides(full.q, colour), least = Math.min(...seen);
      if (!best || least > best.least + 0.15) best = { q: full.q, least, doubt: full.doubt };
    }
    if (best && best.least >= SEEN) break;
  }
  if (!best) return null;
  const { q } = best, cx = q.reduce((t, [x]) => t + x, 0) / 4, cy = q.reduce((t, [, y]) => t + y, 0) / 4, IN = 0.992; // a hair inside: no line of the table along the page
  const corners = q.map(([x, y]) => [Math.max(0, Math.min(image.width - 1, (cx + (x - cx) * IN) * k)), Math.max(0, Math.min(image.height - 1, (cy + (y - cy) * IN) * k))]);
  return { corners, sure: best.least >= SEEN && !best.doubt };
}

/** The largest area of these levels, as four corners. Writing makes holes in it, which change nothing to them. */
function blob(g, w, h, low, high) {
  const seen = new Uint8Array(w * h), stack = [], on = (i) => g[i] > low && g[i] <= high;
  let best = null;
  for (let s = 0; s < g.length; s++) {
    if (seen[s] || !on(s)) continue;
    const c = [[Infinity], [-Infinity], [-Infinity], [Infinity]]; // least x+y, most x−y, most x+y, least x−y
    let n = 0; seen[s] = 1; stack.push(s);
    while (stack.length) {
      const p = stack.pop(), x = p % w, y = (p - x) / w, a = x + y, b = x - y; n++;
      if (a < c[0][0]) c[0] = [a, x, y]; if (b > c[1][0]) c[1] = [b, x, y]; if (a > c[2][0]) c[2] = [a, x, y]; if (b < c[3][0]) c[3] = [b, x, y];
      for (const q of [x && p - 1, x < w - 1 && p + 1, y && p - w, y < h - 1 && p + w]) if (q !== false && q !== 0 && !seen[q] && on(q)) { seen[q] = 1; stack.push(q); }
    }
    if (!best || n > best.n) best = { n, c };
  }
  if (!best) return null;
  const q = best.c.map(([, x, y]) => [x + 0.5, y + 0.5]), size = area(q);
  return size < w * h * 0.15 || size > w * h * 0.97 || best.n < size * 0.6 || best.n > size * 1.15 || !convex(q) ? null : q; // not a sheet with four corners
}

const SEEN = 0.75, SIDES = [(p, t) => [p, t], (p, t) => [t, 1 - p], (p, t) => [1 - p, t], (p, t) => [t, p]]; // left, bottom, right, top: p from outside to inside
const apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const place = ([a, b, c, d, e, f, m, n], u, v) => { const z = m * u + n * v + 1; return [(a * u + b * v + c) / z, (d * u + e * v + f) / z]; };

/** For each side, the part of it along which the colour changes right there, from what is outside to the paper; nothing when that fails beside a corner: folded, or
 * under a thumb. Out of the picture, nothing contradicts it. */
function sides(q, colour) {
  const m = onto(q);
  return SIDES.map((at) => {
    const seen = Array.from({ length: 31 }, (_, i) => { const t = (i + 1) / 32, [o, a, b, p] = [-0.055, -0.03, 0.03, 0.055].map((x) => colour(...place(m, ...at(x, t)))); if (!o || !p) return true; const d = apart(o, p); return d > 18 && (!a || apart(o, a) < d / 2) && (!b || apart(p, b) < d / 2); });
    return [seen.slice(0, 3), seen.slice(-3)].some((l) => !l.includes(true)) ? 0 : seen.filter(Boolean).length / 31;
  });
}

/** A dark band printed along a side, or a shadow on it, is left out by the light. It belongs to the sheet when it is exactly as wide:
 * beside it, on both sides, there is the table. → the corners, and whether something there remains in doubt */
function whole(q, colour) {
  let doubt = false;
  for (const at of SIDES) {
    const m = onto(q); let end = 0, dark = 0;
    for (let p = -0.01, miss = 0; p > -0.3 && miss < 2; p -= 0.005) {
      const beside = [-0.08, 1.08].map((t) => colour(...place(m, ...at(p, t)))); if (!beside[0] || !beside[1]) break;
      let n = 0, shade = 0;
      for (let i = 1; i < 20; i++) {
        const c = colour(...place(m, ...at(p, i / 20))); if (!c) continue;
        if (beside.some((o) => apart(c, o) <= 25)) continue;
        n++; shade += beside.some((o) => { const s = (c[0] + c[1] + c[2]) / (o[0] + o[1] + o[2] + 1); return s < 1 && apart(c, o.map((x) => x * s)) < 15; }); // the table in the shadow of the sheet
      }
      if (n < 15) miss++; else { miss = 0; if (shade > n / 2) dark = -p; else end = p; }
    }
    if (dark > 0.025 && dark > -end) doubt = true;
    if (end < -0.012) { const c = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => { const t = [0, 1].find((x) => at(0, x)[0] === u && at(0, x)[1] === v); return place(m, ...(t === undefined ? [u, v] : at(end, t))); }); if (convex(c)) q = c; }
  }
  return { q, doubt };
}

/** Four corners in order, none folded inside: what can be straightened. */
export const convex = (q) => q.every(([x, y], i) => { const [a, b] = q[(i + 1) % 4], [c, d] = q[(i + 2) % 4]; return (a - x) * (d - b) - (b - y) * (c - a) > 0; });

/** The numbers that send the unit square on four corners. */
function onto([[x0, y0], [x1, y1], [x2, y2], [x3, y3]]) {
  const dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3, det = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / det, h = (dx1 * sy - sx * dy1) / det;
  return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h];
}

const STEPS = 48, OUT = 0.1, DEEP = 0.1;
/** How far the real edge of the paper is from the straight line between two corners, along each side: a creased sheet has no straight edge.
 * In parts of the page, positive towards the inside. A side that cannot be read well (white table, dark frame printed on the edge) stays straight. */
function edges(image, [a, b, c, d, e, f, m, n]) {
  const { g, w, h, k } = small(image, 1000, white), none = () => new Float32Array(STEPS + 1);
  const level = (u, v) => { const z = m * u + n * v + 1, x = Math.floor((a * u + b * v + c) / z / k), y = Math.floor((d * u + e * v + f) / z / k); return x < 0 || y < 0 || x >= w || y >= h ? null : g[y * w + x]; };
  /** The tint at a place of the page: how far red is from green and from blue. */
  const tint = (u, v) => { const z = m * u + n * v + 1, x = Math.floor((a * u + b * v + c) / z), y = Math.floor((d * u + e * v + f) / z), o = (y * image.width + x) * 4, l = image.data; return x < 0 || y < 0 || x >= image.width || y >= image.height ? null : [l[o] - l[o + 1], l[o] - l[o + 2]]; };
  return SIDES.map((place) => {
    const found = [], rank = (from, to, t, r) => { const l = []; for (let p = from; p < to; p += 0.005) { const v = level(...place(p, t)); if (v !== null) l.push(v); } return l.sort((x, y) => x - y)[Math.floor(l.length * r)]; };
    const outside = Array.from({ length: STEPS + 1 }, (_, i) => rank(-OUT, -0.02, i / STEPS, 0.25)).filter((x) => x !== undefined).sort((x, y) => x - y), table = outside[outside.length >> 1];
    if (table === undefined) return none();
    for (let i = 0; i <= STEPS; i++) {
      const t = Math.min(0.995, Math.max(0.005, i / STEPS)), paper = rank(0.02, 0.25, t, 0.75), least = (paper + table) / 2; let run = 0, out = false, edge = null;
      for (let p = -OUT; p < DEEP && edge === null; p += 0.001) { const v = level(...place(p, t)); if (v !== null && v <= least) { out = true; run = 0; } else if (v !== null && out && ++run > 12) edge = p - 0.012; }
      found.push(paper - table < 30 ? null : edge);
    }
    if (found.filter((x) => x === null).length > STEPS / 6) return none();
    const near = (l, i, r) => l.slice(Math.max(0, i - r), i + r + 1).filter((x) => x !== null).sort((x, y) => x - y), middle = found.map((_, i) => { const l = near(found, i, 2); return l.length ? l[l.length >> 1] : 0; });
    if (middle.some((x, i) => i && Math.abs(x - middle[i - 1]) > 0.012)) return none(); // paper bends, it does not jump: this is something printed
    // Between the line and a deep edge there must be the table: another tint is a wave of colour printed there.
    const deep = middle.map((x, i) => [x, i / STEPS]).filter(([x, t]) => x > 0.015 && t > 0 && t < 1), other = deep.filter(([x, t]) => { const l = tint(...place(x / 2, t)), o = tint(...place(-0.04, t)); return l && o && Math.hypot(l[0] - o[0], l[1] - o[1]) > 40; });
    if (other.length > deep.length / 3) return none();
    // The line goes through the corners: far from them already there, this is a band printed along the whole side, a striped table, or corners put by hand on a part of the page.
    if ([1, STEPS - 1].some((i) => middle[i] < -0.02 || middle[i] > 0.012)) return none();
    return Float32Array.from(middle, (_, i) => { const l = near(middle, i, 1); return l.reduce((s, x) => s + x, 0) / l.length + 0.004; });
  });
}

/** The sheet seen from the front, its creased edges made straight. Close to A4, it is made A4. */
export function straighten(image, corners) {
  const { data, width, height } = image;
  const side = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), [p, q, r, s] = corners;
  let w = Math.max(side(p, q), side(s, r)), h = Math.max(side(p, s), side(q, r));
  const wide = w > h, ratio = wide ? w / h : h / w;
  if (Math.abs(ratio / A4 - 1) < 0.15) { if (wide) h = w / A4; else w = h / A4; }
  const k = Math.min(1, LONG / Math.max(w, h)); w = Math.max(1, Math.round(w * k)); h = Math.max(1, Math.round(h * k));
  const out = new Uint8ClampedArray(w * h * 4), flat = onto(corners), [a, b, c, d, e, f, m, n] = flat;
  const along = (side, size) => Float32Array.from({ length: size }, (_, i) => { const p = (i + 0.5) / size * STEPS, j = Math.min(STEPS - 1, p | 0); return side[j] + (side[j + 1] - side[j]) * (p - j); });
  const [left, bottom, right, top] = edges(image, flat).map((side, i) => along(side, i % 2 ? w : h));
  for (let y = 0, o = 0; y < h; y++) for (let x = 0; x < w; x++, o += 4) {
    const s0 = (x + 0.5) / w, t0 = (y + 0.5) / h, u = s0 + left[y] * (1 - s0) - right[y] * s0, v = t0 + top[x] * (1 - t0) - bottom[x] * t0, z = m * u + n * v + 1;
    const X = Math.max(0, Math.min(width - 1.001, (a * u + b * v + c) / z)), Y = Math.max(0, Math.min(height - 1.001, (d * u + e * v + f) / z));
    const i = X | 0, j = Y | 0, s1 = X - i, t = Y - j, at = (j * width + i) * 4, under = height > 1 ? width * 4 : 0;
    for (let l = 0; l < 3; l++) out[o + l] = (data[at + l] * (1 - s1) + data[at + 4 + l] * s1) * (1 - t) + (data[at + under + l] * (1 - s1) + data[at + under + 4 + l] * s1) * t;
    out[o + 3] = 255;
  }
  return { data: out, width: w, height: h };
}

/** A lamp on one side gives a tint that comes little by little; what is printed begins at once. Squares reached from the paper without a jump
 * are paper too, unless the area has a sharp edge somewhere. Changes « shade ». */
function tinted(shade, part, W, H) {
  const jump = (i, j) => Math.max(...part.map((L) => Math.abs(L[i] - L[j]))), next = (i) => [i % W ? i - 1 : -1, i % W < W - 1 ? i + 1 : -1, i - W, i + W].filter((j) => j >= 0 && j < W * H);
  const may = (i) => { const c = part.map((L) => L[i]), least = Math.min(...c); return !shade[i] && least >= 0.4 && Math.max(...c) - least < 0.45; }, paper = shade.slice(), seen = new Uint8Array(W * H);
  for (let s = 0; s < W * H; s++) {
    if (seen[s] || !may(s)) continue;
    const all = [s]; let soft = 0, sharp = 0; seen[s] = 1;
    for (const i of all) for (const j of next(i)) {
      if (paper[j]) { if (jump(i, j) < 0.08) soft++; else sharp++; } else if (jump(i, j) >= 0.08) sharp++; else if (!seen[j] && may(j)) { seen[j] = 1; all.push(j); }
    }
    if (soft && sharp <= (soft + sharp) * 0.15) for (const i of all) shade[i] = 1;
  }
}

/** A fold leaves a grey line from one edge of the sheet to the other, soft on its sides, as grey in each colour: its light is given back.
 * A printed line is sharp, or stops before the edge, or has others beside it. Changes the picture. */
function unfold({ data, width, height }) {
  if (Math.min(width, height) < 300) return;
  for (const [size, long, dx, dy] of [[width, height, 4, width * 4], [height, width, width * 4, 4]]) { // folds from top to bottom, then from side to side
    const T = Math.round(Math.max(width, height) / 32), N = Math.max(1, Math.floor(long / T)), D = Math.round(Math.max(width, height) / 60), few = new Uint8Array(Math.ceil(T / 3));
    // The paper along a short piece of a line is what is bright in it: writing leaves some between its lines.
    const level = (x, n, l) => { for (let i = 0, o = x * dx + n * T * dy + l; i < few.length; i++, o += 3 * dy) few[i] = data[o]; return few.sort()[Math.floor(few.length * 0.8)]; };
    const deep = Array.from({ length: N }, (_, n) => { const L = Float32Array.from({ length: size }, (_, x) => level(x, n, 1)); return L.map((v, x) => (x < D || x >= size - D ? 0 : Math.max(0, 1 - v / Math.max(1, Math.min(L[x - D], L[x + D]))))); });
    const folds = [], free = new Uint8Array(size).fill(1);
    for (let k = 0; k < 5; k++) { // the deepest way from one edge to the other, then the next one
      const from = [], REACH = 3; let sum = Float32Array.from({ length: size }, (_, x) => (free[x] ? Math.min(0.3, deep[0][x]) : -9));
      for (let n = 1; n < N; n++) {
        const back = new Int16Array(size), now = new Float32Array(size);
        for (let x = 0; x < size; x++) { let b = x; for (let u = Math.max(0, x - REACH); u <= Math.min(size - 1, x + REACH); u++) if (sum[u] > sum[b]) b = u; back[x] = b; now[x] = sum[b] + (free[x] ? Math.min(0.3, deep[n][x]) : -9); }
        from.push(back); sum = now;
      }
      let x = sum.indexOf(Math.max(...sum)); const way = [x]; for (let n = N - 2; n >= 0; n--) way.unshift(x = from[n][x]);
      const d = way.map((x, n) => deep[n][x]), there = d.map((v) => v > 0.04 && v < 0.5);
      if (there.filter(Boolean).length < N * 0.8 || !(there[0] || there[1]) || !(there[N - 1] || there[N - 2])) break;
      for (const x of way) free.fill(0, Math.max(0, x - D), x + D);
      folds.push({ way, there });
    }
    if (folds.length > 3) continue; // squared paper
    for (const { way, there } of folds) {
      const pieces = way.map((x, n) => (there[n] ? [0, 1, 2].map((l) => { const L = Array.from({ length: 2 * D + 1 }, (_, i) => level(x - D + i, n, l)); return L.map((v, i) => { const t = i / (2 * D), paper = L[0] * (1 - t) + L[2 * D] * t; return Math.min(1, v / Math.max(1, paper)); }); }) : null));
      const real = pieces.filter(Boolean), half = (f) => real.map(f).sort((a, b) => a - b)[real.length >> 1], w = Math.max(1, Math.round(D / 12));
      if (half((p) => { const c = p.map((L) => 1 - L[D]); return Math.max(...c) - Math.min(...c); }) > 0.08) continue; // coloured: printed
      if (half((p) => (2 - p[1][D - w] - p[1][D + w]) / 2 / (1 - p[1][D] + 1e-3)) < 0.35) continue; // thin and sharp: printed
      if (half((p) => Math.max(...p[1].slice(w).map((v, i) => Math.abs(v - p[1][i]))) / (1 - Math.min(...p[1]) + 1e-3)) > 0.75) continue; // a bar with sharp sides: printed
      for (let y = 0; y < long; y++) {
        const p = Math.max(0, Math.min(N - 1, (y + 0.5) / T - 0.5)), a = p | 0, b = Math.min(N - 1, a + 1), t = p - a, A = pieces[a] || pieces[b], B = pieces[b] || pieces[a]; if (!A) continue;
        const x0 = Math.round(way[a] * (1 - t) + way[b] * t) - D;
        for (let i = 0, o = x0 * dx + y * dy; i <= 2 * D; i++, o += dx) for (let l = 0; l < 3; l++) data[o + l] /= Math.max(0.5, A[l][i] * (1 - t) + B[l][i] * t);
      }
    }
  }
}

/** White paper and dark ink: the light that falls on the sheet is measured square by square, then taken away. Changes the picture. */
export function whiten(image, { grey = false } = {}) {
  unfold(image);
  const { data, width, height } = image, S = Math.max(16, Math.round(Math.max(width, height) / 48)), W = Math.ceil(width / S), H = Math.ceil(height / S);
  let light = [0, 1, 2].map(() => new Float32Array(W * H));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let l = 0; l < 3; l++) { // the paper is what is brightest in a square, a little under its top
    const c = new Uint16Array(256); let n = 0;
    for (let v = y * S; v < Math.min(height, (y + 1) * S); v += 2) for (let u = x * S; u < Math.min(width, (x + 1) * S); u += 2) { c[data[(v * width + u) * 4 + l]]++; n++; }
    let i = 255, left = n * 0.15; while (i > 0 && (left -= c[i]) > 0) i--;
    light[l][y * W + x] = i;
  }
  // A shadow takes up to half of the light, and as much of each colour. What is darker or tinted is a photo or a filled box: it takes the light of the paper around it.
  const R = 10, paper = light.map((L) => { const out = new Float32Array(L.length); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const near = []; for (let v = Math.max(0, y - R); v <= Math.min(H - 1, y + R); v++) for (let u = Math.max(0, x - R); u <= Math.min(W - 1, x + R); u++) near.push(L[v * W + u]); out[y * W + x] = Math.max(40, near.sort((a, b) => a - b)[Math.floor(near.length * 0.8)]); } return out; });
  const shade = Uint8Array.from(light[0], (_, i) => { const part = light.map((L, l) => L[i] / paper[l][i]), least = Math.min(...part); return least >= 0.5 && Math.max(...part) - least < 0.15; });
  tinted(shade, light.map((L, l) => L.map((v, i) => v / paper[l][i])), W, H);
  light = light.map((L, l) => L.map((v, i) => Math.max(40, shade[i] ? v : paper[l][i])));
  light = light.map((L) => { const out = new Float32Array(L.length); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0, n = 0; for (let v = Math.max(0, y - 1); v <= Math.min(H - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(W - 1, x + 1); u++) { s += L[v * W + u]; n++; } out[y * W + x] = s / n; } return out; });
  const LOW = 0.12, HIGH = 0.88;
  for (let y = 0, o = 0; y < height; y++) {
    const Y = Math.max(0, Math.min(H - 1.001, (y + 0.5) / S - 0.5)), j = Y | 0, t = Y - j, down = j + 1 < H ? W : 0;
    for (let x = 0; x < width; x++, o += 4) {
      const X = Math.max(0, Math.min(W - 1.001, (x + 0.5) / S - 0.5)), i = X | 0, s = X - i, at = j * W + i, side = i + 1 < W ? 1 : 0;
      for (let l = 0; l < 3; l++) { const L = light[l], b = (L[at] * (1 - s) + L[at + side] * s) * (1 - t) + (L[at + down] * (1 - s) + L[at + down + side] * s) * t; data[o + l] = 255 * (data[o + l] / b - LOW) / (HIGH - LOW); }
      if (grey) data[o] = data[o + 1] = data[o + 2] = luma(data, o);
    }
  }
  return image;
}
