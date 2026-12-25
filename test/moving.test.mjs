// « Moving in » from a phone, against a pretended Radicale that answers over HTTP: the reading runs in a thread of its own.
import test from 'node:test';
import assert from 'node:assert/strict';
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
async function radicale() {
  const st = { store: new Map(), auth: new Set(), refuse: () => 0, hold: null, down: false };
  const s = http.createServer(async (req, res) => {
    let body = ''; for await (const c of req) body += c;
    const [, user, place, item] = req.url.split('/'), id = `${user}/${place}`, end = (code, text = '') => { res.writeHead(code); res.end(text); };
    st.auth.add(Buffer.from(req.headers.authorization.slice(6), 'base64').toString()); if (st.down) return end(500);
    if (req.method === 'PROPFIND') return st.store.has(id) ? end(207, [...st.store.get(id).keys()].map((k) => `<href>/${id}/${k}</href>`).join('')) : end(404);
    if (req.method.startsWith('MK')) { st.store.set(id, new Map()); return end(201); }
    if (req.method === 'REPORT') return end(207);
    assert.equal(req.method, 'PUT'); assert.equal(req.headers['if-none-match'], '*');
    if (st.hold) await st.hold; const no = st.refuse(body); if (no) return end(no); st.store.get(id).set(item, body); end(201);
  });
  await new Promise((r) => s.listen(0, '127.0.0.1', r)); st.subjects = { calendars: { home: `http://127.0.0.1:${s.address().port}/famille/`, user: 'hearthold-import', password: 'p' } };
  st.count = () => [...st.store.values()].reduce((n, m) => n + m.size, 0); st.close = () => { s.closeAllConnections(); s.close(); }; return st;
}
const file = (buf, name = 'export.ics') => Object.assign(Readable.from(buf.length ? [buf.subarray(0, 9), buf.subarray(9)] : []), { headers: { 'x-file-name': encodeURIComponent(name), 'content-length': String(buf.length) } });
const until = async (f) => { for (let i = 0; i < 400; i++) { const r = f(); if (r) return r; await new Promise((ok) => setTimeout(ok, 15)); } assert.fail('too long'); };
const records = () => { const l = []; return { l, record: (e) => l.push(e) }; };

test('moving in: a look, then it adds, says what did not arrive, and nothing arrives twice', async () => {
  const r = await radicale(), audit = records(), m = createMoving({ subjects: r.subjects, audit });
  try {
    let a = await m.bring(file(ics(30), 'Mes\u202e agendas.ics'), 'tel', 'calendars'); assert.equal(a.code, 200);
    assert.deepEqual([a.body.state, a.body.name, a.body.look.fresh, a.body.look.parts[0].name, r.store.size], ['look', 'Mes agendas.ics', 30, 'Famille', 0], 'nothing written yet');
    assert.deepEqual(m.state('autre').body, { state: 'empty' }, 'what it holds is for the phone that brought it'); assert.equal(m.add(a.body.id, 'autre').code, 410); assert.equal(m.add('x', 'tel').code, 410);
    r.refuse = (b) => (/Sortie 7\r/.test(b) ? 400 : 0);
    assert.equal(m.add(a.body.id, 'tel').code, 202); assert.equal(m.add(a.body.id, 'tel').code, 200, 'tapped twice');
    const d = await until(() => { const s = m.state('tel').body; return s.state === 'done' && s; });
    assert.deepEqual([d.report.missing, d.report.parts[0].arrived, d.report.parts[0].lost, d.report.parts[0].missing], [1, 29, 1, [{ title: 'Sortie 7', date: '20260108' }]]); assert.equal(r.count(), 29);
    assert.deepEqual(audit.l.at(-1).args, { device: 'tel', subject: 'calendars', items: 30, added: 29, missing: 1 }); assert.deepEqual([...r.auth], ['hearthold-import:p']);
    r.refuse = () => 0; a = await m.bring(file(ics(30)), 'tel', 'calendars'); assert.equal(a.body.look.fresh, 1, 'the same file: only what was missing');
    assert.equal(m.drop(a.body.id, 'autre').code, 200); assert.equal(m.state('tel').body.state, 'look', 'not by another phone'); m.drop(a.body.id, 'tel'); assert.equal(m.state('tel').body.state, 'empty');
  } finally { r.close(); }
});

test('moving in: cut on the way, it goes on from there; one at a time', async () => {
  const r = await radicale(), m = createMoving({ subjects: r.subjects, audit: records() });
  try {
    const a = await m.bring(file(ics(40)), 'tel', 'calendars'); let n = 0; r.refuse = () => (++n > 12 ? 500 : 0); m.add(a.body.id, 'tel');
    const s = await until(() => { const x = m.state('tel').body; return x.state === 'stopped' && x; }); assert.ok(r.count() >= 12 && r.count() < 40); assert.doesNotMatch(JSON.stringify(s), /Radicale|http|127/);
    r.refuse = () => 0; let open; r.hold = new Promise((ok) => (open = ok)); assert.equal(m.add(a.body.id, 'tel').code, 202); await until(() => m.state('tel').body.state === 'adding');
    assert.deepEqual(m.state('autre').body, { state: 'busy' }); assert.equal((await m.bring(file(ics(1)), 'autre', 'calendars')).code, 409); assert.equal(m.drop(a.body.id, 'tel').code, 409);
    r.hold = null; open(); const d = await until(() => { const x = m.state('tel').body; return x.state === 'done' && x; }); assert.equal(d.report.missing, 0); assert.equal(r.count(), 40);
  } finally { r.close(); }
});

test('moving in: refused files, sizes before reading, a phone removed on the way', async () => {
  const r = await radicale(), m = createMoving({ subjects: r.subjects, audit: records(), max: 200_000 });
  try {
    const said = async (b, ...a) => { const x = await m.bring(file(b), 'tel', 'calendars', ...a); return [x.code, x.body.code || x.body.error]; };
    const big = file(Buffer.alloc(300_000)); let read = false; big.on('data', () => (read = true)); big.pause(); assert.equal((await m.bring(big, 'tel', 'calendars')).code, 413); assert.equal(read, false, 'not even read');
    const lies = file(Buffer.alloc(300_000)); lies.headers['content-length'] = '10'; assert.equal((await m.bring(lies, 'tel', 'calendars')).code, 413);
    assert.deepEqual(await said(Buffer.from([0x1f, 0x8b, 8, 0, 0])), [422, 'tgz']); assert.deepEqual(await said(Buffer.from('PK\x03\x04garbage')), [422, 'archive-unreadable']); assert.deepEqual(await said(Buffer.from('<html>')), [422, 'nothing']); assert.deepEqual(await said(Buffer.alloc(0)), [422, 'nothing']);
    assert.equal((await m.bring(file(ics(1)), 'tel', 'photos')).code, 400); assert.equal((await m.bring(file(ics(1)), 'tel', 'constructor')).code, 400);
    const cut = Readable.from((async function* () { yield Buffer.from('BEGIN'); throw new Error('gone'); })()); cut.headers = {}; assert.equal((await m.bring(cut, 'tel', 'calendars')).code, 400); assert.equal(m.state('tel').body.state, 'empty', 'free again');
    assert.deepEqual(await said(ics(2), () => false), [401, 'not paired']); r.down = true; assert.deepEqual(await said(ics(2)), [502, 'not available']); r.down = false;
    let paired = true, t = 0; const audit = records(), g = createMoving({ subjects: r.subjects, audit, now: () => (t += 3000) }), a = await g.bring(file(ics(60, 'Autre')), 'tel', 'calendars');
    r.refuse = () => { paired = r.count() < 5; return 0; }; g.add(a.body.id, 'tel', () => paired); await until(() => audit.l.length); assert.equal(audit.l[0].error, 'phone removed'); assert.equal(g.state('tel').body.state, 'empty'); assert.ok(r.count() < 60);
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
    assert.equal((await ask(up, mine, ics(1), { Origin: 'https://elsewhere.example' })).status, 403); assert.equal((await ask(up, mine, ics(1), { 'Content-Type': 'text/plain' })).status, 403); assert.equal((await ask('moving/add', mine)).status, 405);
    const elsewhere = `http://127.0.0.1:${off.address().port}`; assert.equal((await ask(up, mine, ics(1), {}, elsewhere)).status, 403, 'off'); assert.ok(!('moving' in await (await ask('data', mine, null, {}, elsewhere)).json()));
    const l = await (await ask(up, mine, ics(3))).json(); assert.equal(l.state, 'look'); const go = await ask('moving/add', mine, JSON.stringify({ id: l.id }), { 'Content-Type': 'application/json' }); assert.equal(go.status, 202);
    for (let i = 0; i < 200 && (await (await ask('moving', mine)).json()).state !== 'done'; i++) await new Promise((ok) => setTimeout(ok, 15)); assert.equal(r.count(), 3);
  } finally { s.close(); off.close(); r.close(); }
});
