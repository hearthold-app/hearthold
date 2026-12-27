// The photos on the screen of the household, with an Immich that only answers what it should be asked.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { ImmichView } from '../src/connectors/immich-view.mjs';
import { createPhotos } from '../src/photos.mjs';
import { Devices, createHome, parseHome } from '../src/home.mjs';
import { buildApp } from '../src/app.mjs';
import { createHttpServer } from '../src/http.mjs';
import { loadConfig } from '../src/config.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hh-photos-')); test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
function immich() {
  const st = { asked: [], down: false, type: 'image/jpeg', buckets: {
    '2026-12': [[1, '2026-12-20T10:00:00.000Z', 1]], '2025-12': [[2, '2025-12-25T09:00:00.000Z', 1], [3, '2025-12-24T23:30:00.000', 1], [4, '2025-12-25T12:00:00.000Z', 1, { isImage: false }]],
    '2020-12': [[5, '2020-12-25T08:00:00.000Z', 1], [6, '2020-12-25T08:00:00.000Z', 1, { visibility: 'archive' }], [7, '2020-12-25T08:00:00.000Z', 1, { isTrashed: true }], [8, '2020-12-24T08:00:00.000Z', 1]], '2024-07': [[9, '2024-07-14T21:00:00.000Z', 2]] } };
  st.fetch = async (u, o) => {
    const url = new URL(u), json = (b) => new Response(JSON.stringify(b)); st.asked.push(url.pathname + url.search);
    assert.equal(o.headers['x-api-key'], 'view-key'); assert.ok(!o.method, 'only reads'); if (st.down) return new Response('', { status: 500 });
    if (url.pathname === '/api/timeline/buckets') return json(Object.entries(st.buckets).map(([m, l]) => ({ timeBucket: `${m}-01`, count: l.length })));
    if (url.pathname === '/api/timeline/bucket') { const l = st.buckets[url.searchParams.get('timeBucket').slice(0, 7)] || [], col = (f) => l.map(f);
      return json({ id: col((a) => uuid(a[0])), fileCreatedAt: col((a) => a[1]), localOffsetHours: col((a) => a[2]), isImage: col((a) => a[3]?.isImage ?? true), isTrashed: col((a) => !!a[3]?.isTrashed), visibility: col((a) => a[3]?.visibility || 'timeline'), city: col(() => 'Ville secrète'), latitude: col(() => 48.8), country: col(() => 'Pays') }); }
    return new Response(JPEG, { headers: { 'Content-Type': st.type } });
  };
  return st;
}
const records = () => { const l = []; return { l, record: (e) => l.push(e) }; };
const at = (q) => new URL(`https://box/home/x${q}`);

test('photos: the past years on this day, by the clock of the place; no archive, no bin, no video, no place', async () => {
  const st = immich(), audit = records(), p = createPhotos({ source: new ImmichView({ url: 'http://immich', view_key: 'view-key' }, st.fetch), audit, day: () => '2026-12-25' });
  const r = await p.handle('photos', at('')), ids = (l) => l.map((i) => Number(i.k.slice(24, 36)));
  assert.equal(r.code, 200); assert.deepEqual(r.body.months.map((m) => m.month), ['2026-12', '2025-12', '2024-07', '2020-12']);
  assert.deepEqual(r.body.memories.map((m) => [m.years, ids(m.items)]), [[1, [2, 3]], [6, [5]]], 'number 3 was taken after midnight there');
  assert.doesNotMatch(JSON.stringify(r.body), /secr|48\.8|Pays/); const before = st.asked.length; await p.handle('photos', at('')); assert.equal(st.asked.length, before, 'asked once');
  const month = await p.handle('photos', at('?month=2025-12')); assert.deepEqual(month.body.items.map((i) => [ids([i])[0], i.day, i.video]), [[4, '2025-12-25', true], [2, '2025-12-25', undefined], [3, '2025-12-25', undefined]]);
  for (const bad of ['2025-13', '2025-1', '../x', '']) assert.equal((await p.handle('photos', at(`?month=${bad}`))).code, 400);
  assert.deepEqual(audit.l.map((e) => e.args), [{ memories: 3 }, { memories: 3 }, { month: '2025-12', photos: 3 }]);
});

test('photos: an image opens with its mark only, reduced, and only if it is one', async () => {
  const st = immich(), p = createPhotos({ source: new ImmichView({ url: 'http://immich', view_key: 'view-key' }, st.fetch), audit: records(), day: () => '2026-12-25' }), photo = async (q) => { const res = answer(), r = await p.handle('photo', at(q), res); res.leave(); return r; };
  const { k } = (await p.handle('photos', at('?month=2024-07'))).body.items[0]; st.asked.length = 0;
  let r = await photo(`?k=${k}`); assert.deepEqual([r.code, r.type, r.body.equals(JPEG)], [200, 'image/jpeg', true]);
  await photo(`?k=${k}&size=preview`); await photo(`?k=${k}&size=fullsize`);
  assert.deepEqual(st.asked.map((a) => a.split('size=')[1]), ['thumbnail', 'preview', 'thumbnail'], 'never the original');
  st.asked.length = 0; for (const bad of ['', uuid(6), k.replace(uuid(9), uuid(6)), `../${k}`, `${uuid(9)}.${'A'.repeat(22)}`]) assert.equal((await photo(`?k=${encodeURIComponent(bad)}`)).code, 404, bad);
  assert.equal(st.asked.length, 0, 'Immich is not even asked');
  st.type = 'image/svg+xml'; assert.equal((await photo(`?k=${k}`)).code, 502); st.type = 'image/jpeg';
  st.down = true; r = await p.handle('photos', at('')); assert.equal(r.code, 502); assert.doesNotMatch(JSON.stringify(r.body), /view-key|immich/i); st.down = false; assert.equal((await p.handle('photos', at(''))).code, 200, 'a failure is not kept');
});

const tick = (ms = 5) => new Promise((r) => setTimeout(r, ms));
/** An answer to a phone: `leave()` when all of it is gone, or the phone hung up. */
const answer = () => Object.assign(new EventEmitter(), { closed: false, destroyed: false, leave() { this.closed = true; this.emit('close'); }, destroy() { this.destroyed = true; this.leave(); } });

test('photos: each waits for its turn, given back when the image has left, not when it is ready', async () => {
  let asked = 0; const source = { key: 'x', month: async () => [{ id: uuid(1), day: '2024-07-01' }], image: async () => { asked++; return { data: JPEG, type: 'image/jpeg' }; } };
  const p = createPhotos({ source, audit: records(), slow: 400 }), { k } = (await p.handle('photos', at('?month=2024-07'))).body.items[0], one = (still) => { const res = answer(); return { res, r: p.handle('photo', at(`?k=${k}`), res, still) }; };
  const all = Array.from({ length: 12 }, () => one()); await tick(); assert.equal(asked, 6, 'six ready, none taken yet: the seventh waits');
  all[0].res.leave(); await tick(); assert.equal(asked, 7);
  all[11].res.leave(); all.slice(1, 6).forEach((x) => x.res.leave()); await tick(); assert.equal(asked, 11, 'the last one hung up while waiting: not asked for nothing'); assert.equal(await all[11].r, null);
  all.slice(6, 11).forEach((x) => x.res.leave()); await tick();
  const slow = Array.from({ length: 6 }, () => one()), next = one(); await tick(); assert.equal(asked, 17); await tick(900); assert.ok(slow.every((x) => x.res.destroyed), 'a phone that takes nothing is cut off'); assert.equal((await next.r).code, 200); next.res.leave(); await tick();
  let paired = true; const held = Array.from({ length: 6 }, () => one()), last = one(() => paired); await tick(); paired = false; held.forEach((x) => x.res.leave()); assert.equal((await last.r).code, 401, 'removed while it waited'); last.res.leave();
  const after = one(); assert.equal((await after.r).code, 200, 'no place lost'); after.res.leave();
});

test('photos: an Immich that is stuck lets go, before or in the middle of an image', async (t) => {
  const awake = setInterval(() => {}, 1000); t.after(() => clearInterval(awake)); // AbortSignal.timeout does not keep Node running, and here no connection does
  for (const stuck of ['answer', 'body']) {
    const f = (u, { signal }) => (stuck === 'answer' ? new Promise((_, no) => signal.addEventListener('abort', () => no(signal.reason))) : Promise.resolve(new Response(new ReadableStream({ start(c) { c.enqueue(JPEG); signal.addEventListener('abort', () => c.error(signal.reason)); } }), { headers: { 'Content-Type': 'image/jpeg' } })));
    const view = new ImmichView({ url: 'http://immich', view_key: 'view-key' }, f, 30), p = createPhotos({ source: { key: 'x', month: async () => [{ id: uuid(1), day: '2024-07-01' }], image: (...a) => view.image(...a) }, audit: records() });
    const { k } = (await p.handle('photos', at('?month=2024-07'))).body.items[0], rs = await Promise.all(Array.from({ length: 12 }, async () => { const res = answer(), r = await p.handle('photo', at(`?k=${k}`), res); res.leave(); return r.code; }));
    assert.deepEqual([...new Set(rs)], [502], stuck);
  }
});

test('photos: household phones told so when connected; not a member, not an older phone, not a removed one', async () => {
  const cfg = loadConfig({ demo: true }), app = buildApp(cfg, { log: () => {} }), devices = new Devices(dir), album = new ImmichView({ url: 'http://immich', view_key: 'view-key' }, immich().fetch);
  const home = createHome({ home: { ...parseHome({ photos: true }), state_dir: dir }, principals: [{ id: null, sources: {} }, { id: 'camille', sources: {} }], policy: cfg.policy, audit: app.audit, album });
  const s = createHttpServer({ server: app.server, token: 't'.repeat(40), sources: app.sources, cfg: { http: {} }, home }); await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${s.address().port}`, connect = async (...a) => (await fetch(base + '/home/pair', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base }, body: JSON.stringify({ code: devices.newCode(...a) }) })).headers.get('set-cookie').split(';')[0];
  const get = (p, Cookie) => fetch(`${base}/home/${p}`, { headers: Cookie ? { Cookie } : {} });
  try {
    const mine = await connect(null, false, true), { k } = (await (await get('photos?month=2024-07', mine)).json()).items[0], img = await get(`photo?k=${k}`, mine);
    assert.equal((await (await get('data', mine)).json()).photos, true); assert.equal(img.status, 200); assert.equal(img.headers.get('content-type'), 'image/jpeg'); assert.equal(img.headers.get('cache-control'), 'no-store'); assert.match(img.headers.get('content-security-policy'), /default-src 'none'/);
    for (const [other, says] of [[await connect('camille', false, true), undefined], [await connect(null), 'again']]) { assert.equal((await (await get('data', other)).json()).photos, says, 'an older phone is told what to do, a member nothing'); assert.equal((await get('photos', other)).status, 403); assert.equal((await get(`photo?k=${k}`, other)).status, 403); }
    assert.equal((await get(`photo?k=${k}`)).status, 401); devices.remove(devices.find(mine.split('=')[1]).id); assert.equal((await get(`photo?k=${k}`, mine)).status, 401);
  } finally { s.close(); }
});

test('photos: off by default, and never with the key of the AI', () => {
  assert.equal(parseHome({}).photos, false); const file = path.join(dir, 'c.json'); fs.writeFileSync(file, JSON.stringify({ immich: { url: 'http://immich' } }));
  assert.throws(() => loadConfig({ file, env: { HEARTHOLD_IMMICH_API_KEY: 'a', HEARTHOLD_IMMICH_VIEW_KEY: 'a' } }), /a key of its own/);
  assert.equal(loadConfig({ file, env: { HEARTHOLD_IMMICH_API_KEY: 'a' } }).immich.view_key, null);
});
