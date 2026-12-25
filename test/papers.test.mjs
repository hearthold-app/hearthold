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

const TYPES = ['Facture', 'Fiche de paie', 'Contrat'];
const DOCS = [
  { id: 1, title: 'Facture eau', document_type: 1, content: 'Eau', tags: [] }, { id: 2, title: 'Paie de mars', document_type: 2, content: 'x', tags: [] },
  { id: 3, title: 'Contrat bizarre', document_type: 3, content: 'Contrat', tags: [], mime: 'text/html' }, { id: 4, title: 'Sans type', document_type: null, content: 'Bulletin de paie. Net à payer 1 900 €', tags: [] },
];
async function make({ papers = true, scope = null } = {}) {
  const asked = [], dir = fs.mkdtempSync(path.join(os.tmpdir(), 'papers-')), policy = loadConfig({ demo: true }).policy, lines = [];
  const json = (x) => new Response(JSON.stringify(x), { headers: { 'Content-Type': 'application/json' } });
  const paperless = new Paperless({ url: 'http://paperless:8000', token: 't' }, policy, async (u) => {
    const { pathname: p, searchParams: q } = new URL(u); asked.push(p + (q.get('query') ? `?${q.get('query')}` : ''));
    if (p === '/api/document_types/') return json({ results: TYPES.map((name, i) => ({ id: i + 1, name })) });
    if (/correspondents|custom_fields|tags/.test(p)) return json({ results: [] });
    if (p === '/api/documents/') return json({ count: DOCS.length, results: DOCS.filter((d) => !q.get('query') || d.title.toLowerCase().includes(q.get('query'))) });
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
  const all = await (await get('papers')).json(); assert.deepEqual(all.papers.map((p) => p.id), [1, 3]); assert.equal(all.hidden, 2); assert.doesNotMatch(JSON.stringify(all), /Paie|Sans type|content/);
  assert.deepEqual((await (await get('papers?q=eau')).json()).papers.map((p) => p.title), ['Facture eau']);
  assert.equal((await (await get('paper?id=1')).json()).file, true);
  const f = await get('paper-file?id=1'); assert.equal(f.status, 200); assert.equal(f.headers.get('content-type'), 'application/pdf'); assert.equal(f.headers.get('cache-control'), 'no-store'); assert.match(f.headers.get('content-disposition'), /^inline; filename="papier-1.pdf"$/); assert.equal(f.headers.get('cross-origin-resource-policy'), 'same-origin');
  assert.equal((await get('paper-thumb?id=1')).headers.get('content-type'), 'image/webp');
  x.asked.length = 0;
  for (const p of ['paper', 'paper-thumb', 'paper-file']) for (const id of [2, 4]) { const r = await get(`${p}?id=${id}`); assert.equal(r.status, 404, `${p} ${id}`); assert.doesNotMatch(await r.text(), /Paie|IMG|PDF/); }
  assert.ok(!x.asked.some((p) => /thumb|download/.test(p)), 'the file of a confidential paper is not even fetched');
  assert.equal((await get('paper-file?id=3')).status, 404, 'a page of the web is never served from the address of the box');
  for (const id of ['', '0', '-1', '1/../2', 'x', '1e3', '99999999999']) assert.equal((await get(`paper-file?id=${encodeURIComponent(id)}`)).status, 400, id);
  assert.equal((await get('paper-file?id=77')).status, 404); assert.ok(x.lines.some((l) => l.tool === 'home_paper_file'), 'opening a file leaves a trace');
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
