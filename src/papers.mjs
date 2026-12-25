// The papers on the screen of the household: found, seen and opened without another application (docs/accueil.md).
// Same rules as for the AI: a confidential paper is counted, never named nor given here. It opens in Paperless, with its password.
import { clean } from './privacy.mjs';

const LIST = 30, MAX_FILE = 80 << 20, MAX_THUMB = 2 << 20;
const FILES = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }; // shown by the browser itself; anything else is refused

/** `raw`: the papers of the whole household, for the file of a paper already allowed through `documents` (one's own view of them). */
export function createPapers({ policy, raw }) {
  const brief = (d) => ({ id: d.id, title: d.title, type: d.type, from: d.correspondent, date: d.created, deadline: d.deadline, label: d.deadline_label });
  let sending = 0;
  /** The paper as this person may see it, read again each time: a type changed in Paperless counts at once. */
  const allowed = async (documents, id) => { const d = await documents.document(id); return d && policy.classify(d).show ? d : null; };
  return {
    async list(documents, audit, text) {
      const q = clean(text, 200), found = q ? (await documents.search(q)).documents : await documents.recent(LIST);
      const shown = found.filter((d) => policy.classify(d).show);
      audit.record({ tool: 'home_papers', args: q ? { query: q } : {}, shown: shown.map((d) => d.id), withheld: found.filter((d) => !shown.includes(d)).map((d) => d.id) });
      return { papers: shown.map(brief), hidden: found.length - shown.length };
    },
    async one(documents, audit, id) {
      const d = await allowed(documents, id);
      audit.record({ tool: 'home_paper', args: { id }, ...(d ? { shown: [id] } : { withheld: [id] }) });
      return d && { ...brief(d), file: typeof raw.download === 'function' };
    },
    /** The first page as a picture, or the file. Null: refused, unknown, or of a kind the browser would not simply show. */
    async file(documents, audit, id, thumb) {
      if (sending >= 8) return 'busy'; // each one is held in memory
      sending++;
      try {
        if (typeof raw.download !== 'function' || !(await allowed(documents, id))) return null;
        const f = thumb ? await raw.thumb(id, MAX_THUMB) : await raw.download(id, MAX_FILE), ext = Object.hasOwn(FILES, f.mime) ? FILES[f.mime] : null;
        if (!ext || (thumb && ext === 'pdf')) return null;
        if (!thumb) audit.record({ tool: 'home_paper_file', args: { id }, shown: [id] });
        return { ...f, name: `papier-${id}.${ext}` };
      } finally { sending--; }
    },
  };
}
