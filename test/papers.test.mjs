// The papers on the phone: what is confidential, or belongs to someone else, never leaves the box this way.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { Paperless } from '../src/connectors/paperless.mjs';
import { DemoDocuments } from '../src/connectors/demo.mjs';
import { createHome, Devices, parseHome } from '../src/home.mjs';
import { loadConfig } from '../src/config.mjs';
import { createPapers } from '../src/papers.mjs';
import { collectDeadlines } from '../src/tools.mjs';

const TYPES = ['Facture', 'Fiche de paie', 'Contrat'];
const DOCS = [
  { id: 1, title: 'Facture eau', document_type: 1, content: 'Votre facture d eau du trimestre', tags: [] }, { id: 2, title: 'Paie de mars', document_type: 2, content: 'x', tags: [] },
  { id: 3, title: 'Contrat bizarre', document_type: 3, content: 'Contrat de location du garage', tags: [], mime: 'text/html' }, { id: 5, title: 'Divers mars', document_type: 1, content: `${'mot '.repeat(300)} Bulletin de paie. Net à payer 1 900 €`, tags: [] }, { id: 6, title: 'Scan 0042', document_type: 1, content: ' \n', tags: [] },
  { id: 7, title: 'Scan 0043', document_type: 1, content: 'N° 12 . FRA <<', tags: [] }, { id: 8, title: 'Scan sans fin', document_type: 1, content: `${'mot '.repeat(60000)} Bulletin de paie`, tags: [] }, { id: 4, title: 'Sans type', document_type: null, content: 'Bulletin de paie. Net à payer 1 900 €', tags: [] },
];
async function make({ papers = true, scope = null } = {}) {
  const asked = [], dir = fs.mkdtempSync(path.join(os.tmpdir(), 'papers-')), policy = loadConfig({ demo: true }).policy, lines = [];
  const json = (x) => new Response(JSON.stringify(x), { headers: { 'Content-Type': 'application/json' } });
  const paperless = new Paperless({ url: 'http://paperless:8000', token: 't' }, policy, async (u) => {
    const { pathname: p, searchParams: q } = new URL(u); asked.push(p + (q.get('query') ? `?${q.get('query')}` : ''));
    if (p === '/api/document_types/') return json({ results: TYPES.map((name, i) => ({ id: i + 1, name })) });
    if (/correspondents|custom_fields|tags/.test(p)) return json({ results: [] });
    if (p === '/api/documents/') { // as Paperless: a list may cut the text at 550 characters
      const l = DOCS.filter((d) => !q.get('query') || d.title.toLowerCase().includes(q.get('query')));
      return json({ count: l.length, results: l.map((d) => (q.get('truncate_content') ? { ...d, content: d.content.slice(0, 550) } : d)) });
    }
    const [, id, what] = /documents\/(\d+)\/(\w*)/.exec(p), d = DOCS.find((x) => x.id === Number(id));
    if (!d) return new Response('', { status: 404 });
    if (what === 'thumb') return new Response('IMG', { headers: { 'Content-Type': 'image/webp' } });
    if (what === 'download') return new Response('%PDF-1.7', { headers: { 'Content-Type': d.mime || 'application/pdf' } });
    return json(d);
  });
  const one = { document: async (id) => { const d = await paperless.document(id); return d && scope(d) ? d : null; }, search: (q) => paperless.search(q, { filter: scope }), recent: (n) => paperless.recent(n, { filter: scope }) };
  const audit = { record: (x) => lines.push(x), forClient: () => audit };
  const handle = createHome({ home: { ...parseHome({ enabled: true, papers }), state_dir: dir }, principals: [{ id: null, sources: { documents: paperless } }, { id: 'lea', sources: scope ? { documents: one } : {} }], policy, audit });
  const srv = http.createServer((req, res) => handle(req, res, new URL(req.url, 'http://x')));
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}/home/`, devices = new Devices(dir);
  const phone = (member) => { const { cookie } = devices.exchange(devices.newCode(member), 't'); return (p, extra) => fetch(base + p, { headers: { Cookie: `__Secure-hearthold_home=${cookie}` }, ...extra }); };
  return { base, phone, asked, lines, end: () => { srv.close(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

test('papers: listed, searched and opened; the confidential ones are only counted', async () => {
  const x = await make(), get = x.phone(null);
  const all = await (await get('papers')).json(); assert.deepEqual(all.papers.map((p) => p.id), [1, 3]); assert.equal(all.hidden, 6); assert.doesNotMatch(JSON.stringify(all), /Paie|Sans type|Divers|Scan|content/, 'neither a payslip recognised far into its text, nor a scan without text, badly read, or too long to be judged');
  const guess = await (await get('papers?q=paie')).json(); assert.deepEqual(guess, { papers: [], hidden: 0 }, 'a search does not tell that something confidential matches');
  assert.deepEqual((await (await get('papers?q=eau')).json()).papers.map((p) => p.title), ['Facture eau']);
  assert.equal((await (await get('paper?id=1')).json()).file, true);
  const f = await get('paper-file?id=1'); assert.equal(f.status, 200); assert.equal(f.headers.get('content-type'), 'application/pdf'); assert.equal(f.headers.get('cache-control'), 'no-store'); assert.match(f.headers.get('content-disposition'), /^inline; filename="papier-1.pdf"$/); assert.equal(f.headers.get('cross-origin-resource-policy'), 'same-origin');
  assert.equal((await get('paper-thumb?id=1')).headers.get('content-type'), 'image/webp');
  x.asked.length = 0;
  for (const p of ['paper', 'paper-thumb', 'paper-file']) for (const id of [2, 4, 5, 6, 7, 8]) { const r = await get(`${p}?id=${id}`); assert.equal(r.status, 404, `${p} ${id}`); assert.doesNotMatch(await r.text(), /Paie|IMG|PDF/); }
  assert.ok(!x.asked.some((p) => /thumb|download/.test(p)), 'the file of a confidential paper is not even fetched');
  assert.equal((await get('paper-file?id=3')).status, 404, 'a page of the web is never served from the address of the box');
  for (const id of ['', '0', '-1', '1/../2', 'x', '1e3', '99999999999']) assert.equal((await get(`paper-file?id=${encodeURIComponent(id)}`)).status, 400, id);
  assert.equal((await get('paper-file?id=77')).status, 404); for (const t of ['home_paper_file', 'home_paper_thumb']) assert.ok(x.lines.some((l) => l.tool === t && l.shown[0] === 1), `${t} leaves a trace`);
  x.asked.length = 0; assert.equal((await get('paper-file?id=1', { method: 'HEAD' })).status, 405); assert.ok(!x.asked.length, 'HEAD fetches nothing');
  x.end();
});

test('papers: nothing without a connected phone, by POST, or when it is off', async () => {
  const x = await make(); for (const p of ['papers', 'paper?id=1', 'paper-thumb?id=1', 'paper-file?id=1']) { assert.equal((await fetch(x.base + p)).status, 401, p); assert.equal((await x.phone(null)(p, { method: 'POST' })).status, 405, p); }
  assert.ok(!x.asked.length); x.end();
  const off = await make({ papers: false }); assert.equal((await off.phone(null)('paper-file?id=1')).status, 403); assert.equal((await (await off.phone(null)('data')).json()).papers, undefined); assert.ok(!off.asked.some((p) => /download/.test(p))); off.end();
  assert.equal(parseHome({}).papers, false); assert.throws(() => parseHome({ papers: 'yes' }), /true or false/);
});

test('papers: a member gets their own only, the file included', async () => {
  const x = await make({ scope: (d) => d.id === 3 }), get = x.phone('lea');
  assert.deepEqual((await (await get('papers')).json()).papers.map((p) => p.id), [3]); assert.equal((await (await get('papers')).json()).hidden, 0, 'the papers of the others are not even counted');
  for (const p of ['paper', 'paper-thumb', 'paper-file']) assert.equal((await get(`${p}?id=1`)).status, 404, p);
  assert.equal((await get('paper?id=3')).status, 200); x.end();
  const none = await make(); assert.equal((await none.phone('lea')('papers')).status, 403); none.end();
});

test('papers: the demo lists them, and has no file to give', async () => {
  const d = new DemoDocuments(), l = await d.recent(5); assert.equal(l.length, 5); assert.ok(l[0].created >= l[4].created); assert.equal(typeof d.download, 'undefined');
});

/** The real file route over HTTP, on papers whose bytes are made here. */
async function files(open, limits) {
  const papers = createPapers({ policy: loadConfig({ demo: true }).policy, raw: { open }, limits }), documents = { document: async (id) => ({ id, title: 'Facture', type: 'Facture', content: 'Votre facture d eau du trimestre' }) }, out = { errors: [] };
  const srv = http.createServer(async (req, res) => {
    try { const x = await papers.file(documents, { record() {} }, 1, req.url === '/thumb', res, (type) => res.writeHead(200, { 'Content-Type': type })); if (x === 'busy') res.writeHead(503).end(); else if (x === null) res.writeHead(404).end(); }
    catch (e) { out.errors.push(e.message); if (res.headersSent) res.destroy(); else if (!res.destroyed) res.writeHead(502).end(); }
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const at = { host: '127.0.0.1', port: srv.address().port, agent: false };
  const go = (p = '/file') => new Promise((ok) => { const r = http.get({ ...at, path: p }, (res) => ok({ status: res.statusCode, res, req: r })); r.on('error', () => ok({ status: 0, req: r })); });
  return Object.assign(out, { go, end: () => { srv.closeAllConnections(); srv.close(); } });
}
const pdf = (n, size = 1 << 20) => async () => { let read = 0; return { mime: 'application/pdf', body: { async *[Symbol.asyncIterator]() { for (; read < n; read++) yield Buffer.alloc(size); } }, get read() { return read; } }; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('papers: phones that do not read hold neither memory nor a place for ever', async () => {
  let made = 0;
  const x = await files(async () => ({ mime: 'application/pdf', body: { async *[Symbol.asyncIterator]() { for (let i = 0; i < 60; i++) { made++; yield Buffer.alloc(1 << 20); } } } }), { files: 3, stall: 400 });
  const held = await Promise.all([1, 2, 3].map(() => x.go())); // answered, never read
  assert.deepEqual(held.map((h) => h.status), [200, 200, 200]); await wait(150);
  assert.ok(made < 60, `${made} MB asked of Paperless for three phones that read nothing`);
  assert.equal((await x.go()).status, 503, 'a place counts until the file has left');
  await wait(500); const after = await x.go(); assert.equal(after.status, 200, 'given back after a while'); after.req.destroy(); x.end();
});

test('papers: thumbnails wait their turn, and a stuck Paperless gives the places back', async () => {
  const t = await files(async () => { await wait(20); return { mime: 'image/webp', body: { async *[Symbol.asyncIterator]() { yield Buffer.from('IMG'); } } }; }, { thumbs: 3 });
  const all = await Promise.all(Array.from({ length: 24 }, async () => { const r = await t.go('/thumb'); r.res.resume(); return r.status; })); assert.ok(all.every((s) => s === 200), all.join()); t.end();
  let stuck = true, stopped = 0;
  const x = await files((id, what, signal) => (stuck ? new Promise((_, no) => signal.addEventListener('abort', () => { stopped++; no(new Error('stopped')); })) : pdf(1)()), { files: 2, answer: 200 });
  assert.deepEqual((await Promise.all([x.go(), x.go()])).map((r) => r.status), [502, 502]); assert.equal(stopped, 2, 'the request to Paperless is stopped too');
  stuck = false; assert.equal((await x.go()).status, 200); x.end();
});

test('papers: a file too large, or cut on the way, never looks complete', async () => {
  const x = await files(async () => ({ mime: 'application/pdf', body: { async *[Symbol.asyncIterator]() { for (let i = 0; i < 5; i++) { yield Buffer.alloc(1000); await wait(30); } } } }), { file: 3000 }), r = await x.go(); let ended = false;
  await new Promise((ok) => { r.res.on('end', () => { ended = true; }).on('error', () => {}).on('close', ok).resume(); }); assert.equal(ended, false); assert.match(x.errors[0], /larger/); x.end();
});

test('papers: a deadline only leads to a paper that opens here', async () => {
  const { policy } = loadConfig({ demo: true }), d = { title: 'Contrat', type: 'Contrat', deadline: '2026-12-31', tags: [] };
  const ev = await collectDeadlines({ policy, documents: { withDeadlines: async () => [{ ...d, id: 1, content: 'Contrat de location du garage' }, { ...d, id: 2, content: '.' }] } }, '2026-12-01', '2027-01-31');
  assert.deepEqual(ev.map((e) => [e.document_id, e.file]), [[1, true], [2, false]]);
});
