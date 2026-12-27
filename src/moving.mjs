// « Moving in »: an export of Google or Apple brought from a phone or a computer of the household (/home/moving). Off by default.
// The file is put away as soon as it is there, without a question; what it brought can be taken back for a month.
// The export stays in memory. On the disk, only what is needed to undo: fingerprints, and the names of the calendars.
// It goes on by itself when the phone sleeps. If the box restarts, the same file goes on from there: nothing arrives twice.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Worker } from 'node:worker_threads';

const MB = 1 << 20;
export const MAX_EXPORT = 60 * MB;
const LIMITS = { archive: MAX_EXPORT, file: 64 * MB, total: 64 * MB, items: 100_000, item: 10 * MB };
// Measured in the image of the box: with these, the worst file goes through or is refused with 700 MB of memory. Above, it took the whole server down.
const KEEP = 30 * 60e3, UPLOAD = 280e3, LOOK = 180e3, SHOWN = 20, UNDO_FOR = 30 * 864e5;

/** { done: promise of { result } | { refused } | { failed }, stop() } */
function inThread(task, on, maxTime) {
  const w = new Worker(new URL('./moving-worker.mjs', import.meta.url), { workerData: task, resourceLimits: { maxOldGenerationSizeMb: 384 } });
  let timer = null;
  const done = new Promise((resolve) => {
    w.on('message', (m) => { if (m.progress) on.progress?.(m.progress); else if (m.added) on.added?.(m.added); else resolve(m); });
    w.on('error', (e) => resolve(e.code === 'ERR_WORKER_OUT_OF_MEMORY' ? { refused: { code: 'content-too-large' } } : { failed: e.message }));
    w.on('exit', () => resolve({ failed: 'stopped' }));
    if (maxTime) { timer = setTimeout(() => { resolve({ failed: 'too slow' }); w.terminate(); }, maxTime); timer.unref(); }
  });
  return { done: done.finally(() => { clearTimeout(timer); w.terminate(); }), stop: () => w.terminate() };
}

/** What each import added, one file each, for a month: { id, at, subject, parts: [{ kind, name }], items: [{ path, href, etag }] }. */
class Brought {
  constructor(dir, now) { this.dir = path.join(dir, 'moving'); this.now = now; }
  file(id) { return path.join(this.dir, `${id}.json`); }
  save(b) {
    if (!b.items.length) return;
    fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    fs.writeFileSync(this.file(b.id) + '.tmp', JSON.stringify(b), { mode: 0o600 }); fs.renameSync(this.file(b.id) + '.tmp', this.file(b.id));
  }
  forget(id) { fs.rmSync(this.file(id), { force: true }); }
  all() {
    let names; try { names = fs.readdirSync(this.dir); } catch { return []; }
    return names.filter((f) => /^[0-9a-f-]{36}\.json$/.test(f)).flatMap((f) => {
      try { const b = JSON.parse(fs.readFileSync(path.join(this.dir, f), 'utf8')); if (this.now() - b.at < UNDO_FOR) return [b]; this.forget(b.id); } catch { /* cut while it was written */ }
      return [];
    }).sort((a, b) => b.at - a.at);
  }
}

/** `subjects`: { calendars: { home, user, password } }: where each one goes, with an account that can only write there. */
export function createMoving({ subjects, stateDir, audit, log = () => {}, now = Date.now, max = MAX_EXPORT, start = inThread }) {
  const brought = new Brought(stateDir, now);
  let job = null;
  const answer = (code, body) => ({ code, body: typeof body === 'string' ? { error: body } : body });
  const working = () => job && ['reading', 'adding', 'undoing'].includes(job.state);
  const drop = () => { clearTimeout(job?.timer); job = null; };
  const rest = (j) => { clearTimeout(j.timer); j.timer = setTimeout(() => { if (job === j && !working()) drop(); }, KEEP); j.timer.unref?.(); }; // an export forgotten there leaves the memory
  const task = (j, go) => ({ subject: j.subject, buf: j.buf, name: j.name, go, limits: { ...LIMITS, archive: max }, ...subjects[j.subject] });
  const view = (device) => {
    const earlier = working() ? undefined : brought.all().map(({ id, at, parts, items }) => ({ id, at: new Date(at).toISOString().slice(0, 10), parts, count: items.length }));
    if (!job) return { state: 'empty', earlier };
    if (job.device !== device) return { state: working() ? 'busy' : 'empty', earlier }; // what it holds is for the phone that brought it
    const { id, subject, state, progress, report } = job;
    return { id, subject, state, progress, report, earlier };
  };
  const figures = (r) => ({ ...r, parts: r.parts.map((p) => (Array.isArray(p.missing) ? { ...p, missing: p.missing.slice(0, SHOWN), lost: p.missing.length } : p)) });

  /** Adds what is not there yet. The work goes on without the phone, unless that phone is removed from the household. */
  function add(mine, still) {
    const of = mine.fresh; let before = 0, last = null, checked = now();
    clearTimeout(mine.timer); mine.state = 'adding'; mine.progress = { done: 0, of };
    const run = start(task(mine, true), {
      added: (a) => mine.batch.items.push(a),
      progress: (p) => {
        if (last && (p.part !== last.part || p.done < last.done)) before += last.done;
        last = p; mine.progress = { done: Math.min(before + p.done, of), of };
        if (now() - checked > 2000) { checked = now(); keep(mine.batch); if (!still()) { mine.removed = true; run.stop(); } }
      },
    });
    run.done.then((r) => {
      const x = r.result; keep(mine.batch);
      audit.record({ tool: 'home_moving', args: { device: mine.device, subject: mine.subject, ...(x ? { items: x.total, added: Math.max(0, x.fresh - x.missing), missing: x.missing } : { stopped_at: mine.progress.done }) }, ...(x ? {} : { error: mine.removed ? 'phone removed' : 'stopped' }) });
      if (x) { mine.report = figures(x); mine.state = 'done'; mine.buf = null; } else { log(`moving in: ${r.failed || r.refused?.code}`); mine.state = 'stopped'; }
      if (mine.removed && job === mine) drop(); else rest(mine);
    });
  }
  const keep = (batch) => { try { brought.save(batch); } catch (e) { log(`moving in: what was added cannot be written down (${e.code || e.name}), it could not be taken back`); } };

  return {
    subjects: Object.keys(subjects),
    state: (device) => answer(200, view(device)),

    /** The file, put away as soon as it is read. `still`: is the phone still connected to the box? */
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
      const r = await start(task(mine, false), {}, LOOK).done, x = r.result;
      if (r.refused) return over(answer(422, { error: 'refused', ...r.refused }));
      if (r.failed) { log(`moving in: ${r.failed}`); return over(answer(502, 'not available')); }
      if (!x.total) return over(answer(422, { error: 'refused', code: 'nothing', notes: x.notes }));
      if (!still()) return over(answer(401, 'not paired'));
      if (!x.fresh) { mine.report = { ...x, parts: x.parts.map((p) => ({ ...p, arrived: p.total })) }; mine.state = 'done'; mine.buf = null; rest(mine); return answer(200, view(device)); }
      mine.fresh = x.fresh; mine.batch = { id: mine.id, at: now(), subject, parts: x.parts.filter((p) => p.fresh).map(({ kind, name: n }) => ({ kind, name: n })), items: [] };
      add(mine, still);
      return answer(202, view(device));
    },

    /** After a failure: it goes on from there. */
    resume(id, device, still = () => true) {
      if (!job || job.id !== id || job.device !== device) return answer(410, 'gone');
      if (job.state === 'stopped') add(job, still);
      return answer(202, view(device));
    },

    /** Takes back what one import added, from any phone of the whole household. What somebody edited since stays. */
    undo(id, device) {
      if (working()) return answer(409, 'busy');
      const b = brought.all().find((x) => x.id === id);
      if (!b || !Object.hasOwn(subjects, b.subject)) return answer(410, 'gone');
      drop();
      const mine = job = { id, device, subject: b.subject, state: 'undoing', progress: { done: 0, of: b.items.length } };
      start({ subject: b.subject, items: b.items, ...subjects[b.subject] }, { progress: (p) => { mine.progress = p; } }).done.then((r) => {
        const x = r.result;
        audit.record({ tool: 'home_moving_undo', args: { device, subject: b.subject, ...x }, ...(x ? {} : { error: 'stopped' }) });
        if (x) { brought.forget(id); mine.report = x; mine.state = 'undone'; } else { log(`moving in, undo: ${r.failed}`); mine.state = 'undo-stopped'; }
        rest(mine);
      });
      return answer(202, view(device));
    },

    /** Nothing more to see. What was added stays. */
    drop(id, device) {
      if (job?.id === id && job.device === device) { if (working()) return answer(409, 'busy'); drop(); }
      return answer(200, view(device));
    },
  };
}
