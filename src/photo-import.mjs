// Leaving Google Photos: an official export (Takeout), on a disk, brought into Immich.
// immich-go does the hard part (which description goes with which photo, albums, dates). What it says is not taken as proof: every
// file of the export is then looked for in Immich by its SHA-1. It runs in a container of its own (box/lib/import.sh). Only adds: nothing is changed in the export, nor deleted anywhere.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { clean } from './importer.mjs';
import { tr } from './lang.mjs';
import { openZipFile } from './zip-file.mjs';

const GB = 1e9, KEY = 'hearthold-import', KEEP_FREE = 5 * GB, SHOWN = 30;
// Without asset.delete nor anything of the administrator: tried with immich-go v0.32.0 and Immich 4.0.1.
const PERMISSIONS = ['asset.read', 'asset.statistics', 'asset.update', 'asset.upload', 'asset.copy', 'asset.download', 'album.create', 'album.read', 'albumAsset.create', 'server.about', 'user.read', 'tag.create', 'tag.read', 'tag.asset', 'stack.create'];
const nfc = (s) => s.normalize('NFC');
const room = (n) => (n >= GB ? tr('%s GB', (n / GB).toFixed(1)) : tr('%s MB', Math.ceil(n / 1e6)));

/**
 * What is in the folder: { sources: what immich-go is given, files: [{ name, size, same, stream }], others, gaps }.
 * same: equal for the copies of a photo, which Google puts in the folder of its year and in each album. Descriptions (.json) are left out.
 */
export function scan(dir) {
  const list = fs.readdirSync(dir, { withFileTypes: true }), is = (re) => list.filter((d) => d.isFile() && re.test(d.name) && !d.name.startsWith('.')).map((d) => d.name).sort();
  if (is(/\.(tgz|tar\.gz)$/i).length) throw new Error(tr('.tgz is not read: ask for the export again as .zip'));
  const [cut] = is(/\.(crdownload|part|download)$/i);
  if (cut) throw new Error(tr('a download is not finished in this folder: %s', clean(cut, 100)));
  const zips = is(/\.zip$/i), folders = list.filter((d) => d.isDirectory() && /^takeout/i.test(d.name)).map((d) => d.name), files = [], others = new Map();
  const take = (name, size, same, stream) => {
    if (/(^|\/)(\.|__MACOSX\/)/.test(name) || /\.(json|html?)$/i.test(name)) return;
    const product = /^Takeout\/([^/]+)\//i.exec(name)?.[1]; // another service of Google in the same export
    if (product && !/google.*(ph|f)oto/i.test(product)) others.set(product, (others.get(product) || 0) + 1);
    files.push({ name, size, same, stream });
  };
  for (const z of zips) {
    let entries;
    try { entries = openZipFile(path.join(dir, z)); } catch (e) { throw new Error(tr('%s cannot be read (%s): download it again', clean(z, 100), clean(e.message, 100))); }
    for (const e of entries) take(e.name, e.size, `${e.size}/${e.crc}`, e.stream);
  }
  const walk = (at, name) => {
    for (const d of fs.readdirSync(at, { withFileTypes: true })) { // links are not followed
      if (d.name.includes('\ufffd')) throw new Error(tr('the program that extracted this folder damaged the names with accents (%s): give the .zip files as they are', clean(d.name, 60)));
      const p = path.join(at, d.name), n = `${name}/${d.name}`;
      if (d.isDirectory()) walk(p, n); else if (d.isFile()) take(n, fs.statSync(p).size, p, () => fs.createReadStream(p, { highWaterMark: 1 << 20 }));
    }
  };
  for (const f of folders) { const inside = path.join(dir, f, 'Takeout'); walk(fs.existsSync(inside) ? inside : path.join(dir, f), 'Takeout'); }
  // Google numbers its archives: a number missing in the middle is an archive not downloaded. The last ones cannot be guessed.
  const series = new Map(), gaps = [];
  for (const z of zips) { const m = /^(.*-)(\d{3})\.zip$/i.exec(z); if (m) series.set(m[1], [...(series.get(m[1]) || []), Number(m[2])]); }
  for (const [s, numbers] of series) for (let i = 1; i < Math.max(...numbers); i++) if (!numbers.includes(i)) gaps.push(`${s}${String(i).padStart(3, '0')}.zip`);
  return { sources: [...zips, ...folders].map((f) => path.join(dir, f)), files, others: [...others], gaps };
}

function immich({ url, fetchImpl }) {
  const api = url.replace(/\/+$/, '') + '/api';
  return async (method, where, { body, auth } = {}) => {
    const r = await fetchImpl(api + where, { method, redirect: 'error', body: body && JSON.stringify(body), signal: AbortSignal.timeout(60_000), headers: { Accept: 'application/json', ...(body && { 'Content-Type': 'application/json' }), ...auth } })
      .catch(() => { throw new Error(tr('Immich does not answer')); });
    return { status: r.status, ok: r.ok, body: await r.json().catch(() => ({})) };
  };
}
const must = (r, what) => { if (!r.ok) throw new Error(tr('Immich: %s (HTTP %s)', what, r.status)); return r.body; };

/** Someone's own key, or the account of the household for the time of `use(auth)`. */
async function signedIn(call, { user, password, key }, use) {
  if (key) return use({ 'x-api-key': key });
  const login = await call('POST', '/auth/login', { body: { email: `${user}@hearthold.invalid`, password } });
  if (!login.ok) throw new Error(tr('Immich does not let the box in: its password was changed. Make a key in Immich (your account, API keys) and give it with --key-file'));
  const auth = { Authorization: `Bearer ${login.body.accessToken}` };
  try { return await use(auth); } finally { await call('POST', '/auth/logout', { auth, body: {} }).catch(() => {}); }
}
/** The keys made for an import, this one or one that was cut. */
async function sweep(call, auth) {
  for (const k of must(await call('GET', '/api-keys', { auth }), tr('could not read its keys'))) if (k.name === KEY) must(await call('DELETE', `/api-keys/${encodeURIComponent(k.id)}`, { auth }), tr('could not remove the key of the import'));
}

/** Sizes of the photos already there: enough to say about how many are left, without reading the whole export. */
async function sizes(call, auth) {
  const seen = new Map();
  for (const visibility of ['timeline', 'archive']) for (let page = 1; page;) {
    const { assets } = must(await call('POST', '/search/metadata', { auth, body: { page, size: 1000, visibility, withExif: true } }), tr('could not read its photos'));
    for (const a of assets.items) { const s = a.exifInfo?.fileSizeInByte; if (s) seen.set(s, (seen.get(s) || 0) + 1); }
    page = Number(assets.nextPage) || 0;
  }
  return seen;
}

/** The files that the log of immich-go sets apart. A name is free text: one that could pass for the end of a line proves nothing, and its photo is then said not to have arrived. */
async function setApart(journal) {
  const binned = [], bare = [];
  if (fs.existsSync(journal)) for await (const l of readline.createInterface({ input: fs.createReadStream(journal) })) {
    const m = /^(?:(?!file=).)*?(discarded filtered|missing metadata) file=[^:]*:(.*?)( reason=discarding trashed file)?$/.exec(l);
    if (m?.[1] === 'missing metadata') bare.push(nfc(m[2])); else if (m?.[3] && !m[2].includes(' reason=')) binned.push(nfc(m[2]));
  }
  return { binned, bare: [...new Set(bare)] };
}

/** Every file, by its content: { arrived, missing: [names], trashed: [names], unread: [names] }. */
async function verify(call, auth, files, log) {
  const r = { arrived: 0, missing: [], trashed: [], unread: [] }, total = files.reduce((n, f) => n + f.size, 0);
  let lot = [], read = 0, told = Date.now();
  const ask = async () => {
    if (!lot.length) return;
    const { results } = must(await call('POST', '/assets/bulk-upload-check', { auth, body: { assets: lot.map((x, i) => ({ id: String(i), checksum: x.sum })) } }), tr('could not check the files'));
    const by = new Map(results.map((x) => [x.id, x]));
    lot.forEach((x, i) => { const a = by.get(String(i)); if (a?.reason !== 'duplicate') r.missing.push(x.name); else if (a.isTrashed) r.trashed.push(x.name); else r.arrived++; });
    lot = [];
  };
  for (const f of files) {
    try { const h = crypto.createHash('sha1'); for await (const b of f.stream()) h.update(b); lot.push({ name: nfc(f.name), sum: h.digest('hex') }); } catch { r.unread.push(nfc(f.name)); }
    read += f.size;
    if (lot.length >= 500) await ask();
    if (Date.now() - told > 30_000) { told = Date.now(); log(tr('… %s checked of %s', room(read), room(total))); }
  }
  await ask();
  return r;
}

const show = (n) => clean(n.replace(/^Takeout\/[^/]+\//i, ''), 120);

/**
 * `mode`: show (writes nothing) | open (a key for immich-go, in work/key) | check (after immich-go: each file) | done (removes the key).
 * Gives { total, fresh, missing }. `key`: of someone's own account; without it, the account of the household. `free`: bytes free
 * where Immich keeps its photos. work/report.txt: the whole lists of names, when they do not fit on the screen.
 */
export async function importPhotos({ mode, dir, url, user, password, key, work, free, log = () => {}, fetchImpl = fetch }) {
  const call = immich({ url, fetchImpl }), none = { total: 0, fresh: 0, missing: 0 };
  return signedIn(call, { user, password, key }, async (auth) => {
    if (mode === 'done') { if (!key) await sweep(call, auth); return none; }
    if (mode === 'open') {
      if (!key) await sweep(call, auth);
      const secret = key || must(await call('POST', '/api-keys', { auth, body: { name: KEY, permissions: PERMISSIONS } }), tr('refused the key of the import')).secret;
      fs.writeFileSync(path.join(work, 'key'), secret, { mode: 0o600 });
      return none;
    }
    const x = scan(dir), files = [...new Map(x.files.map((f) => [f.same, f])).values()], sum = (l) => l.reduce((n, f) => n + f.size, 0);
    if (!files.length) throw new Error(tr('no photo of a Google export in this folder (takeout-….zip, or a folder Takeout)'));
    if (mode === 'show') {
      const there = await sizes(call, auth), left = files.filter((f) => { const n = there.get(f.size) || 0; if (n) there.set(f.size, n - 1); return !n; });
      const need = left.length ? sum(left) * 1.2 + KEEP_FREE : 0; // thumbnails and converted videos
      log(tr('%s photos and videos in %s archive(s) or folder(s), %s', files.length, x.sources.length, room(sum(files))));
      log(tr('About %s to add (%s); the others seem to be there already', left.length, room(sum(left))));
      for (const g of x.gaps) log(tr('MISSING ARCHIVE: %s. Its photos will not come', clean(g, 100)));
      if (x.others.length) log(tr('This export holds more than photos: %s. The pictures in there would come too', clean(x.others.map(([n, c]) => `${n} (${c})`).join(', '), 200)));
      if (free != null && need > free) throw new Error(tr('not enough room for the photos: about %s needed, %s free. Nothing was added', room(need), room(free)));
      return { total: files.length, fresh: left.length, missing: 0 };
    }
    const c = await verify(call, auth, files, log), { binned, bare } = await setApart(path.join(work, 'immich-go.log')), forged = files.some((f) => /[\u0000-\u001f]/.test(f.name)), inBin = (n) => !forged && binned.some((b) => b === n || n.endsWith('/' + b));
    const lists = [
      ['bin of Google Photos', c.missing.filter(inBin), (n) => tr('%s were in the bin of Google Photos, and were left there:', n)],
      ['bin of Immich', c.trashed, (n) => tr('%s are in the bin of Immich, where someone put them:', n)],
      ['no description', bare, (n) => tr('%s came without the description of Google, their date may be wrong:', n)],
      ['NOT ARRIVED', [...c.missing.filter((n) => !inBin(n)), ...c.unread], (n) => tr('NOT ARRIVED: %s', n)],
    ];
    log(tr('%s of %s are in Immich, checked one by one', c.arrived, files.length));
    for (const [, l, say] of lists) {
      if (!l.length) continue;
      log(say(l.length)); for (const n of l.slice(0, SHOWN)) log('  ' + show(n));
      if (l.length > SHOWN) log('  ' + tr('and %s more', l.length - SHOWN));
    }
    if (lists.some(([, l]) => l.length > SHOWN)) fs.writeFileSync(path.join(work, 'report.txt'), lists.map(([t, l]) => `# ${t}: ${l.length}\n${l.map((n) => clean(n, 1000)).join('\n')}\n`).join('\n'), { mode: 0o600 });
    return { total: files.length, fresh: 0, missing: lists.at(-1)[1].length };
  });
}
