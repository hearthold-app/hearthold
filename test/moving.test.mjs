// « Moving in » from a phone, against a pretended Radicale that answers over HTTP: the reading runs in a thread of its own.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { createMoving } from '../src/moving.mjs';
import { Devices, createHome, parseHome } from '../src/home.mjs';
import { buildApp } from '../src/app.mjs';
import { createHttpServer } from '../src/http.mjs';
import { loadConfig } from '../src/config.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hh-moving-')); test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
const ics = (n, name = 'Famille') => Buffer.from(['BEGIN:VCALENDAR', 'VERSION:2.0', `X-WR-CALNAME:${name}`, ...Array.from({ length: n }, (_, i) => ['BEGIN:VEVENT', `UID:${name}${i}@x`, `DTSTART:202601${String((i % 28) + 1).padStart(2, '0')}T100000Z`, `SUMMARY:Sortie ${i}`, 'END:VEVENT']).flat(), 'END:VCALENDAR', ''].join('\r\n'));
const etag = (b) => `"${createHash('sha256').update(b).digest('hex').slice(0, 12)}"`;
async function radicale() {
  const st = { store: new Map(), auth: new Set(), refuse: () => 0, hold: null, down: false };
  const s = http.createServer(async (req, res) => {
    let body = ''; for await (const c of req) body += c;
    const [, user, place, item] = req.url.split('/'), id = `${user}/${place}`, end = (code, text = '') => { res.writeHead(code); res.end(text); };
    st.auth.add(Buffer.from(req.headers.authorization.slice(6), 'base64').toString()); if (st.down) return end(500);
    if (req.method === 'PROPFIND') return st.store.has(id) ? end(207, [...st.store.get(id)].map(([k, v]) => `<href>/${id}/${k}</href><getetag>${etag(v).replaceAll('"', '&quot;')}</getetag>`).join('')) : end(404);
    if (req.method.startsWith('MK')) { st.store.set(id, new Map()); return end(201); }
    if (req.method === 'REPORT') return end(207);
    if (req.method === 'DELETE') {
      if (st.refuse('')) return end(500); if (!item) { assert.equal(st.store.get(id).size, 0, 'only an empty calendar goes'); st.store.delete(id); return end(200); }
      if (req.headers['if-match'] !== etag(st.store.get(id).get(item))) return end(412); st.store.get(id).delete(item); return end(200);
    }
    assert.equal(req.method, 'PUT'); assert.equal(req.headers['if-none-match'], '*');
    if (st.hold) await st.hold; const no = st.refuse(body); if (no) return end(no); if (st.slow) await new Promise((ok) => setTimeout(ok, st.slow)); st.store.get(id).set(item, body); res.setHeader('ETag', etag(body)); end(201);
  });
  await new Promise((r) => s.listen(0, '127.0.0.1', r)); st.subjects = { calendars: { home: `http://127.0.0.1:${s.address().port}/famille/`, user: 'hearthold-import', password: 'p' } };
  st.count = () => [...st.store.values()].reduce((n, m) => n + m.size, 0); st.close = () => { s.closeAllConnections(); s.close(); }; return st;
}
const file = (buf, name = 'export.ics') => Object.assign(Readable.from(buf.length ? [buf.subarray(0, 9), buf.subarray(9)] : []), { headers: { 'x-file-name': encodeURIComponent(name), 'content-length': String(buf.length) } });
const until = async (f) => { for (let i = 0; i < 400; i++) { const r = f(); if (r) return r; await new Promise((ok) => setTimeout(ok, 15)); } assert.fail('too long'); };
let n = 0; const make = (o) => createMoving({ stateDir: path.join(dir, `s${n++}`), audit: records(), ...o });
const records = () => { const l = []; return { l, record: (e) => l.push(e) }; };

const done = (m, state = 'done') => until(() => { const s = m.state('tel').body; return s.state === state && s; });

test('moving in: the file is put away without a question, what did not arrive is told, and nothing arrives twice', async () => {
  const r = await radicale(), audit = records(), m = make({ subjects: r.subjects, audit });
  try {
    r.refuse = (b) => (/Sortie 7\r/.test(b) ? 400 : 0);
    const a = await m.bring(file(ics(30), 'Mes\u202e agendas.ics'), 'tel', 'calendars'); assert.deepEqual([a.code, a.body.state], [202, 'adding']);
    const d = await done(m); assert.deepEqual([d.report.missing, d.report.parts[0].arrived, d.report.parts[0].lost, d.report.parts[0].missing], [1, 29, 1, [{ title: 'Sortie 7', date: '20260108' }]]); assert.equal(r.count(), 29);
    assert.deepEqual([m.state('autre').body.state, m.state('autre').body.report], ['empty', undefined], 'what it holds is for the phone that brought it');
    assert.deepEqual(audit.l.at(-1).args, { device: 'tel', subject: 'calendars', items: 30, added: 29, missing: 1 }); assert.deepEqual([...r.auth], ['hearthold-import:p']);
    r.refuse = () => 0; await m.bring(file(ics(30)), 'tel', 'calendars'); assert.equal((await done(m)).report.fresh, 1, 'the same file: only what was missing');
    const again = await m.bring(file(ics(30)), 'tel', 'calendars'); assert.deepEqual([again.code, again.body.state, again.body.report.fresh, again.body.report.parts[0].arrived], [200, 'done', 0, 30], 'nothing to add');
    m.drop(again.body.id, 'autre'); assert.equal(m.state('tel').body.state, 'done', 'not by another phone'); m.drop(again.body.id, 'tel'); assert.equal(m.state('tel').body.state, 'empty');
  } finally { r.close(); }
});

test('moving in: undone, only what it added goes, and never what somebody edited since', async () => {
  const r = await radicale(), audit = records(), stateDir = path.join(dir, 'undo'), first = make({ subjects: r.subjects, stateDir });
  try {
    r.store.set('famille/import-other', new Map([['x.ics', 'mine']])); r.store.set('famille/ours', new Map([['y.ics', 'mine']]));
    await first.bring(file(ics(5)), 'tel', 'calendars'); await done(first); const place = [...r.store.keys()].at(-1);
    await first.bring(file(Buffer.concat([ics(12), ics(3, 'Vide')])), 'tel', 'calendars').then(() => done(first));
    // Another phone, after a restart of the box.
    const m = make({ subjects: r.subjects, stateDir, audit }), [last, before] = m.state('tel').body.earlier; assert.deepEqual([last.count + before.count, before.count, before.parts], [r.count() - 2, 5, [{ kind: 'calendar', name: 'Famille' }]]);
    const kept = fs.readdirSync(path.join(stateDir, 'moving')).map((f) => fs.readFileSync(path.join(stateDir, 'moving', f), 'utf8')).join(''); assert.doesNotMatch(kept, /Sortie|BEGIN/, 'nothing of the events on the disk');
    const [edited, moved] = [...r.store.get(place).keys()]; r.store.get(place).set(edited, 'changed on a phone'); r.store.get(place).delete(moved);
    assert.equal(m.undo('nope', 'tel').code, 410); assert.equal(m.undo(before.id, 'tel').code, 202); assert.deepEqual((await done(m, 'undone')).report, { removed: 3, kept: 1 });
    assert.equal(r.store.get(place).get(edited), 'changed on a phone'); assert.deepEqual(audit.l.at(-1), { tool: 'home_moving_undo', args: { device: 'tel', subject: 'calendars', removed: 3, kept: 1 } });
    assert.equal(m.undo(before.id, 'tel').code, 410, 'once'); let k = 0; r.refuse = () => (++k > 2 ? 500 : 0); m.undo(last.id, 'tel'); await done(m, 'undo-stopped');
    r.refuse = () => 0; assert.equal(m.undo(last.id, 'tel').code, 202); await done(m, 'undone'); assert.equal(r.store.get(place).size, 1); assert.deepEqual(m.state('tel').body.earlier, []);
    r.store.get(place).delete(edited); await m.bring(file(ics(2)), 'tel', 'calendars'); const d = await done(m); m.undo(d.id, 'tel'); await done(m, 'undone'); assert.equal(r.store.has(place), false, 'an empty calendar goes too');
    assert.deepEqual([r.store.get('famille/import-other').size, r.store.get('famille/ours').size], [1, 1]);
    let t = 0; const old = make({ subjects: r.subjects, now: () => t }); await old.bring(file(ics(2)), 'tel', 'calendars'); await done(old); assert.equal(old.state('x').body.earlier.length, 1); t = 31 * 864e5; assert.deepEqual(old.state('x').body.earlier, [], 'a month, no more');
  } finally { r.close(); }
});

test('moving in: cut on the way, it goes on from there, and all of it can be undone; one at a time', async () => {
  const r = await radicale(), m = make({ subjects: r.subjects });
  try {
    let n = 0; r.slow = 40; r.refuse = () => (++n === 13 ? 500 : 0); /* the others are still on their way */ const a = await m.bring(file(ics(40)), 'tel', 'calendars');
    const s = await done(m, 'stopped'); assert.ok(r.count() >= 12 && r.count() < 40); assert.doesNotMatch(JSON.stringify(s), /Radicale|http|127\.0\./); await new Promise((ok) => setTimeout(ok, 100)); assert.equal(s.earlier[0].count, r.count(), 'all that arrived can be undone');
    r.slow = 0; r.refuse = () => 0; let open; r.hold = new Promise((ok) => (open = ok)); assert.equal(m.resume(a.body.id, 'autre').code, 410); assert.equal(m.resume(a.body.id, 'tel').code, 202); assert.equal(m.resume(a.body.id, 'tel').code, 202, 'tapped twice');
    assert.equal(m.state('autre').body.state, 'busy'); assert.equal((await m.bring(file(ics(1)), 'autre', 'calendars')).code, 409); assert.equal(m.drop(a.body.id, 'tel').code, 409); assert.equal(m.undo(a.body.id, 'tel').code, 409);
    r.hold = null; open(); assert.equal((await done(m)).report.missing, 0); assert.equal(r.count(), 40); m.undo(a.body.id, 'autre'); await until(() => m.state('autre').body.state === 'undone'); assert.equal(r.count(), 0);
  } finally { r.close(); }
});

test('moving in: refused files, sizes before reading, a phone removed on the way', async () => {
  const r = await radicale(), m = make({ subjects: r.subjects, max: 200_000 });
  try {
    const said = async (b, ...a) => { const x = await m.bring(file(b), 'tel', 'calendars', ...a); return [x.code, x.body.code || x.body.error]; };
    const big = file(Buffer.alloc(300_000)); let read = false; big.on('data', () => (read = true)); big.pause(); assert.equal((await m.bring(big, 'tel', 'calendars')).code, 413); assert.equal(read, false, 'not even read');
    const lies = file(Buffer.alloc(300_000)); lies.headers['content-length'] = '10'; assert.equal((await m.bring(lies, 'tel', 'calendars')).code, 413);
    assert.deepEqual(await said(Buffer.from([0x1f, 0x8b, 8, 0, 0])), [422, 'tgz']); assert.deepEqual(await said(Buffer.from('PK\x03\x04garbage')), [422, 'archive-unreadable']); assert.deepEqual(await said(Buffer.from('<html>')), [422, 'nothing']); assert.deepEqual(await said(Buffer.alloc(0)), [422, 'nothing']);
    assert.equal((await m.bring(file(ics(1)), 'tel', 'photos')).code, 400); assert.equal((await m.bring(file(ics(1)), 'tel', 'constructor')).code, 400);
    const cut = Readable.from((async function* () { yield Buffer.from('BEGIN'); throw new Error('gone'); })()); cut.headers = {}; assert.equal((await m.bring(cut, 'tel', 'calendars')).code, 400); assert.equal(m.state('tel').body.state, 'empty', 'free again');
    assert.deepEqual(await said(ics(2), () => false), [401, 'not paired']); r.down = true; assert.deepEqual(await said(ics(2)), [502, 'not available']); r.down = false;
    let paired = true, t = 0; const audit = records(), g = make({ subjects: r.subjects, audit, now: () => (t += 3000) });
    r.refuse = () => { paired = r.count() < 5; return 0; }; await g.bring(file(ics(60, 'Autre')), 'tel', 'calendars', () => paired); await until(() => audit.l.length); assert.equal(audit.l[0].error, 'phone removed'); assert.equal(g.state('tel').body.state, 'empty'); assert.ok(r.count() < 60);
  } finally { r.close(); }
});

test('moving in: off by default; only phones of the whole household, from its own page', async () => {
  assert.equal(parseHome({}).moving, false);
  const f = path.join(dir, 'c.json'); fs.writeFileSync(f, JSON.stringify({ caldav: { url: 'http://r/famille/' }, home: { enabled: true, moving: true } })); assert.throws(() => loadConfig({ file: f, env: {} }), /CALDAV_IMPORT_PASSWORD/);
  const r = await radicale(), cfg = loadConfig({ demo: true }), app = buildApp(cfg, { log: () => {} }), devices = new Devices(dir);
  const serve = async (moving) => { const s = createHttpServer({ server: app.server, token: 't'.repeat(40), sources: app.sources, cfg: { http: {} }, home: createHome({ home: { ...parseHome({ moving }), state_dir: dir }, principals: [{ id: null, sources: {} }, { id: 'camille', sources: {} }], policy: cfg.policy, audit: app.audit, moveTo: r.subjects }) }); await new Promise((ok) => s.listen(0, '127.0.0.1', ok)); return s; };
  const s = await serve(true), off = await serve(false), base = `http://127.0.0.1:${s.address().port}`;
  const connect = async (member) => (await fetch(base + '/home/pair', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base }, body: JSON.stringify({ code: devices.newCode(member) }) })).headers.get('set-cookie').split(';')[0];
  const ask = (p, Cookie, body, headers = {}, at = base) => fetch(`${at}/home/${p}`, { method: body ? 'POST' : 'GET', body, headers: { ...(Cookie ? { Cookie } : {}), ...(body ? { Origin: at, 'Content-Type': 'application/octet-stream' } : {}), ...headers } });
  try {
    const mine = await connect(null), member = await connect('camille'), up = 'moving?subject=calendars';
    assert.equal((await (await ask('data', mine)).json()).moving, true); assert.ok(!('moving' in await (await ask('data', member)).json()));
    for (const p of ['moving', up]) assert.equal((await ask(p, member, p === up ? ics(1) : undefined)).status, 403); assert.equal((await ask(up, null, ics(1))).status, 401);
    assert.equal((await ask(up, mine, ics(1), { Origin: 'https://elsewhere.example' })).status, 403); assert.equal((await ask(up, mine, ics(1), { 'Content-Type': 'text/plain' })).status, 403); assert.equal((await ask('moving/undo', mine)).status, 405);
    const elsewhere = `http://127.0.0.1:${off.address().port}`; assert.equal((await ask(up, mine, ics(1), {}, elsewhere)).status, 403, 'off'); assert.ok(!('moving' in await (await ask('data', mine, null, {}, elsewhere)).json()));
    const l = await ask(up, mine, ics(3)); assert.equal(l.status, 202); const { id } = await l.json();
    for (let i = 0; i < 200 && (await (await ask('moving', mine)).json()).state !== 'done'; i++) await new Promise((ok) => setTimeout(ok, 15)); assert.equal(r.count(), 3);
    assert.equal((await ask('moving/undo', member, JSON.stringify({ id }), { 'Content-Type': 'application/json' })).status, 403); assert.equal((await ask('moving/undo', mine, JSON.stringify({ id }), { 'Content-Type': 'application/json' })).status, 202); await until(() => r.count() === 0);
  } finally { s.close(); off.close(); r.close(); }
});

test('moving in: the name of a calendar never goes to the journal', async () => {
  const said = [], s = http.createServer((q, a) => { q.resume(); a.writeHead(q.method === 'PROPFIND' ? 404 : 500).end(); }); await new Promise((r) => s.listen(0, '127.0.0.1', r));
  try {
    const m = make({ log: (l) => said.push(l), subjects: { calendars: { home: `http://127.0.0.1:${s.address().port}/famille/`, user: 'u', password: 'p' } } });
    await m.bring(file(ics(2, 'Oncologie')), 'tel', 'calendars'); await done(m, 'stopped');
    assert.equal(said.length, 1); assert.match(said[0], /HTTP 500/); assert.doesNotMatch(said[0], /Oncologie/);
  } finally { s.closeAllConnections(); s.close(); }
});
