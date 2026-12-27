// An invented Google Photos export, against a pretended Immich. The real ones: box/lib/import.sh was tried by hand with Immich 4.0.1.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { importPhotos, scan } from '../src/photo-import.mjs';
import { openZipFile } from '../src/zip-file.mjs';

/** `big`: the sizes and places written the ZIP64 way, as in an archive of 50 GB. `says`: the size announced. */
function zip(files, { big = false } = {}) {
  const local = [], central = []; let at = 0;
  for (const { name, data, stored = false, says = data.length } of files) {
    const n = Buffer.from(name), z = stored ? data : zlib.deflateRawSync(data), h = Buffer.alloc(26);
    h.writeUInt16LE(45, 0); h.writeUInt16LE(stored ? 0 : 8, 4); h.writeUInt32LE(zlib.crc32(data), 10); h.writeUInt32LE(z.length, 14); h.writeUInt32LE(says, 18); h.writeUInt16LE(n.length, 22);
    local.push(Buffer.from('PK\x03\x04'), h, n, z);
    const c = Buffer.from(h), x = Buffer.alloc(big ? 28 : 0), rest = Buffer.alloc(14);
    if (big) { c.writeUInt32LE(0xffffffff, 14); c.writeUInt32LE(0xffffffff, 18); c.writeUInt16LE(28, 24); x.writeUInt16LE(1, 0); x.writeUInt16LE(24, 2); x.writeBigUInt64LE(BigInt(says), 4); x.writeBigUInt64LE(BigInt(z.length), 12); x.writeBigUInt64LE(BigInt(at), 20); }
    rest.writeUInt32LE(big ? 0xffffffff : at, 10);
    central.push(Buffer.from('PK\x01\x02'), Buffer.from([45, 0]), c, rest, n, x); at += 30 + n.length + z.length;
  }
  const c = Buffer.concat(central), end = Buffer.alloc(22), more = Buffer.alloc(big ? 76 : 0);
  if (big) { more.write('PK\x06\x06', 0, 'latin1'); more.writeBigUInt64LE(44n, 4); more.writeBigUInt64LE(BigInt(files.length), 32); more.writeBigUInt64LE(BigInt(c.length), 40); more.writeBigUInt64LE(BigInt(at), 48); more.write('PK\x06\x07', 56, 'latin1'); more.writeBigUInt64LE(BigInt(at + c.length), 64); }
  end.write('PK\x05\x06', 'latin1'); end.writeUInt16LE(big ? 0xffff : files.length, 10); end.writeUInt32LE(big ? 0xffffffff : c.length, 12); end.writeUInt32LE(big ? 0xffffffff : at, 16);
  return Buffer.concat([...local, c, more, end]);
}
const folder = (files) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'hh-photos-')); for (const [n, b] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(d, n)), { recursive: true }); fs.writeFileSync(path.join(d, n), b); } return d; };
const Y = 'Takeout/Google Photos/Photos from 2025', A = Buffer.from('photo A'), B = Buffer.from('photo B'), C = Buffer.from('photo C'), sha = (b) => crypto.createHash('sha1').update(b).digest('hex');
const all = async (e) => { const l = []; for await (const b of e.stream()) l.push(b); return Buffer.concat(l); };

function immich({ has = [], trashed = [], sizes = [], login = 200 } = {}) {
  const calls = [], keys = [{ id: 'k0', name: 'hearthold' }, { id: 'old', name: 'hearthold-import' }], ok = (body, status = 200) => ({ ok: status < 300, status, json: async () => body });
  return { calls, keys, fetchImpl: async (u, o) => {
    const p = new URL(u).pathname.slice(4), b = o.body && JSON.parse(o.body); calls.push(`${o.method} ${p}`);
    if (p === '/auth/login') return ok({ accessToken: 't' }, login);
    if (p === '/auth/logout') return ok({});
    if (p === '/api-keys' && o.method === 'GET') return ok([...keys]);
    if (p === '/api-keys') { assert.ok(!b.permissions.some((x) => /delete|admin|^all$/.test(x))); keys.push({ id: 'new', name: b.name }); return ok({ secret: 'SECRET' }); }
    if (o.method === 'DELETE') { keys.splice(keys.findIndex((k) => k.id === p.split('/').at(-1)), 1); return ok({}); }
    if (p === '/search/metadata') return ok({ assets: { items: b.visibility === 'timeline' ? sizes.map((s) => ({ exifInfo: { fileSizeInByte: s } })) : [], nextPage: null } });
    if (p === '/assets/bulk-upload-check') return ok({ results: b.assets.map((a) => ([...has, ...trashed].map(sha).includes(a.checksum) ? { id: a.id, action: 'reject', reason: 'duplicate', isTrashed: trashed.map(sha).includes(a.checksum) } : { id: a.id, action: 'accept' })) });
    throw new Error(`unexpected ${p}`);
  } };
}
async function run(mode, dir, im, more = {}) { const said = []; const r = await importPhotos({ mode, dir, work: more.work, url: 'http://immich:2283', user: 'famille', password: 'p', fetchImpl: im.fetchImpl, log: (l) => said.push(l), ...more }); return { ...r, said: said.join('\n') }; }

test('zip on a disk: ZIP64, a size that lies, a file cut half-way', async () => {
  for (const big of [false, true]) { const d = folder({ 'a.zip': zip([{ name: 'x/a.jpg', data: A }, { name: 'x/b.jpg', data: B, stored: true }, { name: 'x/', data: Buffer.alloc(0) }, { name: 'e', data: Buffer.alloc(0), stored: true }], { big }) }), l = openZipFile(path.join(d, 'a.zip')); assert.deepEqual(l.map((e) => [e.name, e.size]), [['x/a.jpg', 7], ['x/b.jpg', 7], ['e', 0]]); assert.deepEqual(await all(l[0]), A); assert.deepEqual(await all(l[1]), B); assert.equal((await all(l[2])).length, 0); }
  const bomb = folder({ 'a.zip': zip([{ name: 'a', data: Buffer.alloc(5e6), says: 100 }, { name: 'b', data: A, says: 100 }]) }), [a, b] = openZipFile(path.join(bomb, 'a.zip'));
  await assert.rejects(all(a), /larger than announced/); await assert.rejects(all(b), /shorter than announced/);
  const whole = zip([{ name: 'a', data: crypto.randomBytes(5000) }]); for (const n of [0, 10, 3000, whole.length - 1]) assert.throws(() => openZipFile(path.join(folder({ 'a.zip': whole.subarray(0, n) }), 'a.zip')), /zip:/);
});

test('photos: what is in the folder, a photo of an album counted once', () => {
  const d = folder({ 'takeout-1-001.zip': zip([{ name: `${Y}/a.jpg`, data: A }, { name: `${Y}/a.jpg.supplemental-metadata.json`, data: B }, { name: 'Takeout/Drive/scan.png', data: C }]), 'takeout-1-003.zip': zip([{ name: 'Takeout/Google Photos/Été/a.jpg', data: A }]), 'Takeout/Google Fotos/x/b.jpg': B, 'notes.txt': A });
  const x = scan(d); assert.deepEqual(x.files.map((f) => path.posix.basename(f.name)), ['a.jpg', 'scan.png', 'a.jpg', 'b.jpg']); assert.equal(x.files[0].same, x.files[2].same);
  assert.deepEqual(x.gaps, ['takeout-1-002.zip']); assert.deepEqual(x.others, [['Drive', 1]]); assert.equal(x.sources.length, 3);
  assert.throws(() => scan(folder({ 'takeout.tgz': A })), /\.tgz is not read/); assert.throws(() => scan(folder({ 'takeout-1.zip.crdownload': A })), /not finished/); assert.throws(() => scan(folder({ 'takeout-1.zip': A })), /download it again/);
});

test('photos: shows first, and refuses when there is no room', async () => {
  const d = folder({ 'takeout-1-001.zip': zip([{ name: `${Y}/a.jpg`, data: A }, { name: `${Y}/bb.jpg`, data: Buffer.from('longer') }]) }), im = immich({ sizes: [7] });
  const r = await run('show', d, im, { free: 1e12 }); assert.deepEqual([r.total, r.fresh], [2, 1]); assert.ok(!im.calls.some((c) => /api-keys|bulk/.test(c)), 'looks only');
  await assert.rejects(run('show', d, immich(), { free: 1e9 }), /not enough room/); assert.equal((await run('show', d, immich({ sizes: [7, 6] }), { free: 0 })).fresh, 0, 'all there: no room needed');
  await assert.rejects(run('show', folder({ 'x.txt': A }), immich()), /no photo/); await assert.rejects(run('show', d, immich({ login: 401 })), /--key-file/);
});

test('photos: those in the bin of Google are not announced as to be added', async () => {
  const card = (name, trashed) => ({ name: `${Y}/${name}.json`, data: Buffer.from(JSON.stringify({ title: 'x', ...(trashed && { trashed }) })) });
  const D = Buffer.from('longer D'), photo = (n, data) => ({ name: `${Y}/${n}`, data });
  const one = zip([photo('a.jpg', A), card('a.jpg.supplemental-metadata'), photo('b.jpg', B), photo('b(1).jpg', D), card('b.jpg.supplemental-metadata(1)', true), photo('trashed.jpg', Buffer.from('no description')), photo('e.jpg', Buffer.from('not a description')), { name: `${Y}/e.jpg.json`, data: Buffer.from('{cut') }]);
  const d = folder({ 'takeout-1-001.zip': one, 'takeout-1-002.zip': zip([card('b.jpg.supplemental-me', true)]) }); // the description in another archive, its name cut
  const first = await run('show', d, immich()); assert.equal(first.fresh, 3); assert.match(first.said, /About 3 to add/); assert.match(first.said, /^2 in the bin of Google Photos: they stay there$/m);
  // A and B have the same size, and only one is there: which one cannot be known, nor need it be.
  const again = await run('show', d, immich({ sizes: [7, 14, 17] }), { free: 0 }); assert.equal(again.fresh, 0); assert.match(again.said, /About 0 to add/); assert.match(again.said, /^2 in the bin/m);
  const back = await run('show', d, immich({ sizes: [7, 7, 8, 14, 17] })); assert.equal(back.fresh, 0); assert.doesNotMatch(back.said, /in the bin/, 'all there, whatever Google says');
});

test('photos: a key for the time of the command only', async () => {
  const im = immich(), work = folder({}); await run('open', '/none', im, { work }); assert.equal(fs.readFileSync(path.join(work, 'key'), 'utf8'), 'SECRET'); assert.deepEqual(im.keys.map((k) => k.id), ['k0', 'new'], 'the one left by a command that was cut is gone');
  await run('done', '/none', im, { work }); assert.deepEqual(im.keys.map((k) => k.id), ['k0']); assert.equal(im.calls.at(-1), 'POST /auth/logout');
  const own = immich(); await run('open', '/none', own, { work, key: 'MINE' }); await run('done', '/none', own, { work, key: 'MINE' }); assert.equal(fs.readFileSync(path.join(work, 'key'), 'utf8'), 'MINE'); assert.deepEqual(own.calls, [], 'someone’s own key is neither made nor removed');
});

test('photos: each file is looked for by its content, whatever immich-go said', async () => {
  const D = Buffer.from('photo D'), files = [['a', A], ['b', B], ['c', C], ['d', D]].map(([n, data]) => ({ name: `${Y}/${n}.jpg`, data })); files.push({ name: `${Y}/cut.jpg`, data: A, says: 9 });
  const log = `2026 WRN discarded filtered file=takeout-1-001:${Y}/b.jpg reason=discarding trashed file\n2026 WRN missing metadata file=takeout-1-001:${Y}/a.jpg\n2026 INF uploaded successfully file=takeout-1-001:${Y}/d.jpg\n`;
  const work = folder({ 'immich-go.log': log }), r = await run('check', folder({ 'takeout-1-001.zip': zip(files) }), immich({ has: [A], trashed: [C] }), { work });
  assert.equal(r.missing, 2); assert.match(r.said, /1 of 5 are in Immich/); assert.match(r.said, /1 were in the bin of Google Photos[^\n]*\n {2}Photos from 2025\/b\.jpg/); assert.match(r.said, /1 are in the bin of Immich[^\n]*\n {2}Photos from 2025\/c\.jpg/);
  assert.match(r.said, /without the description[^\n]*\n {2}Photos from 2025\/a\.jpg/); assert.match(r.said, /NOT ARRIVED: 2\n {2}Photos from 2025\/d\.jpg\n {2}Photos from 2025\/cut\.jpg/, 'said to be uploaded, and not there');
  const many = Array.from({ length: 1200 }, (_, i) => ({ name: `${Y}/${i}.jpg`, data: Buffer.from(`n${i}`) })), w2 = folder({}), m = await run('check', folder({ 'takeout-1-001.zip': zip(many) }), immich({ has: [many[0].data] }), { work: w2 });
  assert.equal(m.missing, 1199); assert.match(m.said, /and 1169 more/); assert.match(fs.readFileSync(path.join(w2, 'report.txt'), 'utf8'), /# NOT ARRIVED: 1199\n[^]*1199\.jpg/);
});

test('photos: a name that looks like a line of the log does not pass for the bin of Google', async () => {
  const names = ['x reason=trash.jpg', 'y reason=discarding trashed file', 'z.jpg'], files = names.map((n, i) => ({ name: `${Y}/${n}`, data: Buffer.from(`p${i}`) }));
  const log = `2026 WRN discarded filtered file=t:${Y}/x reason=trash.jpg\n2026 WRN discarded filtered file=t:${Y}/y reason=discarding trashed file reason=too small\n2026 INF uploaded file=t:discarded filtered file=t:${Y}/z.jpg reason=discarding trashed file\n`;
  let r = await run('check', folder({ 'takeout-1-001.zip': zip(files) }), immich({}), { work: folder({ 'immich-go.log': log }) });
  assert.equal(r.missing, 3); assert.doesNotMatch(r.said, /bin of Google/);
  const line = `2026 WRN discarded filtered file=t:${Y}/z.jpg reason=discarding trashed file\n`;
  r = await run('check', folder({ 'takeout-1-001.zip': zip([files[2], { name: `${Y}/a\nb.jpg`, data: Buffer.from('q') }]) }), immich({}), { work: folder({ 'immich-go.log': line }) });
  assert.equal(r.missing, 2, 'a name over two lines: the log proves nothing any more');
});

test('photos: at the final check, the description of Google says what was in its bin, even when the log says nothing', async () => {
  const card = (n, trashed) => ({ name: `${Y}/${n}.supplemental-metadata.json`, data: Buffer.from(JSON.stringify({ trashed })) }), d = folder({ 'takeout-1-001.zip': zip([{ name: `${Y}/a.jpg`, data: A }, card('a.jpg', true), { name: `${Y}/b.jpg`, data: B }, card('b.jpg', false)]) });
  const r = await run('check', d, immich({}), { work: folder({}) });
  assert.equal(r.missing, 1); assert.match(r.said, /1 were in the bin of Google Photos[^\n]*\n {2}Photos from 2025\/a\.jpg/); assert.match(r.said, /NOT ARRIVED: 1\n {2}Photos from 2025\/b\.jpg/);
});
