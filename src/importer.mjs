// The heart of every import (calendars and contacts first, other subjects later), for a command as for a screen.
// It knows nothing of the subject nor of the words shown: it takes parts, a target, and gives figures.
//   part   { path, name, kind, items: [{ href, title, date }] }; href: always the same for the same thing, this is what prevents duplicates
//   target { list(path) → Set or Map of href, or null, create(part), add(path, item) → 'added' | 'there' | null,
//            readable?(path, item?) → boolean, takeBack?(path, item) }
// It only adds. What was there before is never written nor deleted. Cut on the way, the same call goes on from there.
import path from 'node:path';
import { zipOpen } from './zip.mjs';

const MB = 1 << 20;
export const LIMITS = { archive: 200 * MB, file: 64 * MB, total: 256 * MB, items: 100_000, item: 10 * MB };

/** An error a screen or a command puts into words: { code, value }. */
export class ImportError extends Error { constructor(code, value) { super(code); this.code = code; this.value = value; } }

/** For a screen: an export could hold what drives a terminal, or turns the direction of a text around. */
export const clean = (s, max = 60) => { const t = String(s).replace(/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]+/g, ' ').trim(); return t.length > max ? t.slice(0, max - 1) + '…' : t; };

/**
 * The files of an export, whether it is an archive or a single file: { files: [{ name, data }], notes }.
 * Nothing is written to a disk, so a name such as ../../x leads nowhere; sizes are bounded before and while decompressing.
 * All in memory: made for texts, not for an archive of photos.
 */
export function openExport(buf, name, exts, limits = LIMITS) {
  const files = [], notes = [], left = new Map();
  if (buf.length > limits.archive) throw new ImportError('archive-too-large', Math.round(limits.archive / MB));
  if (buf.length > 1 && buf[0] === 0x1f && buf[1] === 0x8b) throw new ImportError('tgz');
  if (buf.length < 4 || buf.readUInt32LE(0) !== 0x04034b50) return { files: [{ name: path.basename(name, path.extname(name)), data: buf }], notes };
  let total = 0, entries;
  try { entries = zipOpen(buf); } catch (e) { throw new ImportError('archive-unreadable', clean(e.message, 100)); }
  for (const e of entries) {
    const ext = path.extname(e.name).toLowerCase().slice(0, 12);
    if (!exts.includes(ext)) { left.set(ext, (left.get(ext) || 0) + 1); continue; }
    total += e.size;
    if (e.size > limits.file || total > limits.total) throw new ImportError('content-too-large');
    try { files.push({ name: path.posix.basename(e.name.replaceAll('\\', '/'), path.extname(e.name)), data: e.read(limits.file) }); } catch { notes.push({ code: 'damaged-file', value: clean(e.name, 100) }); }
  }
  if (left.has('.zip')) notes.push({ code: 'inner-archives', value: left.get('.zip') });
  left.delete('.zip');
  if (left.size) notes.push({ code: 'left-aside', value: clean([...left].map(([x, n]) => `${n} ${x || '?'}`).join(', '), 200) });
  return { files, notes };
}

const real = (d) => /^\d{4}(0[1-9]|1[0-2])([0-2]\d|3[01])$/.test(d);

/**
 * `go` false: looks only, writes nothing. True: adds, then looks at what is really there.
 * { total, fresh, missing, parts: [{ name, kind, total, fresh, from, to, arrived, missing: [{ title, date }], unreadable }] }
 * fresh: not there before; arrived, missing: only when `go`; progress({ part, done, of }) after each item.
 */
export async function runImport({ parts, target, go = false, progress = () => {} }) {
  const out = { total: 0, fresh: 0, missing: 0, parts: [] };
  for (const p of parts) {
    if (!p.items.length) continue;
    const before = await target.list(p.path), wanted = p.items.filter((i) => !before?.has(i.href)), dates = p.items.map((i) => i.date).filter(real).sort();
    const r = { name: p.name, kind: p.kind, total: p.items.length, fresh: wanted.length, from: dates[0] ?? null, to: dates.at(-1) ?? null };
    out.parts.push(r); out.total += r.total; out.fresh += r.fresh;
    if (!go) continue;
    if (!before) await target.create(p);
    const queue = [...wanted], added = [];
    let done = 0, failed = null;
    await Promise.all(Array.from({ length: 4 }, async () => {
      for (let i; !failed && (i = queue.shift());) {
        try { if ((await target.add(p.path, i)) === 'added') added.push(i); progress({ part: p.name, done: ++done, of: wanted.length }); } catch (e) { failed ||= e; }
      }
    }));
    if (failed) throw failed; // once those on their way have arrived: what was added is then known, and can be undone
    r.unreadable = target.readable ? !(await target.readable(p.path)) : false;
    if (r.unreadable) { // one of those just added spoils the whole: only that one goes, and only if this call added it
      for (const i of added) if (!(await target.readable(p.path, i))) await target.takeBack(p.path, i);
      r.unreadable = !(await target.readable(p.path));
    }
    const after = await target.list(p.path);
    r.missing = p.items.filter((i) => !after?.has(i.href)).map(({ title, date }) => ({ title, date: real(date) ? date : '' }));
    r.arrived = r.total - r.missing.length; out.missing += r.missing.length + (r.unreadable ? 1 : 0);
  }
  return out;
}
