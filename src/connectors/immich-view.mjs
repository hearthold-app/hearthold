// Photos of Immich for the screen of the household, read-only. A key of its own (asset.read, asset.view): the one of the AI still cannot
// open an image. Never the place, the people nor the name of the file: they stop here. Reduced images only, never the original.
import { readJson } from '../privacy.mjs';

export class ImmichView {
  constructor({ url, view_key }, fetchImpl = fetch, wait = 10_000) { this.wait = wait; this.api = url + '/api'; this.key = view_key; this.fetch = fetchImpl; }

  async call(path, wait = 20_000) {
    const r = await this.fetch(new URL(this.api + path), { redirect: 'error', signal: AbortSignal.timeout(wait), headers: { 'x-api-key': this.key } });
    if (r.status === 401 || r.status === 403) throw new Error(`Immich: access refused (HTTP ${r.status}), the key of the photos needs asset.read and asset.view`);
    if (!r.ok) throw Object.assign(new Error(`Immich HTTP ${r.status}`), { status: r.status });
    return r;
  }

  /** The months that hold photos, latest first. Neither the archive, the bin nor the locked folder. */
  async months() {
    return (await readJson(await this.call('/timeline/buckets?visibility=timeline'), 'Immich'))
      .map((b) => ({ month: String(b.timeBucket).slice(0, 7), count: Number(b.count) || 0 })).filter((b) => /^\d{4}-\d{2}$/.test(b.month) && b.count > 0).sort((a, b) => b.month.localeCompare(a.month));
  }

  /** One month, latest first. The day is the one of the place where the photo was taken. */
  async month(month) {
    const b = await readJson(await this.call(`/timeline/bucket?visibility=timeline&timeBucket=${month}-01`), 'Immich'), at = (i) => {
      const s = String(b.fileCreatedAt?.[i] || ''), t = Date.parse(/Z|[+-]\d\d:\d\d$/.test(s) ? s : s + 'Z');
      return Number.isNaN(t) ? null : new Date(t + (Number(b.localOffsetHours?.[i]) || 0) * 3600e3).toISOString();
    };
    return (b.id || []).map((id, i) => ({ id: String(id), at: at(i), video: b.isImage?.[i] === false })).filter((a, i) => a.at && !b.isTrashed?.[i] && [undefined, 'timeline'].includes(b.visibility?.[i])).sort((x, y) => y.at.localeCompare(x.at))
      .map((a) => ({ id: a.id, day: a.at.slice(0, 10), video: a.video }));
  }

  /** Ten seconds at most, from the question to the last byte: a stuck Immich must not hold the others. Made by Immich: a few hundred pixels (thumbnail) or 1440 high (preview), without what the camera wrote in the original. */
  async image(id, size, max = 12e6) {
    const r = await this.call(`/assets/${encodeURIComponent(id)}/thumbnail?size=${size}`, this.wait), type = String(r.headers.get('content-type') || '').split(';')[0].trim().toLowerCase(), parts = [];
    if (!['image/webp', 'image/jpeg', 'image/png', 'image/avif'].includes(type)) throw new Error('Immich: not an image');
    let n = 0;
    for await (const c of r.body ?? []) { if ((n += c.length) > max) throw new Error('Immich: an image is too large'); parts.push(c); }
    return { data: Buffer.concat(parts), type };
  }
}
