// The papers on the screen of the household: found, seen and opened without another application (docs/accueil.md).
// Same rules as for the AI, and stricter on one point: a paper without any text cannot be judged, and its picture would be given away.
// What is confidential is counted, never named nor given here. It opens in Paperless, with its password.
import { clean } from './privacy.mjs';

const LIST = 30, LIMITS = { file: 80 << 20, thumb: 2 << 20, files: 8, thumbs: 6, waiting: 90, answer: 20_000, stall: 60_000 };
const FILES = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }; // shown by the browser itself; anything else is refused

/** At most `max` at once, `waiting` more in a queue. take(res): true, or false when full or when the phone is gone. */
function gate(max, waiting) {
  let used = 0;
  const queue = [];
  const leave = () => { const next = queue.shift(); if (next) next(true); else used--; };
  return { leave, take(res) {
    if (res.destroyed) return false;
    if (used < max) { used++; return true; }
    if (queue.length >= waiting) return false;
    return new Promise((ok) => {
      const gone = () => { const i = queue.indexOf(turn); if (i >= 0) { queue.splice(i, 1); ok(false); } };
      const turn = () => { res.off('close', gone); ok(true); };
      res.once('close', gone); queue.push(turn);
    });
  } };
}

/** `raw`: the papers of the whole household, for the file of a paper already allowed through `documents` (one's own view of them). */
export function createPapers({ policy, raw, limits = {} }) {
  const L = { ...LIMITS, ...limits }, files = gate(L.files, 0), thumbs = gate(L.thumbs, L.waiting);
  const brief = (d) => ({ id: d.id, title: d.title, type: d.type, from: d.correspondent, date: d.created, deadline: d.deadline, label: d.deadline_label });
  const visible = (d) => policy.classify(d).show && (/\S/.test(d.content || '') || policy.trusted.has(d.type));
  /** The paper as this person may see it, read again each time: a type changed in Paperless counts at once. */
  const allowed = async (documents, id) => { const d = await documents.document(id); return d && visible(d) ? d : null; };
  return {
    async list(documents, audit, text) {
      const q = clean(text, 200), found = q ? (await documents.search(q)).documents : await documents.recent(LIST);
      // Judged on the whole text, never on the beginning a list gives; a paper that does not come back is not shown.
      const whole = new Map((await documents.whole(found.filter((d) => policy.classify(d).show).map((d) => d.id))).map((d) => [d.id, d]));
      const shown = found.map((d) => whole.get(d.id)).filter((d) => d && visible(d)), ids = new Set(shown.map((d) => d.id));
      audit.record({ tool: 'home_papers', args: q ? { query: q } : {}, shown: [...ids], withheld: found.filter((d) => !ids.has(d.id)).map((d) => d.id) });
      return { papers: shown.map(brief), hidden: q ? 0 : found.length - shown.length }; // counted for a search, it would answer « is there a paper about this illness? »
    },
    async one(documents, audit, id) {
      const d = await allowed(documents, id);
      audit.record({ tool: 'home_paper', args: { id }, ...(d ? { shown: [id] } : { withheld: [id] }) });
      return d && { ...brief(d), file: typeof raw.open === 'function' };
    },
    /**
     * The first page as a picture, or the file, passed on as it arrives: never whole in memory. The place is given back once `res` is
     * closed, and neither a stuck Paperless nor a phone that stops reading keeps it. Null: refused, unknown, or not simply shown by a browser.
     */
    async file(documents, audit, id, thumb, res, start) {
      const places = thumb ? thumbs : files, max = thumb ? L.thumb : L.file;
      if (!(await places.take(res))) return res.destroyed ? undefined : 'busy';
      const stop = new AbortController(), gone = () => stop.abort();
      let timer;
      const within = (ms, p) => { let no; const cut = new Promise((_, r) => { no = () => r(new Error(`paper ${id}: too slow, or the phone is gone`)); }); clearTimeout(timer); timer = setTimeout(gone, ms); stop.signal.addEventListener('abort', no, { once: true }); if (stop.signal.aborted) no(); return Promise.race([p, cut]).finally(() => { clearTimeout(timer); stop.signal.removeEventListener('abort', no); }); };
      res.once('close', gone);
      try {
        if (typeof raw.open !== 'function' || !(await within(L.answer, allowed(documents, id)))) return null;
        const f = await within(L.answer, raw.open(id, thumb ? 'thumb' : 'download', stop.signal)), ext = Object.hasOwn(FILES, f.mime) ? FILES[f.mime] : null;
        if (!ext || (thumb && ext === 'pdf')) return null;
        audit.record({ tool: thumb ? 'home_paper_thumb' : 'home_paper_file', args: { id }, shown: [id] });
        const parts = f.body?.[Symbol.asyncIterator]();
        let size = 0, started = false;
        for (let c; parts && !(c = await within(L.answer, parts.next())).done;) {
          if ((size += c.value.length) > max) throw new Error(`paper ${id} is larger than ${max >> 20} MB`);
          if (!started) { started = true; start(f.mime, `papier-${id}.${ext}`); }
          if (!res.write(c.value)) await within(L.stall, new Promise((r) => res.once('drain', r)));
        }
        if (!started) return null;
        const sent = new Promise((r) => res.once('close', r).once('finish', r));
        res.end();
        await within(L.stall, sent);
      } finally { stop.abort(); clearTimeout(timer); res.off('close', gone); places.leave(); }
    },
  };
}
