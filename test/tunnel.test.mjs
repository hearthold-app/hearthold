import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { loadConfig } from '../src/config.mjs';
import { buildApp } from '../src/app.mjs';
import { createHome, Devices, parseHome } from '../src/home.mjs';
import { freeAddress, homeEntrance, writePeers } from '../src/tunnel.mjs';

const newKey = () => crypto.generateKeyPairSync('x25519').publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('base64');
async function box(t, opt = {}) {
  const clock = { ms: Date.now() }, place = { home: true };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hh-tunnel-')), file = path.join(dir, 'peers'), app = buildApp(loadConfig({ demo: true }), { log: () => {} }), devices = new Devices(dir, () => clock.ms);
  const principals = [...app.principals], home = createHome({ home: { ...parseHome({ enabled: true, notifications: true }), state_dir: dir }, now: () => clock.ms, atHome: async () => place.home, ...opt, principals, policy: app.principals[0].policy ?? loadConfig({ demo: true }).policy, audit: app.audit, tunnelFile: file });
  const srv = http.createServer((q, r) => home(q, r, new URL(q.url, 'http://x'))); await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  t.after(() => { srv.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${srv.address().port}`, post = (p, body, Cookie = '') => fetch(`${base}/home/${p}`, { method: 'POST', headers: { Origin: base, 'Content-Type': 'application/json', Cookie }, body: JSON.stringify(body) });
  const join = async (key, { member = null, away = true } = {}) => { const r = await post('pair', { code: devices.newCode(member, false, false, away), key }); return { status: r.status, address: (await r.json()).address, cookie: r.headers.get('set-cookie')?.split(';')[0] }; };
  const open = async (cookie) => (await fetch(`${base}/home/data`, { headers: { Cookie: cookie } })).json();
  return { clock, place, open, dir, file, devices, principals, home, post, base, join, list: () => fs.readFileSync(file, 'utf8') };
}

test('tunnel: the key goes with the device, whatever the way it goes', async (t) => {
  const b = await box(t), [k1, k2, k3, k4] = [newKey(), newKey(), newKey(), newKey()], { id: member } = b.principals[1];
  const one = await b.join(k1), two = await b.join(k2), three = await b.join(k3, { member }); await b.join(k4);
  assert.deepEqual([one.address, two.address, three.address], ['10.77.0.2', '10.77.0.3', '10.77.0.4']);
  assert.equal(b.list().trim().split('\n').length, 4);
  const id = (key) => fs.readdirSync(b.devices.dir).find((f) => fs.readFileSync(path.join(b.devices.dir, f), 'utf8').includes(key)).slice(0, 8);
  // On the phone.
  assert.equal((await b.post('leave', {}, two.cookie)).status, 200); assert.ok(!b.list().includes(k2));
  // By the box: another process, the same files.
  b.devices.remove(id(k1)); b.devices.syncTunnel(b.file, [null]); assert.ok(!b.list().includes(k1));
  // Out of the household.
  b.home.tunnel(); assert.ok(b.list().includes(k3));
  b.principals.splice(1, 1); b.home.tunnel(); assert.ok(!b.list().includes(k3));
  // Unused for too long.
  fs.utimesSync(path.join(b.devices.dir, id(k4) + '.json'), new Date(), new Date(Date.now() - 181 * 864e5)); b.home.tunnel();
  assert.equal(b.list(), '');
});

test('tunnel: only when the code says so, with a key of its own', async (t) => {
  const b = await box(t), k = newKey();
  for (const [key, opt] of [[k, { away: false }], [undefined, {}], ['x', {}], [`${k}\n${newKey()}`, {}], [{}, {}]]) { const r = await b.join(key, opt); assert.deepEqual([r.status, r.address], [200, undefined]); }
  assert.equal((await b.join(k)).address, '10.77.0.2');
  assert.equal((await b.join(k)).address, undefined, 'the same key would survive the removal of one of the two devices');
  assert.equal((await b.post('pair', { code: 'AAAAA-AAAAA', key: newKey() })).status, 401);
  assert.equal(b.list(), `${k} 10.77.0.2\n`);
  assert.equal(freeAddress(Array.from({ length: 253 }, (_, i) => `10.77.0.${i + 2}`)), null);
});

test('tunnel: a device removed while the list is written does not come back', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hh-peers-')), file = path.join(dir, 'peers'), a = { key: 'a', address: '1' }, b = { key: 'b', address: '2' };
  let reads = 0;
  writePeers(file, () => (++reads === 1 ? [a, b] : [b])); // removed between the first reading and the writing
  assert.equal(fs.readFileSync(file, 'utf8'), 'b 2\n');
  writePeers(file, () => [{ key: String(reads++), address: '1' }]);
  assert.equal(fs.existsSync(file), false, 'never settled: nobody');
  fs.rmSync(dir, { recursive: true, force: true });
});

const D = 864e5;
test('tunnel: 30 days without being opened at home, and the key is taken back until it is', async (t) => {
  const b = await box(t), k = newKey(), one = await b.join(k), start = b.clock.ms;
  const go = (days) => { b.clock.ms = start + days * D; b.home.tunnel(); return b.list().includes(k); };
  b.place.home = false;
  for (const d of [1, 12, 24]) { assert.ok(go(d)); assert.equal((await b.open(one.cookie)).away.soon, undefined); }
  assert.ok(go(26)); const warned = (await b.open(one.cookie)).away;
  assert.deepEqual([warned.soon, warned.stopped, warned.until], [true, undefined, new Date(start + 30 * D).toLocaleDateString('sv', { timeZone: 'Europe/Paris' })]);
  assert.ok(go(29.9), 'used every day outside: neither shorter nor longer');
  assert.ok(!go(30.01)); assert.equal((await b.open(one.cookie)).away.stopped, true); assert.ok(!go(31), 'opened by another way than the home: no key');
  b.place.home = true; const back = await b.open(one.cookie);
  assert.deepEqual([back.away.stopped, back.away.soon], [undefined, undefined]); assert.ok(b.list().includes(k), 'at once, with nothing to scan');
  b.place.home = false; assert.ok(go(60)); assert.ok(!go(61.1));
  assert.equal(b.devices.list().length, 1, 'still connected at home');
});

test('tunnel: a key waiting keeps its address, and goes with its phone', async (t) => {
  const b = await box(t), k = newKey(), one = await b.join(k); b.clock.ms += 40 * D; b.home.tunnel(); assert.equal(b.list(), '');
  assert.equal((await b.join(k)).address, undefined); assert.equal((await b.join(newKey())).address, '10.77.0.3');
  assert.equal((await b.post('leave', {}, one.cookie)).status, 200);
  assert.equal(fs.readdirSync(b.devices.dir).filter((f) => f.endsWith('.home')).length, 1);
  b.devices.closeTunnel(); assert.equal(fs.readdirSync(b.devices.dir).filter((f) => f.endsWith('.home')).length, 0);
});

test('tunnel: a wrong clock, a damaged or missing date, a full disk: closed, never more days', async (t) => {
  const b = await box(t), k = newKey(), one = await b.join(k), start = b.clock.ms, f = path.join(b.devices.dir, `${b.devices.list()[0].id}.home`);
  const at = (days) => { b.clock.ms = start + days * D; b.home.tunnel(); return fs.existsSync(b.file) && b.list().includes(k); };
  b.place.home = false;
  assert.ok(at(20)); assert.ok(!at(5), 'put back: 15 days would be given again'); assert.ok(at(20.1), 'right again'); assert.ok(!at(-3));
  assert.ok(!at(5000)); assert.ok(!at(21), 'gone far ahead, then right: until it is opened at home');
  b.place.home = true; await b.open(one.cookie); assert.ok(at(21.01));
  const good = fs.readFileSync(f, 'utf8');
  for (const bad of ['', '{', '{}', 'null', '{"at":"x","last":1}', `{"at":${start + 21 * D}}`, `{"at":${start + 900 * D},"last":${start}}`]) { fs.writeFileSync(f, bad); assert.ok(!at(21.01), bad); }
  fs.rmSync(f); assert.ok(!at(21.01)); fs.writeFileSync(f, good); assert.ok(at(21.01));
  const write = Devices.prototype.write; Devices.prototype.write = () => { throw new Error('ENOSPC'); }; t.after(() => { Devices.prototype.write = write; });
  assert.ok(!at(22), 'the time cannot be kept: closed');
});

test('tunnel: paired by another way than the home, the key waits', async (t) => {
  const b = await box(t); b.place.home = false; const k = newKey(), one = await b.join(k);
  assert.equal(one.address, '10.77.0.2'); assert.equal(b.list(), ''); assert.deepEqual((await b.open(one.cookie)).away, { until: null, stopped: true });
  b.place.home = true; await b.open(one.cookie); assert.ok(b.list().includes(k));
});

test('tunnel: the application is told once, five days before', async (t) => {
  const b = await box(t), one = await b.join(newKey()), start = b.clock.ms, id = b.devices.list()[0].id;
  assert.equal((await b.post('push', { app: true, lang: 'fr' }, one.cookie)).status, 200);
  const noon = new Date(`${new Date().toISOString().slice(0, 10)}T12:00:00Z`), poll = () => b.home.push.poll(id, noon), mine = (n) => n?.keys[0].startsWith('away:');
  assert.ok(!mine(await poll())); b.clock.ms = start + 26 * D;
  const n = await poll(); assert.ok(mine(n)); assert.match(n.body, /^Ouvrez Hearthold une fois à la maison avant le \d+ \S+ pour continuer à y accéder dehors\.$/);
  await b.home.push.seen(id, n.keys, noon); assert.ok(!mine(await poll()));
  await b.post('push', { app: true, lang: 'fr' }, one.cookie); assert.ok(!mine(await poll()), 'turned on again: not said twice');
  await b.open(one.cookie); b.clock.ms += 26 * D; assert.ok(mine(await poll()), 'the next time, again');
});

test('tunnel: the entrance of the home is known by the address of the connection, not by what is written', async () => {
  const ask = (from, xff, name = 'caddy', lookup = async () => [{ address: '172.18.0.4' }]) => homeEntrance(name, lookup)({ socket: { remoteAddress: from }, headers: xff === undefined ? {} : { 'x-forwarded-for': xff } });
  assert.equal(await ask('172.18.0.4', '192.168.1.20'), true); assert.equal(await ask('::ffff:172.18.0.4', '10.0.0.9'), true); assert.equal(await ask('172.18.0.4', 'fd00::5'), true);
  assert.equal(await ask('172.21.0.3', '192.168.1.20'), false, 'the door of the tunnel');
  for (const x of [undefined, '', 'unknown', '83.1.2.3', '192.168.1.20, 83.1.2.3', '2a01::1', '192.168.1.20.evil']) assert.equal(await ask('172.18.0.4', x), false, String(x));
  assert.equal(await ask('172.18.0.4', '192.168.1.20', null), false); assert.equal(await ask(undefined, '192.168.1.20'), false);
  assert.equal(await ask('172.18.0.4', '192.168.1.20', 'caddy', async () => { throw new Error('ENOTFOUND'); }), false); assert.equal(await ask('172.18.0.4', '192.168.1.20', 'caddy', async () => []), false);
});

test('tunnel: the screen and the notification say the same words', () => {
  const page = fs.readFileSync(new URL('../src/home/app.mjs', import.meta.url), 'utf8'), push = fs.readFileSync(new URL('../src/push.mjs', import.meta.url), 'utf8');
  for (const s of ['Ouvrez Hearthold une fois à la maison avant le ${d} pour continuer à y accéder dehors.', 'Open Hearthold once at home before ${d} to keep using it outside.']) { assert.ok(page.includes(s)); assert.ok(push.includes(s)); }
});
