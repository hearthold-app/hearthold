import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import tls from 'node:tls';
import { loadConfig } from '../src/config.mjs';
import { buildApp } from '../src/app.mjs';
import { createHttpServer } from '../src/http.mjs';
import { Policy } from '../src/privacy.mjs';
import { addMonths, today } from '../src/dates.mjs';
import { createHome, Devices, pairLink, parseHome } from '../src/home.mjs';

const TOKEN = 'x'.repeat(40);
let srv, base, dir, devices, app;
before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'home-'));
  const cfg = loadConfig({ demo: true });
  cfg.home = { ...parseHome({ enabled: true, links: [{ name: 'Papiers', url: 'https://box:8443' }] }), state_dir: dir };
  app = buildApp(cfg, { log: () => {} });
  devices = new Devices(dir);
  srv = createHttpServer({ server: app.server, token: TOKEN, sources: app.sources, cfg, home: createHome({ home: cfg.home, principals: app.principals, policy: cfg.policy, audit: app.audit }) });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${srv.address().port}`;
});
after(() => { srv.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const pair = (code, headers = {}) => fetch(base + '/home/pair', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base, 'User-Agent': 'Mozilla (iPhone)', ...headers }, body: JSON.stringify({ code }) });
const cookieOf = (r) => r.headers.get('set-cookie').split(';')[0];
const data = (Cookie) => fetch(base + '/home/data', { headers: { Cookie } });
const connect = async (member) => cookieOf(await pair(devices.newCode(member)));

test('home: the page is open, holds no data and allows nothing foreign', async () => {
  const r = await fetch(base + '/home', { redirect: 'manual' });
  assert.equal(r.status, 308); assert.equal(r.headers.get('location'), '/home/');
  for (const f of ['', 'app.mjs', 'start.mjs', 'visit.mjs', 'sw.mjs', 'style.css', 'ask.mjs', 'push.mjs', 'ui.mjs', 'manifest.webmanifest', 'icon-180.png', 'icon-512.png']) assert.equal((await fetch(`${base}/home/${f}`)).status, 200, f);
  const page = await fetch(base + '/home/');
  assert.match(page.headers.get('content-security-policy'), /^default-src 'none'; script-src 'self';/);
  assert.doesNotMatch(page.headers.get('content-security-policy'), /unsafe/);
  assert.equal((await fetch(base + '/home/../src/cli.mjs')).status, 404);
  assert.equal((await fetch(base + '/home/constructor')).status, 404);
  assert.equal((await fetch(base + '/home/data')).status, 401);
  const app = ['app', 'start', 'visit'].map((f) => fs.readFileSync(new URL(`../src/home/${f}.mjs`, import.meta.url), 'utf8')).join('\n');
  assert.doesNotMatch(app, /innerHTML|insertAdjacentHTML|document\.write|localStorage/);
  assert.doesNotMatch(fs.readFileSync(new URL('../src/home/sw.mjs', import.meta.url), 'utf8').match(/SHELL = \[.*\]/)[0], /data/);
});

test('home: the link holds the fingerprint of the authority, for the Hearthold application', () => {
  const pem = tls.rootCertificates[0], der = Buffer.from(pem.replace(/-----.*?-----|\s/g, ''), 'base64');
  assert.equal(pairLink('https://192.168.1.20:8444', 'ABCDE-23456', pem), `https://192.168.1.20:8444/home/#ABCDE-23456.${crypto.createHash('sha256').update(der).digest('base64url')}`);
  assert.equal(pairLink('https://box.example.org', 'ABCDE-23456'), 'https://box.example.org/home/#ABCDE-23456');
  assert.throws(() => pairLink('https://box', 'ABCDE-23456', 'not a certificate'));
});

test('home: the code works once, by POST from the page only', async () => {
  const code = devices.newCode(null);
  assert.equal((await fetch(`${base}/home/pair?code=${code}`)).status, 405, 'a preview of the link does not use it');
  assert.equal((await pair(code, { Origin: 'https://evil.example' })).status, 403);
  assert.equal((await pair(code, { Origin: 'null' })).status, 403);
  assert.equal((await pair(code, { 'Content-Type': 'text/plain' })).status, 403);
  const both = await Promise.all([pair(code), pair(code.toLowerCase().replace('-', ' '))]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 401], 'two requests at the same time: one device');
  assert.match(both.find((r) => r.ok).headers.get('set-cookie'), /^__Secure-hearthold_home=[0-9a-f]{8}\.[\w-]{43}; Path=\/home\/; Max-Age=15552000; Secure; HttpOnly; SameSite=Strict$/);
});

test('home: a code dies after five wrong ones, after five minutes, or when another is made', async () => {
  let code = devices.newCode(null);
  for (let i = 0; i < 5; i++) assert.equal((await pair('AAAAA-AAAA' + (2 + i))).status, 401);
  assert.equal((await pair(code)).status, 401);
  code = devices.newCode(null);
  fs.writeFileSync(devices.pairing, JSON.stringify({ ...JSON.parse(fs.readFileSync(devices.pairing, 'utf8')), expires: Date.now() - 1 }));
  assert.equal((await pair(code)).status, 401);
  const first = devices.newCode(null); devices.newCode(null);
  assert.equal((await pair(first)).status, 401);
  assert.equal((await pair(undefined)).status, 401);
});

test('home: the week and the deadlines, under the privacy rules', async () => {
  const r = await data(await connect(null)), text = await r.text(), d = JSON.parse(text);
  assert.equal(r.status, 200); assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.ok(d.events.some((e) => e.title === 'Dentiste Sacha') && d.events.some((e) => e.busy));
  assert.ok(d.deadlines.some((e) => /Taxe foncière/.test(e.title)));
  assert.deepEqual(d.links, [{ name: 'Papiers', url: 'https://box:8443/' }]);
  const tax = d.deadlines.find((e) => /Taxe foncière/.test(e.title)), paid = d.deadlines.find((e) => e.kind === 'payment');
  assert.deepEqual([tax.kind, tax.label, tax.name], ['paper', 'Date limite de paiement', 'Taxe foncière 2026']);
  assert.ok(paid.amount > 0 && paid.currency === 'EUR' && paid.title.startsWith(paid.name));
  assert.doesNotMatch(text, /psychologue|Bulletin de salaire|cardiologie/);
});

test('home: a member sees their own things; removed from the configuration, nothing', async () => {
  const cookie = await connect('camille'), d = await (await data(cookie)).json();
  const all = await (await data(await connect(null))).json();
  assert.ok(d.deadlines.length < all.deadlines.length, 'narrower than the household');
  const i = app.principals.findIndex((p) => p.id === 'camille'), [gone] = app.principals.splice(i, 1);
  assert.equal((await data(cookie)).status, 401);
  app.principals.splice(i, 0, gone);
  assert.equal((await data(cookie)).status, 401, 'and the device is forgotten');
});

test('home: the cookie opens nothing else, and the token of the AI does not open the home screen', async () => {
  const cookie = await connect(null);
  assert.equal((await fetch(base + '/mcp', { method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: '{}' })).status, 401);
  assert.equal((await fetch(base + '/home/data', { headers: { Authorization: `Bearer ${TOKEN}` } })).status, 401);
  assert.equal((await data(cookie.slice(0, -1) + (cookie.endsWith('A') ? 'B' : 'A'))).status, 401);
  assert.equal((await data('__Secure-hearthold_home=../../../x.' + 'a'.repeat(43))).status, 401);
});

test('home: devices are listed, removed for good, and expire when unused', async () => {
  for (const d of devices.list()) devices.remove(d.id);
  const cookie = await connect('camille'), [d] = devices.list(), file = path.join(devices.dir, d.id + '.json');
  assert.equal(d.name, 'iPhone'); assert.equal(d.member, 'camille');
  assert.ok(!fs.readFileSync(file, 'utf8').includes(cookie.split('.')[1]), 'only a fingerprint is kept');
  const old = (days) => fs.utimesSync(file, new Date(), new Date(Date.now() - days * 864e5));
  old(170); assert.equal((await data(cookie)).status, 200);
  assert.ok(Date.now() - fs.statSync(file).mtimeMs < 60e3, 'used: good for 180 more days');
  old(181); assert.equal((await data(cookie)).status, 401); assert.equal(devices.list().length, 0);
  const again = await connect(null);
  assert.equal((await fetch(base + '/home/leave', { method: 'POST', headers: { Cookie: again, Origin: base, 'Content-Type': 'application/json' }, body: '{}' })).status, 200);
  assert.equal((await data(again)).status, 401);
  assert.equal(devices.remove('../../etc'), false);
});

test('home: the budget only when asked for, hidden categories never named', async () => {
  assert.equal((await (await data(await connect(null))).json()).budget, undefined, 'off by default');
  const home = { ...parseHome({ budget: true }), state_dir: dir }, day = today();
  const row = (category, amount, budgeted, group = null) => ({ month: day.slice(0, 7), category, group, income: amount > 0, account: 'J', account_id: 'j', amount: amount * 100, budgeted: budgeted && budgeted * 100, transactions: 1 });
  const finances = { async snapshot() { return { budget: 'B', currency: 'EUR', updated: day, accounts: [], link: null, rows: [row('Salaire', 2000), row('Courses', -350, 300), row('Loisirs', -20, 100), row('Psy', -90, 50, 'Santé')] }; } };
  const s = createHttpServer({ server: app.server, token: TOKEN, sources: app.sources, cfg: { http: {} },
    home: createHome({ home, principals: [{ id: null, sources: { finances } }, { id: 'camille', sources: { finances } }], policy: new Policy({ finances: { hidden_categories: ['Santé'] } }), audit: app.audit }) });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const text = await (await fetch(`http://127.0.0.1:${s.address().port}/home/data`, { headers: { Cookie: cookieOf(await pair(devices.newCode(null, false, false, true))) } })).text();
  const member = await (await fetch(`http://127.0.0.1:${s.address().port}/home/data`, { headers: { Cookie: await connect('camille') } })).json();
  s.close();
  assert.equal(member.budget, undefined, 'phones of the whole household only');
  assert.deepEqual(JSON.parse(text).budget, { currency: 'EUR', as_of: day, spent: 460, received: 2000, over: [{ name: 'Courses', by: 50 }] });
  assert.doesNotMatch(text, /Psy|Santé|masked/);
  assert.throws(() => parseHome({ budget: 'yes' }), /home.budget/);
});

test('home: the first steps, only in a house where nothing is yet', async () => {
  const get = async (sources) => {
    const s = createHttpServer({ server: app.server, token: TOKEN, sources: app.sources, cfg: { http: {} }, home: createHome({ home: { ...parseHome({}), state_dir: dir }, principals: [{ id: null, sources }], policy: new Policy({}), audit: app.audit }) });
    await new Promise((r) => s.listen(0, '127.0.0.1', r));
    try { return (await (await fetch(`http://127.0.0.1:${s.address().port}/home/data`, { headers: { Cookie: await connect(null) } })).json()).fresh; } finally { s.close(); }
  };
  const documents = (docs) => ({ async recent(n) { if (docs === null) throw new Error('down'); return docs.slice(0, n); }, async withDeadlines() { return []; } });
  assert.equal(await get({ documents: documents([]) }), true);
  assert.equal(await get({ documents: documents([{ id: 1 }]) }), undefined, 'one paper is enough');
  assert.equal(await get({ documents: documents(null) }), undefined, 'a source that does not answer is not an empty house');
  assert.equal(await get({ documents: { ...documents([]), async withDeadlines() { throw new Error('down'); } } }), undefined);
  assert.equal(await get({}), undefined, 'without papers, nobody knows');
});

test('home: the state of the box, for the phones of the whole household only', async () => {
  const file = path.join(dir, 'health.json'), at = Math.floor(Date.now() / 1000);
  fs.writeFileSync(file, JSON.stringify({ checked: at, problems: ['app-wallos'], backup: { set: true, waiting: false, last: at }, update: { auto: true, last: at }, disk: { total_mb: 2048, free_mb: 1024 } }));
  const get = async (member, health_file) => {
    const s = createHttpServer({ server: app.server, token: TOKEN, sources: app.sources, cfg: { http: {} }, home: createHome({ home: { ...parseHome({}), state_dir: dir, health_file }, principals: [{ id: null, sources: {} }, { id: 'camille', sources: {} }], policy: new Policy({}), audit: app.audit }) });
    await new Promise((r) => s.listen(0, '127.0.0.1', r));
    try { return await (await fetch(`http://127.0.0.1:${s.address().port}/home/data`, { headers: { Cookie: await connect(member) } })).json(); } finally { s.close(); }
  };
  assert.deepEqual((await get(null, file)).box.apps, { state: 'down', down: ['subscriptions'] });
  assert.ok(!('box' in await get('camille', file)), 'never the phone of one member');
  assert.ok(!('box' in await get(null, null)), 'Hearthold without a box says nothing of it');
  assert.equal((await get(null, path.join(dir, 'none.json'))).box, null, 'not checked yet');
});

test('home: off by default, settings checked', () => {
  const file = path.join(dir, 'real.json');
  fs.writeFileSync(file, JSON.stringify({ wallos: { db: 'wallos.db' } }));
  assert.equal(loadConfig({ file }).home.enabled, false);
  assert.throws(() => parseHome({ public_url: 'http://box' }), /https/);
  assert.throws(() => parseHome({ links: [{ name: 'x', url: 'javascript:alert(1)' }] }), /http or https/);
  assert.throws(() => parseHome({ enable: true }), /unknown setting/);
});

test('demo: the screen opens without a code, on the invented household only, and nothing can be sent to it', async () => {
  const cfg = loadConfig({ demo: true });
  assert.equal(cfg.home.enabled, true);
  const demo = buildApp(cfg, { log: () => {} });
  const s = createHttpServer({ server: demo.server, token: TOKEN, sources: demo.sources, cfg, home: createHome({ home: cfg.home, principals: demo.principals, policy: cfg.policy, audit: demo.audit, demo: true }) });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const at = `http://127.0.0.1:${s.address().port}`;
  try {
    const r = await fetch(at + '/home/data'), d = await r.json();
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('set-cookie'), null);
    assert.equal(d.demo, true);
    const q = await fetch(at + '/home/ask', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: at }, body: JSON.stringify({ turns: [{ role: 'user', content: 'Quand finit mon assurance ?' }] }) });
    assert.match((await q.json()).text, /assurance/i);
    assert.equal(fs.existsSync(path.join(cfg.home.state_dir, 'assistant.json')), false, 'the demo writes nothing');
    assert.ok(d.deadlines.length && d.budget.spent);
    assert.ok(d.deadlines.every((e) => !e.link), 'the addresses of the demo lead nowhere');
    const p = await fetch(at + '/home/deposit', { method: 'POST', headers: { Origin: at, 'Content-Type': 'application/octet-stream' }, body: 'x' });
    assert.equal(p.status, 403);
    assert.equal((await fetch(at + '/mcp', { method: 'POST' })).status, 401, 'the AI still needs its token');
  } finally { s.close(); }
});

test('home: a confidential paper gives its date only, and the AI gets no new field', async () => {
  const documents = { async withDeadlines() { return [{ id: 7, type: 'Bulletin de salaire', title: 'Paie secrète', deadline: today(), deadline_label: 'Objet secret', tags: [], correspondent: 'Employeur secret' }]; } };
  const policy = { rules: { reminders: {} }, classify: () => ({ sensitive: true }), reminderDays: () => 7 };
  const s = createHttpServer({ server: app.server, token: TOKEN, sources: app.sources, cfg: { http: {} }, home: createHome({ home: { ...parseHome({}), state_dir: dir }, principals: [{ id: null, sources: { documents } }], policy, audit: app.audit }) });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const text = await (await fetch(`http://127.0.0.1:${s.address().port}/home/data`, { headers: { Cookie: await connect(null) } })).text();
  s.close();
  assert.deepEqual(JSON.parse(text).deadlines, [{ date: today(), title: null, kind: 'paper' }]);
  assert.doesNotMatch(text, /secr/i);
  const { buildTools } = await import('../src/tools.mjs');
  const r = await buildTools({ ...app.sources, policy: loadConfig({ demo: true }).policy, audit: app.audit }).find((t) => t.name === 'upcoming_deadlines').run({ days: 30 });
  assert.ok(r.deadlines.some((e) => e.source === 'subscriptions') && r.deadlines.every((e) => !('pay' in e)));
});

test('home: a device is cut off from another one, by the whole household only', async () => {
  for (const d of devices.list()) devices.remove(d.id);
  const mine = await connect(null), me = devices.list()[0].id, lost = await connect(null), id = devices.list().map((d) => d.id).find((x) => x !== me), member = await connect('camille');
  const post = (cookie, body, headers = {}) => fetch(base + '/home/unpair', { method: 'POST', headers: { Cookie: cookie, Origin: base, 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) }).then((r) => r.status);
  const seen = await (await fetch(base + '/home/privacy', { headers: { Cookie: mine } })).json();
  assert.equal(seen.devices.find((d) => d.me).id, undefined, 'this phone is not offered to cut itself off');
  assert.ok(seen.devices.some((d) => d.id === id && d.since));
  assert.equal(await post(member, { id }), 403);
  assert.equal(await post('', { id }), 401);
  assert.equal(await post(mine, { id }, { Origin: 'https://elsewhere.example' }), 403);
  assert.equal((await fetch(`${base}/home/unpair?id=${id}`, { headers: { Cookie: mine } })).status, 405, 'a link cuts nothing');
  for (const bad of [{ id: me }, { id: '../../etc' }, { id: 7 }, {}]) assert.equal(await post(mine, bad), 400);
  assert.equal((await data(lost)).status, 200, 'nothing was cut so far');
  assert.equal(await post(mine, { id }), 200);
  assert.equal((await data(lost)).status, 401);
  assert.equal((await data(mine)).status, 200);
  assert.equal(await post(lost, { id: me }), 401, 'the lost phone cannot cut the others');
});

test('home: two phones that cut each other off at the same time: one of them stays', async () => {
  for (let i = 0; i < 5; i++) {
    for (const d of devices.list()) devices.remove(d.id);
    const a = await connect(null), ida = devices.list()[0].id, b = await connect(null), idb = devices.list().map((d) => d.id).find((x) => x !== ida);
    const cut = (cookie, id) => fetch(base + '/home/unpair', { method: 'POST', headers: { Cookie: cookie, Origin: base, 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) }).then((r) => r.status);
    assert.deepEqual((await Promise.all([cut(a, idb), cut(b, ida)])).sort(), [200, 401]);
    assert.equal(devices.list().length, 1);
  }
});

test('home: a phone cut off while its own request is still arriving cuts nobody', async () => {
  for (const d of devices.list()) devices.remove(d.id);
  const lost = await connect(null), id = devices.list()[0].id; await connect(null);
  const other = devices.list().map((d) => d.id).find((x) => x !== id), { request } = await import('node:http'), body = JSON.stringify({ id: other });
  const code = await new Promise((done, failed) => {
    const r = request(base + '/home/unpair', { method: 'POST', headers: { Cookie: lost, Origin: base, 'Content-Type': 'application/json', 'Content-Length': body.length } }, (x) => { x.resume(); done(x.statusCode); });
    r.on('error', failed); r.write(body.slice(0, 5)); setTimeout(() => { devices.remove(id); r.end(body.slice(5)); }, 200);
  });
  assert.equal(code, 401); assert.deepEqual(devices.list().map((d) => d.id), [other]);
});

test('home: the budget page gives totals by category, to the whole household only, and never names a hidden one', async () => {
  const day = today(), months = [0, 1, 2, 3, 4].map((n) => addMonths(day.slice(0, 7) + '-01', -n).slice(0, 7));
  const row = (month, category, amount, budgeted, group = null) => ({ month, category, group, income: amount > 0, account: 'J', account_id: 'j', amount: amount * 100, budgeted: budgeted && budgeted * 100, transactions: 1, payee: 'Boucher Durand' });
  const rows = months.flatMap((m, i) => [row(m, 'Salaire', 2000), row(m, 'Courses', i ? -300 : -450, 400), row(m, 'Psy', -90, 50, 'Santé'), row(m, null, -10)]);
  let slow = null;
  const finances = { async snapshot() { slow?.(); return { budget: 'B', currency: 'EUR', updated: day, accounts: [], link: null, rows }; } };
  const open = async (budget) => {
    const s = createHttpServer({ server: app.server, token: TOKEN, sources: app.sources, cfg: { http: {} },
      home: createHome({ home: { ...parseHome({ budget }), state_dir: dir }, principals: [{ id: null, sources: { finances } }, { id: 'camille', sources: { finances } }], policy: new Policy({ finances: { hidden_categories: ['Santé'] } }), audit: app.audit }) });
    await new Promise((r) => s.listen(0, '127.0.0.1', r));
    return { s, get: (cookie) => fetch(`http://127.0.0.1:${s.address().port}/home/budget`, { headers: cookie ? { Cookie: cookie } : {} }) };
  };
  const mine = cookieOf(await pair(devices.newCode(null, false, false, true))), before = await connect(null), on = await open(true), off = await open(false);
  const r = await on.get(mine), text = await r.text(), b = JSON.parse(text);
  const refused = [(await on.get(await connect('camille'))).status, (await on.get()).status, (await off.get(mine)).status, (await on.get(before)).status];
  const { port } = on.s.address();
  const cut = cookieOf(await pair(devices.newCode(null, false, false, true))), id = devices.find(cut.split('=')[1]).id;
  slow = () => devices.remove(id); refused.push((await on.get(cut)).status); slow = null;
  const cut2 = cookieOf(await pair(devices.newCode(null, false, false, true))), id2 = devices.find(cut2.split('=')[1]).id;
  slow = () => devices.remove(id2); refused.push((await fetch(`http://127.0.0.1:${port}/home/data`, { headers: { Cookie: cut2 } })).status); slow = null;
  on.s.close(); off.s.close();
  assert.deepEqual(refused, [403, 401, 403, 403, 401, 401], 'a member, nobody, turned off, connected before, cut while the budget or the home page was read');
  assert.equal(b.months.length, 5, 'a month with nothing in it is left out');
  assert.equal(b.months[0].partial, true);
  assert.deepEqual(b.months[0].lines.map((l) => [l.name, l.masked, l.spent, l.left]), [['Courses', undefined, 450, -50], [undefined, true, 90, -40], [undefined, undefined, 10, undefined]]);
  assert.doesNotMatch(text, /Psy|Santé|masked\)|Boucher/);
});

test('home: a phone that only asks by itself falls asleep, then is forgotten; one that is used does not', async () => {
  const state = fs.mkdtempSync(path.join(os.tmpdir(), 'home-')), own = new Devices(state), DAY = 864e5;
  const s = createHttpServer({ server: app.server, token: TOKEN, sources: app.sources, cfg: { http: {} }, home: createHome({ home: { ...parseHome({ notifications: true }), state_dir: state }, principals: app.principals, policy: loadConfig({ demo: true }).policy, audit: app.audit }) });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  try {
    const at = `http://127.0.0.1:${s.address().port}`, headers = { Origin: at, 'Content-Type': 'application/json' };
    const { id, cookie } = own.exchange(own.newCode(null), 'Android'), Cookie = `__Secure-hearthold_home=${cookie}`, file = path.join(state, 'devices', `${id}.json`);
    const push = (body) => fetch(`${at}/home/push`, { method: 'POST', headers: { ...headers, Cookie }, body: JSON.stringify(body) }).then((r) => r.status);
    const age = (days) => { const d = new Date(Date.now() - days * DAY); fs.utimesSync(file, d, d); }, days = () => Math.round((Date.now() - fs.statSync(file).mtimeMs) / DAY);
    assert.equal(await push({ app: true, lang: 'fr' }), 200);
    age(74); for (const body of [{ poll: true }, { seen: ['x'] }, { poll: true }]) assert.equal(await push(body), 200);
    assert.equal(days(), 74, 'asleep, whatever it asks');
    for (const [what, use] of [['the page', () => fetch(`${at}/home/data`, { headers: { Cookie } })], ['the choice of notifications', () => push({ app: true, lang: 'fr' })]]) { age(74); await use(); assert.equal(days(), 0, what); }
    age(181); assert.equal(await push({ poll: true }), 401); assert.ok(!fs.existsSync(file), 'forgotten');
  } finally { s.close(); fs.rmSync(state, { recursive: true, force: true }); }
});

test('home: with a full disk, a lost phone is cut off all the same, and the answer says so', async () => {
  const state = fs.mkdtempSync(path.join(os.tmpdir(), 'home-')), own = new Devices(state), logs = [], full = { record() { throw new Error('ENOSPC: no space left on device'); }, tail: () => [] };
  const s = createHttpServer({ server: app.server, token: TOKEN, sources: app.sources, cfg: { http: {} }, home: createHome({ home: { ...parseHome({}), state_dir: state }, principals: app.principals, policy: loadConfig({ demo: true }).policy, audit: { ...full, forClient: () => full }, log: (l) => logs.push(l) }) });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  try {
    const at = `http://127.0.0.1:${s.address().port}`, mine = own.exchange(own.newCode(null), 'Android'), lost = own.exchange(own.newCode(null), 'iPhone');
    const r = await fetch(`${at}/home/unpair`, { method: 'POST', headers: { Origin: at, 'Content-Type': 'application/json', Cookie: `__Secure-hearthold_home=${mine.cookie}` }, body: JSON.stringify({ id: lost.id }) });
    assert.equal(r.status, 200); assert.deepEqual(own.list().map((d) => d.id), [mine.id]);
    assert.match(logs.join(), /cut off, but this could not be written down: ENOSPC/);
  } finally { s.close(); fs.rmSync(state, { recursive: true, force: true }); }
});
