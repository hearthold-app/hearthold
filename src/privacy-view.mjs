// « Who saw what »: the audit log of the last seven days, in a few numbers, for the phones of the whole household.
// No title and no question here: only how many. What cannot be counted for sure is said (« since »), never guessed.
import fs from 'node:fs';

const DAYS = 7, MAX = 4 * 1024 * 1024;
// Used by the screen itself as well as by an AI. Before the label « ask: » existed, both were written « home: ».
const SCREEN = new Set(['upcoming_events', 'spending_by_category']);
const TOOLS = new Set(['search_documents', 'read_document', 'list_subscriptions', 'spending_by_category', 'account_balances', 'upcoming_events', 'create_reminder', 'search_photos', 'upcoming_deadlines', 'triage']);
/** Was this line written for an AI? */
export const byAi = (e) => TOOLS.has(e?.tool) && !(String(e.client || '').startsWith('home:') && SCREEN.has(e.tool));

/** The end of the log only: it grows for years. `cut`: older lines were left out. */
function lines(file) {
  let fd;
  try { fd = fs.openSync(file, 'r'); } catch (e) { if (e.code === 'ENOENT') return { list: [], cut: false }; throw e; }
  try {
    const { size } = fs.fstatSync(fd), n = Math.min(size, MAX), b = Buffer.alloc(n);
    const read = fs.readSync(fd, b, 0, n, size - n), all = b.toString('utf8', 0, read).split('\n');
    if (size > n) all.shift(); // most likely half a line
    return { list: all.filter(Boolean), cut: size > n };
  } finally { fs.closeSync(fd); }
}

/** null when no log is kept: nothing can be said then. */
export function whoSaw(file, now = Date.now()) {
  if (!file) return null;
  const from = now - DAYS * 864e5, { list, cut } = lines(file), shown = new Set(), kept = new Set();
  let times = 0, first = null, unreadable = 0;
  for (const l of list) {
    let e;
    try { e = JSON.parse(l); } catch { unreadable++; continue; }
    const at = Date.parse(e?.at);
    if (!Number.isFinite(at)) { unreadable++; continue; }
    first ??= at;
    if (at < from || !byAi(e)) continue;
    times++;
    for (const id of Array.isArray(e.shown) ? e.shown : []) if (Number.isInteger(id)) shown.add(id);
    for (const id of Array.isArray(e.withheld) ? e.withheld : []) if (Number.isInteger(id)) kept.add(id);
  }
  // A paper shown once was shown, even if another day it was kept back.
  return { days: DAYS, times, papers: shown.size, kept: [...kept].filter((id) => !shown.has(id)).length, since: cut && first > from ? new Date(first).toISOString() : undefined, unreadable: unreadable || undefined };
}
export const demoWhoSaw = () => ({ days: DAYS, times: 12, papers: 5, kept: 3 });
