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
import { freeAddress, writePeers } from '../src/tunnel.mjs';

const newKey = () => crypto.generateKeyPairSync('x25519').publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('base64');
async function box(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hh-tunnel-')), file = path.join(dir, 'peers'), app = buildApp(loadConfig({ demo: true }), { log: () => {} }), devices = new Devices(dir);
  const principals = [...app.principals], home = createHome({ home: { ...parseHome({ enabled: true }), state_dir: dir }, principals, policy: app.principals[0].policy ?? loadConfig({ demo: true }).policy, audit: app.audit, tunnelFile: file });
  const srv = http.createServer((q, r) => home(q, r, new URL(q.url, 'http://x'))); await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  t.after(() => { srv.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${srv.address().port}`, post = (p, body, Cookie = '') => fetch(`${base}/home/${p}`, { method: 'POST', headers: { Origin: base, 'Content-Type': 'application/json', Cookie }, body: JSON.stringify(body) });
  const join = async (key, { member = null, away = true } = {}) => { const r = await post('pair', { code: devices.newCode(member, false, false, away), key }); return { status: r.status, address: (await r.json()).address, cookie: r.headers.get('set-cookie')?.split(';')[0] }; };
  return { dir, file, devices, principals, home, post, base, join, list: () => fs.readFileSync(file, 'utf8') };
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
