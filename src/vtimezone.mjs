// The description of a time zone (VTIMEZONE) that goes with an event, made from what Node knows of it. Exact, or nothing.
const DAY = 864e5, known = new Map();
const pad = (n, l = 2) => String(n).padStart(l, '0');
const offset = (s) => { const a = Math.abs(s), x = a % 60; return (s < 0 ? '-' : '+') + pad(Math.floor(a / 3600)) + pad(Math.floor(a / 60) % 60) + (x ? pad(x) : ''); };
const wall = (ms) => new Date(ms).toISOString().replace(/[-:]|\.\d+Z/g, '');

/** Every change of the zone since 1900: { at (as read on a clock just before), year, month, day, wd, last, time, from, to }, offsets in seconds. */
function changes(zone, until) {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
  const off = (ms) => { const o = Object.fromEntries(f.formatToParts(ms).map((x) => [x.type, +x.value])); return (Date.UTC(o.year, o.month - 1, o.day, o.hour, o.minute, o.second) - ms) / 1000; };
  const first = Date.UTC(1900, 0, 1), list = []; let before = off(first);
  const start = before;
  for (let t = first; t < until; t += 5 * DAY) {
    const next = off(t + 5 * DAY);
    if (next === before) continue;
    let a = t, b = t + 5 * DAY;
    while (b - a > 1000) { const m = Math.floor((a + b) / 2000) * 1000; if (off(m) === before) a = m; else b = m; }
    const d = new Date(b + before * 1000), day = d.getUTCDate(), to = off(b);
    list.push({ at: +d, year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day, wd: d.getUTCDay(), last: day + 7 > new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate(), time: +d % DAY, from: before, to });
    before = to;
    if (to !== next) t = b - 5 * DAY; // two changes within these days
  }
  return { start, list };
}

/** The lines of the VTIMEZONE, right from `year` on, or null: a zone whose changes follow no yearly rule is not guessed. */
export function vtimezone(zone, year, now = new Date()) {
  const Y = now.getUTCFullYear(), end = Y + 10, key = `${zone}/${Y}`;
  if (!known.has(key)) known.set(key, changes(zone, Date.UTC(end + 1, 0, 1)));
  const { start, list } = known.get(key), of = (y) => list.filter((c) => c.year === y), same = (a, b) => a.month === b.month && a.wd === b.wd && a.time === b.time && a.from === b.from && a.to === b.to;
  const nth = (c) => Math.ceil(c.day / 7), rules = of(Y).map((c) => [-1, nth(c)].map((n) => ({ c, n })));
  const fits = (y, r) => of(y).length === rules.length && of(y).some((c) => same(c, r.c) && (r.n === -1 ? c.last : nth(c) === r.n));
  const chosen = rules.map((two) => two.find((r) => Array.from({ length: end - Y + 1 }, (_, i) => Y + i).every((y) => fits(y, r))));
  if (chosen.some((r) => !r) || (!rules.length && list.some((c) => c.year > Y))) return null;
  let since = Y; // the first year of the rule as it is today
  while (since - 1 >= year && (rules.length ? chosen.every((r) => fits(since - 1, r)) : !of(since - 1).length)) since--;
  const before = list.filter((c) => c.year < year).at(-1), part = (at, from, to, rule) => { const k = to > from ? 'DAYLIGHT' : 'STANDARD'; return [`BEGIN:${k}`, `DTSTART:${wall(at)}`, `TZOFFSETFROM:${offset(from)}`, `TZOFFSETTO:${offset(to)}`, ...(rule ? [`RRULE:${rule}`] : []), `END:${k}`]; };
  const out = [part(before?.at ?? Date.UTC(1900, 0, 1), before?.from ?? start, before?.to ?? start)];
  for (const c of list) if (c.year >= year && c.year < since) out.push(part(c.at, c.from, c.to));
  for (const { c, n } of chosen) out.push(part(of(since).find((x) => same(x, c)).at, c.from, c.to, `FREQ=YEARLY;BYMONTH=${c.month};BYDAY=${n}${['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'][c.wd]}`));
  return ['BEGIN:VTIMEZONE', `TZID:${zone}`, ...out.flat(), 'END:VTIMEZONE'];
}
