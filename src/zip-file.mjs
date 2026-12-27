// Read a ZIP of any size from a disk, one entry at a time, without holding it in memory (an export of photos: 50 GB a file, ZIP64).
// The archive is not trusted: names are labels, never paths to write to, and an entry never gives more than it announced.
import fs from 'node:fs';
import { pipeline, Transform } from 'node:stream';
import zlib from 'node:zlib';

const MAX_DIRECTORY = 256 << 20, MAX_ENTRIES = 1_000_000;

/** [{ name, size, crc, stream() }]. Throws when the file is not a whole archive: a download cut half-way has no end. */
export function openZipFile(file) {
  const fd = fs.openSync(file, 'r');
  try { return directory(file, fd); } finally { fs.closeSync(fd); }
}

function directory(file, fd) {
  const total = fs.fstatSync(fd).size;
  const at = (from, length) => {
    if (!(from >= 0 && length >= 0 && from + length <= total)) throw new Error('zip: truncated');
    const b = Buffer.alloc(length);
    for (let o = 0; o < length;) { const n = fs.readSync(fd, b, o, length - o, from + o); if (!n) throw new Error('zip: truncated'); o += n; }
    return b;
  };
  const tail = at(Math.max(0, total - 65557), Math.min(total, 65557));
  let e = tail.length - 22;
  while (e >= 0 && !(tail.readUInt32LE(e) === 0x06054b50 && e + 22 + tail.readUInt16LE(e + 20) === tail.length)) e--;
  if (e < 0) throw new Error('zip: no end of central directory');
  let count = tail.readUInt16LE(e + 10), size = tail.readUInt32LE(e + 12), offset = tail.readUInt32LE(e + 16);
  if (e >= 20 && tail.readUInt32LE(e - 20) === 0x07064b50) {
    const b = at(Number(tail.readBigUInt64LE(e - 12)), 56);
    if (b.readUInt32LE(0) !== 0x06064b50) throw new Error('zip: bad ZIP64 end');
    count = Number(b.readBigUInt64LE(32)); size = Number(b.readBigUInt64LE(40)); offset = Number(b.readBigUInt64LE(48));
  }
  if (size > MAX_DIRECTORY || count > MAX_ENTRIES) throw new Error('zip: too many entries');
  const c = at(offset, size), entries = [];
  for (let p = 0, i = 0; i < count; i++) {
    if (p + 46 > c.length || c.readUInt32LE(p) !== 0x02014b50) throw new Error('zip: bad central directory');
    const flags = c.readUInt16LE(p + 8), method = c.readUInt16LE(p + 10), n = c.readUInt16LE(p + 28), extra = p + 46 + n, end = extra + c.readUInt16LE(p + 30), next = end + c.readUInt16LE(p + 32);
    if (next > c.length) throw new Error('zip: bad central directory');
    const name = c.subarray(p + 46, extra).toString('utf8'), crc = c.readUInt32LE(p + 16);
    let packed = c.readUInt32LE(p + 20), full = c.readUInt32LE(p + 24), local = c.readUInt32LE(p + 42);
    for (let q = extra; q + 4 <= end;) { // ZIP64 keeps here the numbers that did not fit, and only those
      const stop = q + 4 + c.readUInt16LE(q + 2);
      if (stop > end) break;
      if (c.readUInt16LE(q) === 1) {
        let r = q + 4;
        const big = () => { if (r + 8 > stop) throw new Error('zip: bad ZIP64 sizes'); r += 8; return Number(c.readBigUInt64LE(r - 8)); };
        if (full === 0xffffffff) full = big();
        if (packed === 0xffffffff) packed = big();
        if (local === 0xffffffff) local = big();
      }
      q = stop;
    }
    p = next;
    if (!name.endsWith('/')) entries.push({ name, size: full, crc, stream: () => content(file, { flags, method, packed, full, local, total }) });
  }
  return entries;
}

function content(file, { flags, method, packed, full, local, total }) {
  if (flags & 1) throw new Error('zip: encrypted');
  if (method !== 0 && method !== 8) throw new Error(`zip: compression method ${method} not supported`);
  const fd = fs.openSync(file, 'r'), h = Buffer.alloc(30);
  let start;
  try {
    if (fs.readSync(fd, h, 0, 30, local) !== 30 || h.readUInt32LE(0) !== 0x04034b50) throw new Error('zip: bad local header');
    start = local + 30 + h.readUInt16LE(26) + h.readUInt16LE(28);
  } finally { fs.closeSync(fd); }
  if (start + packed > total) throw new Error('zip: truncated');
  let seen = 0;
  const count = new Transform({
    transform(b, _, done) { seen += b.length; done(seen > full ? new Error('zip: an entry is larger than announced') : null, b); },
    flush(done) { done(seen === full ? null : new Error('zip: an entry is shorter than announced')); },
  });
  if (!packed) { count.end(); return count; }
  pipeline([fs.createReadStream(file, { start, end: start + packed - 1, highWaterMark: 1 << 20 }), ...(method === 8 ? [zlib.createInflateRaw()] : []), count], () => {}); // an error reaches the reader through `count`
  return count;
}
