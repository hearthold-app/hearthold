// The photos on the screen of the household: « N years ago » and a page by month. Phones of the whole household only, and only those that
// were told so when they were connected. The AI has no way here. Nothing is kept: every image is asked again, with the cookie of the phone.
import crypto from 'node:crypto';
import { today } from './dates.mjs';

const YEARS = 25, PER_YEAR = 12, KEEP = 10 * 60e3, AT_ONCE = 6, SLOW = 30e3;

export function createPhotos({ source, audit, log = () => {}, day = today, now = Date.now, slow = SLOW }) {
  // A photo is asked with a mark only the box can make: a phone opens what it was shown, never an archived one whose number it knows.
  const mark = (id) => crypto.createHmac('sha256', String(source.key)).update(`photo ${id}`).digest('base64url').slice(0, 22);
  const item = (p) => ({ k: `${p.id}.${mark(p.id)}`, day: p.day, video: p.video || undefined });
  let memory = null, busy = 0;
  const queue = [];
  // A page of photos asks for dozens at once: each waits for its turn, for Immich and for the memory of a small machine. The place is
  // given back once the image has LEFT for the phone, or when the phone hangs up; one too slow to take it is cut off.
  const turn = async (res) => {
    if (busy >= AT_ONCE) await new Promise((r) => queue.push(r)); else busy++;
    let held = true, timer = null;
    const free = () => { if (!held) return; held = false; clearTimeout(timer); const next = queue.shift(); if (next) next(); else busy--; };
    if (res.closed || res.destroyed) free(); else res.once('close', free);
    return { gone: () => !held, sending: () => { timer = setTimeout(() => res.destroy(), slow); timer.unref(); } };
  };

  async function memories(months, date) {
    const [year, month] = [Number(date.slice(0, 4)), date.slice(5, 7)], out = [];
    for (const m of months.filter((x) => x.month.slice(5) === month && Number(x.month.slice(0, 4)) < year).slice(0, YEARS)) {
      const same = (await source.month(m.month)).filter((p) => p.day.slice(5) === date.slice(5) && !p.video);
      if (same.length) out.push({ years: year - Number(m.month.slice(0, 4)), items: Array.from({ length: Math.min(same.length, PER_YEAR) }, (_, i) => item(same[Math.floor(i * same.length / Math.min(same.length, PER_YEAR))])) }); // spread over the day
    }
    return out;
  }
  async function start() {
    const date = day();
    if (memory?.date !== date || now() - memory.at > KEEP) {
      const made = { date, at: now(), months: source.months() };
      made.memories = made.months.then((l) => memories(l, date));
      memory = made; made.memories.catch(() => { if (memory === made) memory = null; }); // asked again next time
    }
    return { months: await memory.months, memories: await memory.memories };
  }

  return {
    /** `still`: the phone is still connected to the box, asked again after a wait. */
    async handle(name, url, res, still = () => true) {
      try {
        if (name === 'photos') {
          const month = url.searchParams.get('month');
          if (month === null) { const r = await start(); audit.record({ tool: 'home_photos', args: { memories: r.memories.reduce((n, y) => n + y.items.length, 0) } }); return { code: 200, body: r }; }
          if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return { code: 400, body: { error: 'a month such as 2024-06 is expected' } };
          const items = (await source.month(month)).map(item);
          audit.record({ tool: 'home_photos', args: { month, photos: items.length } });
          return { code: 200, body: { items } };
        }
        const m = /^([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})\.([\w-]{22})$/.exec(url.searchParams.get('k') || '');
        if (!m || !crypto.timingSafeEqual(Buffer.from(mark(m[1])), Buffer.from(m[2]))) return { code: 404, body: { error: 'not found' } };
        const place = await turn(res);
        if (place.gone()) return null;
        if (!still()) return { code: 401, body: { error: 'not paired' } };
        const { data, type } = await source.image(m[1], url.searchParams.get('size') === 'preview' ? 'preview' : 'thumbnail');
        place.sending();
        return { code: 200, body: data, type };
      } catch (e) { log(`photos: ${e.message}`); return { code: e.status === 404 ? 404 : 502, body: { error: 'not available' } }; }
    },
  };
}

/** The album of the invented household: drawn, no photo of anyone. */
export class DemoAlbum {
  key = 'demo';
  id(day, i) { const h = crypto.createHash('sha256').update(`${day} ${i}`).digest('hex'); return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`; }
  async months() {
    const [y, m] = today().split('-').map(Number);
    return [0, 1, 2, 5, 12, 36, 84].map((back) => { const d = new Date(Date.UTC(y, m - 1 - back, 1)); return { month: d.toISOString().slice(0, 7), count: 14 }; });
  }
  async month(month) {
    const date = today(), last = month === date.slice(0, 7) ? Number(date.slice(8)) : 28;
    const days = Array.from({ length: 14 }, (_, i) => `${month}-${String(Math.max(1, last - Math.floor(i / 2) * 3)).padStart(2, '0')}`);
    if (month < date.slice(0, 7) && month.slice(5) === date.slice(5, 7)) days.splice(0, 5, ...Array(5).fill(`${month}-${date.slice(8)}`));
    return days.map((day, i) => ({ id: this.id(day, i), day, video: i === 9 })).sort((a, b) => b.day.localeCompare(a.day));
  }
  async image(id) {
    const n = (i) => parseInt(id.replace(/-/g, '').slice(i * 2, i * 2 + 2), 16) / 255, hue = [18, 32, 200, 165, 215, 340][Math.floor(n(0) * 5.99)], y = 180 + n(1) * 60;
    const hill = (top, k, light) => `<path fill="hsl(${150 + n(k) * 40} 32% ${light}%)" d="M0 ${top + n(k) * 40}Q${80 + n(k + 1) * 90} ${top - 50} 200 ${top + 10}T400 ${top - 20 + n(k + 2) * 40}V400H0Z"/>`;
    return { type: 'image/svg+xml', data: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" width="400" height="400"><linearGradient id="s" x2="0" y2="1"><stop stop-color="hsl(${hue} 65% 72%)"/><stop offset="1" stop-color="hsl(${hue + 25} 80% 90%)"/></linearGradient><path fill="url(#s)" d="M0 0h400v400H0z"/><circle cx="${70 + n(3) * 260}" cy="${y - 90}" r="${22 + n(4) * 20}" fill="hsl(${hue + 20} 95% 95%)"/>${hill(y + 10, 5, 58)}${hill(y + 65, 8, 42)}${hill(y + 125, 11, 28)}</svg>`) };
  }
}
