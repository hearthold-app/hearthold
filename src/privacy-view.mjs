// « Who saw what »: the audit log of the last seven days, in a few numbers, for the phones of the whole household.
// No title and no question here: only how many. The page may say too much, never too little: what cannot be counted is told.
import fs from 'node:fs';

const DAYS = 7, MAX = 4 * 1024 * 1024, BEFORE = Date.parse('2026-01-01T00:00:00Z'); // Hearthold did not exist: a machine that had lost the time
// What is not for an AI. Everything else is counted, so that a tool added one day is never forgotten here.
const OURS = new Set(['notify', 'recap', 'dossier', 'triage.apply', 'triage.undo']);
// Used by the screen itself as well as by an AI. Before the label « ask: » existed, both were written « home: ».
const SCREEN = new Set(['upcoming_events', 'spending_by_category']);
/** Was this line written for an AI? */
export const byAi = (e) => typeof e?.tool === 'string' && !e.tool.startsWith('home_') && !OURS.has(e.tool) && !(String(e.client || '').startsWith('home:') && SCREEN.has(e.tool));

/** The end of the log only: it grows for years. `cut`: older lines were left out. Null: no log yet. */
function lines(file) {
  let fd;
  try { fd = fs.openSync(file, 'r'); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  try {
    const { size } = fs.fstatSync(fd), n = Math.min(size, MAX), b = Buffer.alloc(n);
    const read = fs.readSync(fd, b, 0, n, size - n), all = b.toString('utf8', 0, read).split('\n');
    if (size > n) all.shift(); // most likely half a line
    return { list: all.filter(Boolean), cut: size > n };
  } finally { fs.closeSync(fd); }
}

/**
 * Null: no log is kept. `empty`: it holds no line that can be read. `since`: it does not go back seven days.
 * `doubt`: lines that cannot be read, or without a possible date; those with no possible date are counted all the same.
 */
export function whoSaw(file, now = Date.now()) {
  if (!file) return null;
  const { list, cut } = lines(file) || { list: [], cut: false }, from = now - DAYS * 864e5, shown = new Set(), kept = new Set(), photos = new Set();
  let times = 0, first = null, doubt = 0;
  for (const l of list) {
    let e;
    try { e = JSON.parse(l); } catch { doubt++; continue; }
    if (typeof e?.tool !== 'string') { doubt++; continue; }
    const at = Date.parse(e.at), dated = at >= BEFORE && at <= now + 864e5;
    if (!dated) doubt++;
    else { first = first === null ? at : Math.min(first, at); if (at < from) continue; }
    if (!byAi(e)) continue;
    times++;
    for (const id of Array.isArray(e.shown) ? e.shown : []) if (e.tool === 'search_photos') photos.add(id); else if (Number.isInteger(id)) shown.add(id);
    for (const id of Array.isArray(e.withheld) ? e.withheld : []) if (Number.isInteger(id)) kept.add(id);
  }
  // A paper shown once was shown, even if another day it was kept back.
  return { days: DAYS, times, papers: shown.size, photos: photos.size, kept: [...kept].filter((id) => !shown.has(id)).length, since: first !== null && first > from ? new Date(first).toISOString() : undefined,
    empty: (first === null && !times) || undefined, doubt: doubt || (cut && first === null) || undefined };
}
export const demoWhoSaw = () => ({ days: DAYS, times: 12, papers: 5, photos: 0, kept: 3 });
