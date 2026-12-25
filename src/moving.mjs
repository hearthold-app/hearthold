// « Moving in »: an export of Google or Apple brought from a phone or a computer of the household (/home/moving). Off by default.
// One at a time, in memory only: nothing of the file is written to a disk. First a look, then, when asked, it adds and never does more.
// It goes on by itself when the phone sleeps. If the box restarts, the same file goes on from there: nothing arrives twice.
import crypto from 'node:crypto';
import { Worker } from 'node:worker_threads';

const MB = 1 << 20;
export const MAX_EXPORT = 60 * MB;
const LIMITS = { archive: MAX_EXPORT, file: 64 * MB, total: 128 * MB, items: 100_000, item: 10 * MB };
const KEEP = 30 * 60e3, UPLOAD = 280e3, LOOK = 180e3, SHOWN = 20;

/** { done: promise of { result } | { refused } | { failed }, stop() } */
function inThread(task, onProgress, maxTime) {
  const w = new Worker(new URL('./moving-worker.mjs', import.meta.url), { workerData: task, resourceLimits: { maxOldGenerationSizeMb: 768 } });
  let timer = null;
  const done = new Promise((resolve) => {
    w.on('message', (m) => { if (m.progress) onProgress(m.progress); else resolve(m); });
    w.on('error', (e) => resolve(e.code === 'ERR_WORKER_OUT_OF_MEMORY' ? { refused: { code: 'content-too-large' } } : { failed: e.message }));
    w.on('exit', () => resolve({ failed: 'stopped' }));
    if (maxTime) { timer = setTimeout(() => { resolve({ failed: 'too slow' }); w.terminate(); }, maxTime); timer.unref(); }
  });
  return { done: done.finally(() => { clearTimeout(timer); w.terminate(); }), stop: () => w.terminate() };
}

/** `subjects`: { calendars: { home, user, password } }: where each one goes, with an account that can only write there. */
export function createMoving({ subjects, audit, log = () => {}, now = Date.now, max = MAX_EXPORT, start = inThread }) {
  let job = null;
  const answer = (code, body) => ({ code, body: typeof body === 'string' ? { error: body } : body });
  const working = () => job && (job.state === 'reading' || job.state === 'adding');
  const drop = () => { clearTimeout(job?.timer); job = null; };
  const rest = (j) => { clearTimeout(j.timer); j.at = now(); j.timer = setTimeout(() => { if (job === j && !working()) drop(); }, KEEP); j.timer.unref?.(); }; // an export forgotten there leaves the memory
  const task = (j, go) => ({ subject: j.subject, buf: j.buf, name: j.name, go, limits: { ...LIMITS, archive: max }, ...subjects[j.subject] });
  const view = (device) => {
    if (!job) return { state: 'empty' };
    if (job.device !== device) return { state: working() ? 'busy' : 'empty' }; // what it holds is for the phone that brought it
    const { id, subject, name, state, look, progress, report } = job;
    return { id, subject, name, state, look, progress, report };
  };
  const figures = (r) => ({ ...r, parts: r.parts.map((p) => (Array.isArray(p.missing) ? { ...p, missing: p.missing.slice(0, SHOWN), lost: p.missing.length } : p)) });

  return {
    subjects: Object.keys(subjects),
    state: (device) => answer(200, view(device)),

    /** The file, then what it holds. `still`: is the phone still connected to the box? */
    async bring(req, device, subject, still = () => true) {
      if (!Object.hasOwn(subjects, subject)) return answer(400, 'unknown subject');
      if (Number(req.headers['content-length']) > max) return answer(413, 'too large');
      if (working()) return answer(409, 'busy');
      drop();
      let name = 'import';
      try { name = decodeURIComponent(String(req.headers['x-file-name'] ?? '')).replace(/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').slice(-120) || name; } catch { /* unreadable: the default name */ }
      const mine = job = { id: crypto.randomUUID(), device, subject, name, state: 'reading' }, slow = setTimeout(() => req.destroy?.(new Error('too slow')), UPLOAD);
      const over = (r) => { if (job === mine) drop(); return r; };
      try {
        const parts = []; let size = 0;
        for await (const c of req) { if ((size += c.length) > max) return over(answer(413, 'too large')); parts.push(c); }
        mine.buf = Buffer.concat(parts, size);
      } catch { return over(answer(400, 'cut')); } finally { clearTimeout(slow); }
      if (!still()) return over(answer(401, 'not paired'));
      const r = await start(task(mine, false), () => {}, LOOK).done;
      if (r.refused) return over(answer(422, { error: 'refused', ...r.refused }));
      if (r.failed) { log(`moving in: ${r.failed}`); return over(answer(502, 'not available')); }
      if (!r.result.total) return over(answer(422, { error: 'refused', code: 'nothing', notes: r.result.notes }));
      if (!still()) return over(answer(401, 'not paired'));
      mine.look = figures(r.result); mine.state = 'look'; rest(mine);
      return answer(200, view(device));
    },

    /** « Add »: answers at once, the work goes on without the phone. The same again after a failure: it goes on from there. */
    add(id, device, still = () => true) {
      if (!job || job.id !== id || job.device !== device) return answer(410, 'gone');
      if (job.state === 'adding' || job.state === 'done') return answer(200, view(device)); // tapped twice
      if (job.state === 'reading') return answer(409, 'busy');
      const mine = job, of = mine.look.fresh; let before = 0, last = null, checked = now();
      clearTimeout(mine.timer); mine.state = 'adding'; mine.progress = { done: 0, of };
      const run = start(task(mine, true), (p) => {
        if (last && (p.part !== last.part || p.done < last.done)) before += last.done;
        last = p; mine.progress = { done: Math.min(before + p.done, of), of };
        if (now() - checked > 2000) { checked = now(); if (!still()) { mine.removed = true; run.stop(); } }
      });
      run.done.then((r) => {
        const x = r.result;
        audit.record({ tool: 'home_moving', args: { device, subject: mine.subject, ...(x ? { items: x.total, added: Math.max(0, x.fresh - x.missing), missing: x.missing } : { stopped_at: mine.progress.done }) }, ...(x ? {} : { error: mine.removed ? 'phone removed' : 'stopped' }) });
        if (x) { mine.report = figures(x); mine.state = 'done'; mine.buf = null; } else { log(`moving in: ${r.failed || r.refused?.code}`); mine.state = 'stopped'; }
        if (mine.removed && job === mine) drop(); else rest(mine);
      });
      return answer(202, view(device));
    },

    /** Another file, or nothing more to see. What was added stays. */
    drop(id, device) {
      if (job?.id !== id || job.device !== device) return answer(200, { state: 'empty' });
      if (working()) return answer(409, 'busy');
      drop(); return answer(200, { state: 'empty' });
    },
  };
}
