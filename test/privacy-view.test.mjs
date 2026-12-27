// « What the AI saw »: numbers that never say less than the log without telling it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Audit } from '../src/audit.mjs';
import { createHome, Devices, parseHome } from '../src/home.mjs';
import { Policy } from '../src/privacy.mjs';
import { whoSaw } from '../src/privacy-view.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hh-priv-')), file = path.join(dir, 'a.jsonl'), NOW = Date.now();
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
const put = (...l) => fs.writeFileSync(file, l.map((x) => (typeof x === 'string' ? x : JSON.stringify({ at: new Date(NOW - 3600e3).toISOString(), args: {}, shown: [], withheld: [], ...x }))).join('\n') + '\n');

test('privacy: the lookups of every AI are counted, those of the screen are not', () => {
  put({ tool: 'search_documents', client: 'ask:household', shown: [1, 2], withheld: [3, 4] }, { tool: 'read_document', client: 'household', shown: [2] }, { tool: 'read_document', shown: [4] }, { tool: 'triage', shown: [9] },
    { tool: 'upcoming_events', client: 'home:household', shown: ['3 events'] }, { tool: 'home_papers', client: 'home:household', shown: [50] }, { tool: 'home_deadlines', client: 'home:household', shown: [51] },
    { tool: 'search_documents', client: 'home:household', shown: [7] }); // written before the label « ask: »
  assert.deepEqual(whoSaw(file, NOW), { days: 7, times: 5, papers: 5, photos: 0, kept: 1, since: new Date(NOW - 3600e3).toISOString(), empty: undefined, doubt: undefined }, 'paper 4 was kept back, then shown: it was shown');
});

test('privacy: older than seven days is out, a broken line is told, no log is not « nothing »', () => {
  put({ tool: 'read_document', shown: [1], at: new Date(NOW - 8 * 864e5).toISOString() }, '{"at":', { tool: 'read_document', shown: [2] });
  const r = whoSaw(file, NOW);
  assert.deepEqual([r.times, r.papers, r.doubt], [1, 1, 1]);
  assert.equal(whoSaw(null, NOW), null);
  assert.equal(r.since, undefined, 'it goes back more than seven days');
  assert.equal(whoSaw(path.join(dir, 'none'), NOW).empty, true, 'no log yet is not « it looked at nothing »');
  put({ tool: 'home_papers', shown: [1] });
  assert.deepEqual([whoSaw(file, NOW).times, !!whoSaw(file, NOW).since, whoSaw(file, NOW).empty], [0, true, undefined]);
});

test('privacy: a log too long to be read whole says since when', () => {
  const l = JSON.stringify({ at: new Date(NOW - 3600e3).toISOString(), tool: 'read_document', shown: [1], args: { x: 'y'.repeat(900) } });
  fs.writeFileSync(file, `${l}\n`.repeat(5000));
  const r = whoSaw(file, NOW);
  assert.equal(r.since, new Date(NOW - 3600e3).toISOString());
  assert.ok(r.times > 3000 && r.times < 5000);
});

test('privacy: for the phones of the whole household only, and no title nor question in the answer', async () => {
  const state = path.join(dir, 'home'), devices = new Devices(state);
  put({ tool: 'search_documents', client: 'ask:household', args: { query: 'fiche de paie' }, shown: [1] });
  const home = createHome({ home: { ...parseHome({ enabled: true }), state_dir: state }, principals: [{ id: null, sources: {} }, { id: 'lea', sources: {} }], policy: new Policy({}), audit: new Audit(file, new Policy({})) });
  const ask = async (cookie) => {
    const out = {};
    await home({ method: 'GET', headers: { ...(cookie ? { cookie } : {}), host: 'x' } }, { writeHead: (c) => { out.code = c; }, end: (b) => { out.body = String(b); } }, new URL('http://x/home/privacy'));
    return out;
  };
  const phone = (member) => `__Secure-hearthold_home=${devices.exchange(devices.newCode(member), 'Android').cookie}`;
  const mine = await ask(phone(null));
  assert.equal(mine.code, 200);
  assert.doesNotMatch(mine.body, /paie/);
  assert.equal(JSON.parse(mine.body).devices.find((d) => d.me).name, 'Android');
  assert.equal((await ask(phone('lea'))).code, 403);
  assert.equal((await ask()).code, 401);
});

test('privacy: a tool nobody listed is counted, and so is what was written while the machine had lost the time', () => {
  put({ tool: 'check_subscriptions', client: 'household' }, { tool: 'a_new_tool', shown: [8] }, { tool: 'read_document', shown: [5], at: '1970-01-01T00:00:10.000Z' }, { tool: 'read_document', shown: [6], at: new Date(NOW + 9e9).toISOString() },
    { tool: 'search_photos', shown: ['a-b', 'c-d'] }, { tool: 'recap', shown: [70] }, { tool: 'home_push', shown: [71] });
  const r = whoSaw(file, NOW);
  assert.deepEqual([r.times, r.papers, r.photos, r.doubt], [5, 3, 2, 2]);
  assert.equal(r.since, new Date(NOW - 3600e3).toISOString(), 'a wrong date is not where the log begins');
});

test('privacy: a line that does not say which tool is told', () => {
  put({ tool: 'read_document', shown: [1] }, { shown: [2] }, { tool: 7, shown: [3] }, '[]', 'null');
  assert.deepEqual([whoSaw(file, NOW).papers, whoSaw(file, NOW).doubt], [1, 4]);
});

test('privacy: one line longer than what is read is « cannot be told », never « nothing »', () => {
  fs.writeFileSync(file, JSON.stringify({ at: new Date(NOW).toISOString(), tool: 'read_document', shown: [1], args: { x: 'y'.repeat(5 * 1024 * 1024) } }) + '\n');
  const r = whoSaw(file, NOW);
  assert.deepEqual([r.empty, r.doubt], [true, true]);
});
