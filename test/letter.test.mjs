import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createAssistant } from '../src/ask.mjs';
import { buildApp } from '../src/app.mjs';
import { loadConfig } from '../src/config.mjs';
import { createHome, Devices, parseHome } from '../src/home.mjs';
import { createHttpServer } from '../src/http.mjs';
import { checkLetter, dateWritten } from '../src/letter.mjs';

const cfg = loadConfig({ demo: true }), app = buildApp(cfg, { log: () => {} }), temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'letter-'));
const TEXT = 'Régie des eaux. Votre facture de 1 245,50 € est à régler avant le 5 janvier 2027. Sans réponse sous 30 jours, une pénalité de 45,00 € sera ajoutée. Contrat 778899.';
const model = (answer) => { const seen = []; return { seen, async chat(messages, tools) { seen.push({ messages, tools }); if (answer instanceof Error) throw answer; return { text: typeof answer === 'string' ? answer : JSON.stringify(answer), calls: [], usage: { input: 10, output: 5 } }; } }; };
const make = (llm, tokensPerDay = 100000) => { const a = createAssistant({ llm, policy: cfg.policy, stateDir: temp(), tokensPerDay }); return (doc, more = {}) => a.explain({ device: 'd', read: async () => ({ title: 'Facture', text: TEXT, ...doc }), lang: 'fr', ...more }); };

test('letter: a date counts only when it is written in the letter, year included', () => {
  for (const t of ['le 5 janvier 2027', 'LE 05/01/2027', '5.1.27', '5 - 01 - 2027', '2027-01-05', 'January 5th, 2027', '5 janv. 2027', '5\njanvier  2027']) assert.ok(dateWritten('2027-01-05', t), t);
  for (const t of ['le 15 janvier 2027', '5 janvier 2026', '5 janvier', 'sous 30 jours', '05/01/20271', '5 février 2027', '']) assert.ok(!dateWritten('2027-01-05', t), t);
  assert.ok(dateWritten('2027-08-01', 'avant le 1er août 2027')); assert.ok(dateWritten('2027-02-28', '28 FÉVRIER 2027'));
});

test('letter: an amount or a date the letter has not is never shown', () => {
  const r = checkLetter({ what: 'La Régie des eaux vous réclame 1245,50 €.', asks: [{ do: 'Payer 1 245,50 €', by: '2027-01-05' }, { do: 'Payer 45 € de pénalité sinon', by: '2027-02-04' }, { do: 'Virer 9 999 € aujourd’hui', by: null }, { do: 'Répondre sous 30 jours', by: 'bientôt' }] }, TEXT);
  assert.deepEqual(r, { what: 'La Régie des eaux vous réclame 1245,50 €.', asks: [{ do: 'Payer 1 245,50 €', by: '2027-01-05' }, { do: 'Payer 45 € de pénalité sinon', by: null }, { do: 'Répondre sous 30 jours', by: null }] });
  assert.equal(checkLetter({ what: 'Vous devez 3 000 €.', asks: [] }, TEXT), null);
});

test('letter: neither a link nor an address goes through, nor an answer of another shape', () => {
  const r = checkLetter({ what: 'Une facture d’eau.', asks: [{ do: 'Payer sur https://eau.example' }, { do: 'Écrire à aide@eau.example' }, { do: 'Voir www.eau.example' }, { do: 'Garder ce papier' }, { do: 'Une de trop' }] }, TEXT);
  assert.deepEqual(r.asks, [{ do: 'Garder ce papier', by: null }]);
  for (const bad of [null, {}, { what: 3 }, { what: '' }, { what: 'Allez sur http://x.example' }]) assert.equal(checkLetter(bad, TEXT), null);
  for (const asks of [undefined, 'x', [null, 3, {}]]) assert.deepEqual(checkLetter({ what: 'Une facture.', asks }, TEXT).asks, []);
});

test('letter: a confidential or unread paper never reaches the model', async () => {
  const m = model({ what: 'x' }), ask = make(m);
  assert.deepEqual(await ask({ refused: 'confidential', text: undefined }), { error: 'private' });
  assert.deepEqual(await ask({ text: ' 12 ' }), { error: 'empty' });
  assert.equal(m.seen.length, 0);
});

test('letter: explained with no tool, within the allowance, and not for a phone removed meanwhile', async () => {
  const m = model({ what: 'Une facture d’eau.', asks: [{ do: 'Payer', by: '2027-01-05' }] });
  assert.deepEqual(await make(m)({ truncated: true }), { what: 'Une facture d’eau.', asks: [{ do: 'Payer', by: '2027-01-05' }], partial: true });
  assert.deepEqual(m.seen[0].tools, []);
  assert.deepEqual(await make(m, 100)({}), { error: 'limit' }); assert.equal(m.seen.length, 1, 'nothing sent past the allowance');
  let left = 1; assert.deepEqual(await make(m)({}, { still: () => left-- > 0 }), { error: 'gone' });
  for (const bad of ['Je ne sais pas.', new Error('down')]) assert.deepEqual(await make(model(bad))({}), { error: 'model' });
});

test('letter: over HTTP, for a paired phone and from the page only, with the rules of the AI', async () => {
  const dir = temp(), devices = new Devices(dir), m = model({ what: 'Un papier.', asks: [] });
  const start = async (home) => { const s = createHttpServer({ server: app.server, token: 'x'.repeat(40), sources: app.sources, cfg: { http: {} }, home: createHome({ home: { ...parseHome(home), state_dir: dir }, principals: app.principals, policy: cfg.policy, audit: app.audit, llm: m, llmUrl: 'http://ia.example' }) }); await new Promise((r) => s.listen(0, '127.0.0.1', r)); return { s, base: `http://127.0.0.1:${s.address().port}` }; };
  const on = await start({ papers: true, assistant: true }), off = await start({ papers: true });
  const post = (base, body, headers = {}) => fetch(`${base}/home/explain`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base, ...headers }, body: JSON.stringify(body) });
  try {
    const Cookie = (await fetch(`${on.base}/home/pair`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: on.base }, body: JSON.stringify({ code: devices.newCode(null) }) })).headers.get('set-cookie').split(';')[0];
    const all = await app.sources.documents.recent(100), open = all.find((d) => cfg.policy.classify(d).show), secret = all.find((d) => !cfg.policy.classify(d).show);
    assert.ok(open && secret, 'the demonstration has both');
    assert.equal((await post(on.base, { id: open.id })).status, 401); assert.equal((await post(on.base, { id: open.id }, { Cookie, Origin: 'http://ailleurs.example' })).status, 403);
    assert.equal((await fetch(`${on.base}/home/explain`, { headers: { Cookie } })).status, 405);
    for (const id of [undefined, '1', 0, 1.5]) assert.equal((await post(on.base, { id }, { Cookie })).status, 400);
    assert.equal((await post(off.base, { id: open.id }, { Cookie })).status, 403, 'the assistant is off');
    const no = await post(on.base, { id: secret.id }, { Cookie }); assert.equal(no.status, 403); assert.deepEqual(await no.json(), { error: 'private' }); assert.equal(m.seen.length, 0, 'nothing reached the model');
    const yes = await post(on.base, { id: open.id }, { Cookie }); assert.equal(yes.status, 200); assert.deepEqual(await yes.json(), { what: 'Un papier.', asks: [] }); assert.equal(m.seen.length, 1);
  } finally { on.s.close(); off.s.close(); }
});
