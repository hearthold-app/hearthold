// Exports invented for these tests, shaped as Google and Apple describe theirs, against a pretended Radicale.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { importCommand, importExport, inWords, readCalendar, readContacts, readExport } from '../src/import.mjs';
import { vtimezone } from '../src/vtimezone.mjs';
import zlib from 'node:zlib';

/** An archive with compressed entries; `says`: the size it announces. */
function zipFile(files) {
  const local = [], central = []; let at = 0;
  for (const { name, data, says = data.length } of files) {
    const n = Buffer.from(name), z = zlib.deflateRawSync(data), h = Buffer.alloc(26);
    h.writeUInt16LE(20, 0); h.writeUInt16LE(8, 4); h.writeUInt32LE(z.length, 14); h.writeUInt32LE(says, 18); h.writeUInt16LE(n.length, 22);
    const c = Buffer.alloc(16); c.writeUInt32LE(at, 12);
    local.push(Buffer.from('PK\x03\x04'), h, n, z); central.push(Buffer.from('PK\x01\x02'), Buffer.from([20, 0]), h, c.subarray(2), n); at += 30 + n.length + z.length;
  }
  const c = Buffer.concat(central), end = Buffer.alloc(22);
  end.write('PK\x05\x06', 'latin1'); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(c.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...local, c, end]);
}

const cal = (name, ...events) => ['BEGIN:VCALENDAR', 'PRODID:-//Google Inc//Google Calendar 70.9054//EN', 'VERSION:2.0', 'METHOD:PUBLISH', `X-WR-CALNAME:${name}`,
  'BEGIN:VTIMEZONE', 'TZID:Europe/Paris', 'BEGIN:STANDARD', 'DTSTART:19701025T030000', 'TZOFFSETFROM:+0200', 'TZOFFSETTO:+0100', 'END:STANDARD', 'END:VTIMEZONE', ...events.flat(), 'END:VCALENDAR', ''].join('\r\n');
const event = (uid, title, ...more) => ['BEGIN:VEVENT', ...(uid ? [`UID:${uid}`] : []), 'DTSTART;TZID=Europe/Paris:20260105T180000', `SUMMARY:${title}`, ...more, 'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-PT30M', 'DESCRIPTION:not the title', 'END:VALARM', 'END:VEVENT'];
const card = (...l) => ['BEGIN:VCARD', 'VERSION:3.0', ...l, 'END:VCARD', ''].join('\r\n');

function radicale({ refuse = () => 0, poison = () => false } = {}) {
  const store = new Map(), calls = [];
  const fetchImpl = async (url, o) => {
    const [, user, place, item] = new URL(url).pathname.split('/'), id = `${user}/${place}`;
    calls.push(o.method);
    if (o.method === 'PROPFIND') return store.has(id) ? { status: 207, text: async () => [`/${id}/`, ...[...store.get(id).keys()].map((k) => `/${id}/${k}`)].map((h) => `<href>${h}</href>`).join('') } : { status: 404 };
    if (o.method.startsWith('MK')) { store.set(id, new Map()); return { status: 201 }; }
    if (o.method === 'REPORT') return { status: (item ? [store.get(id).get(item)] : [...store.get(id).values()]).some(poison) ? 400 : 207, text: async () => '' };
    if (o.method === 'DELETE') { store.get(id).delete(item); return { status: 200 }; }
    assert.equal(o.method, 'PUT'); assert.equal(o.headers['If-None-Match'], '*', 'never over what is there');
    if (refuse(o.body)) return { status: refuse(o.body) };
    if (store.get(id).has(item)) return { status: 412 };
    store.get(id).set(item, o.body); return { status: 201 };
  };
  return { store, calls, fetchImpl, run: async (buf, go, name = 'x.zip', limits) => { const said = []; const r = await importCommand({ buf: Buffer.from(buf), name, go, url: 'http://radicale:5232', user: 'famille', password: 'p', fetchImpl, log: (l) => said.push(l), limits }); return { ...r, said: said.join('\n') }; } };
}

const takeout = () => zipFile([
  { name: 'Takeout/Calendar/Famille.ics', data: Buffer.from(cal('Famille', event('a@google.com', 'Danse', 'RRULE:FREQ=WEEKLY;UNTIL=20260301'), event('a@google.com', 'Danse, décalée', 'RECURRENCE-ID;TZID=Europe/Paris:20260112T180000'), event('b@google.com', 'Dentiste'))) },
  { name: 'Takeout/Calendar/Birthdays.ics', data: Buffer.from(cal('Birthdays', event('c@google.com', 'Anniversaire de Sacha'))) },
  { name: 'Takeout/Contacts/All Contacts/All Contacts.vcf', data: Buffer.from(card('FN:Camille Exemple', 'N:Exemple;Camille;;;', 'TEL:+33 1 00 00 00 00', 'PHOTO:https://example.com/p') + card('FN:', 'ORG:Garage; du Pont', 'TEL:1')) },
  { name: 'Takeout/Contacts/Starred/Starred.vcf', data: Buffer.from(card('FN:Camille Exemple', 'N:Exemple;Camille;;;', 'TEL:+33 1 00 00 00 00', 'PHOTO:https://example.com/q')) },
  { name: 'Takeout/archive_browser.html', data: Buffer.from('<html>') }]);

test('import: shows without writing, adds, and adds nothing twice', async () => {
  const x = radicale(), buf = takeout();
  let r = await x.run(buf, false);
  assert.deepEqual([r.total, r.fresh], [5, 5]); assert.equal(x.store.size, 0); assert.deepEqual([...new Set(x.calls)], ['PROPFIND']);
  for (const s of [/« Famille »: 2 to add, 0 already there \(2026-01-05/, /« Birthdays »: 1 to add/, /Contacts: 2 to add/, /kept once: 1/, /neither calendars nor contacts: 1 .html/, /1 contact\(s\) have their photo as a link/]) assert.match(r.said, s);
  r = await x.run(buf, true);
  assert.deepEqual([r.missing, x.store.size], [0, 3]); assert.match(r.said, /« Famille »: 2 of 2 are on the box/);
  const before = JSON.stringify([...x.store].map(([k, v]) => [k, [...v]])); x.calls.length = 0;
  r = await x.run(buf, true);
  assert.equal(r.fresh, 0); assert.deepEqual([...new Set(x.calls)].sort(), ['PROPFIND', 'REPORT']); assert.equal(JSON.stringify([...x.store].map(([k, v]) => [k, [...v]])), before);
});

test('import: an event keeps its exceptions, its time zone and its alarm, and becomes acceptable', () => {
  const { items } = readCalendar(cal('F', event('a', 'Danse', 'RRULE:FREQ=WEEKLY;UNTIL=20260301;BYDAY=MO'), event('a', 'Décalée', 'RECURRENCE-ID:20260112T170000Z'), event('b', 'Une ligne\r\n  pliée')), 'x');
  assert.equal(items.length, 2); const [a, b] = items;
  assert.equal(a.data.match(/BEGIN:VEVENT/g).length, 2); assert.equal(a.data.match(/BEGIN:VTIMEZONE/g).length, 1); assert.equal(a.data.match(/BEGIN:VALARM/g).length, 2);
  assert.doesNotMatch(a.data, /METHOD/); assert.match(a.data, /UNTIL=20260301T225959Z;BYDAY=MO/); assert.equal(a.title, 'Danse');
  const alone = readCalendar(cal('F', event('s', 'Une date', 'RECURRENCE-ID:20260112T170000Z'), event('s', 'Une autre', 'RECURRENCE-ID:20260119T170000Z')), 'x').items;
  assert.equal(new Set(alone.map((i) => i.href)).size, 2); for (const i of alone) assert.doesNotMatch(i.data, /RECURRENCE-ID/); assert.match(alone[0].data, /UID:s-20260112T170000Z\r\n/);
  assert.equal(b.title, 'Une ligne pliée'); assert.match(b.data, /Une ligne\r\n {2}pliée/);
});

test('import: without an identity, the same one each time', () => {
  const read = (stamp) => readCalendar(cal('F', event(null, 'Sans identité', `DTSTAMP:${stamp}`)), 'x').items[0].href;
  assert.equal(read('20260101T000000Z'), read('20260202T000000Z'));
  const c = (rev, tel) => readContacts(card('FN:A', `REV:${rev}`, `TEL:${tel}`)).items[0];
  assert.equal(c(1, 1).href, c(2, 1).href); assert.notEqual(c(1, 1).href, c(1, 2).href); assert.match(c(1, 1).data, /\r\nN:;;;;\r\n/);
  const n = readContacts(card('FN:', 'ORG:Garage')).items[0]; assert.match(n.data, /\r\nFN:Garage\r\n/); assert.equal(n.data.match(/FN:/g).length, 1);
});

test('import: what is refused is named, and the rest arrives', async () => {
  const x = radicale({ refuse: (b) => (b.includes('Dentiste') ? 400 : 0) }), r = await x.run(takeout(), true);
  assert.equal(r.missing, 1); assert.match(r.said, /1 of 2/); assert.match(r.said, /NOT ARRIVED: 2026-01-05 Dentiste/);
  await assert.rejects(radicale({ refuse: () => 507 }).run(takeout(), true), /HTTP 507/);
});

test('import: an event that would make the whole calendar unreadable is taken back, and only that one', async () => {
  const x = radicale({ poison: (b) => b.includes('Dentiste') }), r = await x.run(takeout(), true);
  assert.equal(r.missing, 1); assert.match(r.said, /1 of 2/); assert.match(r.said, /NOT ARRIVED: 2026-01-05 Dentiste/); assert.equal(x.calls.filter((c) => c === 'DELETE').length, 1);
  const y = radicale(); await y.run(takeout(), true); const z = radicale({ poison: (b) => b.includes('Dentiste') }); for (const [k, v] of y.store) z.store.set(k, v);
  const again = await z.run(takeout(), true); assert.equal(again.missing, 1); assert.match(again.said, /cannot be read/); assert.ok(!z.calls.includes('DELETE'), 'never what was there before');
});

test('import: a hostile export', async () => {
  const x = radicale(), said = async (buf, name, limits) => (await x.run(buf, false, name, limits)).said, one = cal('F', event('a', 'A'));
  assert.match(await said(zipFile([{ name: '../../etc/cron.d/x.ics', data: Buffer.from(one) }])), /« F »: 1 to add/);
  assert.doesNotMatch(await said(cal('\u001b]0;evil\u0007\u202eF', event('a', 'A')), 'x.ics'), /[\u001b\u0007\u202e]/);
  const bomb = zipFile([{ name: 'b.ics', data: Buffer.alloc(3 << 20, 'a') }]);
  await assert.rejects(said(bomb, 'x.zip', { archive: 1e9, file: 1 << 20, total: 1e9, items: 9, item: 1e6 }), /too large: nothing was read/);
  const liar = zipFile([{ name: 'b.ics', data: Buffer.alloc(3 << 20, 'a'), says: 100 }]);
  await assert.rejects(said(liar), /no event and no contact/); assert.match(readExport(liar, 'x').notes.map(inWords).join(), /NOT READ, damaged: b.ics/);
  await assert.rejects(said(Buffer.alloc(2000), 'x.zip', { archive: 1000 }), /too large/);
  await assert.rejects(said(Buffer.from([0x1f, 0x8b, 8, 0]), 'x.tgz'), /\.tgz is not read/);
  await assert.rejects(said(Buffer.from('PK\x03\x04 and nothing else')), /cannot be read/);
  await assert.rejects(said('hello', 'x.ics'), /no event and no contact/);
  const cut = readExport(Buffer.from(one.slice(0, one.indexOf('END:VEVENT'))), 'x.ics'); assert.equal(cut.calendars[0].items.length, 0); assert.match(cut.notes.map(inWords).join(), /damaged or too large: 1/);
  assert.match(readExport(zipFile([{ name: 'iCloud Contacts.zip', data: Buffer.from('x') }]), 'x').notes.map(inWords).join(), /1 archive\(s\) inside/);
});

test('import: the figures a screen would show, and its progress', async () => {
  const x = radicale(), seen = [], r = await importExport({ buf: takeout(), name: 'x.zip', go: true, url: 'http://radicale:5232', user: 'famille', password: 'p', fetchImpl: x.fetchImpl, progress: (p) => seen.push(p) });
  assert.deepEqual(r.parts[0], { name: 'Famille', kind: 'calendar', total: 2, fresh: 2, from: '20260105', to: '20260105', unreadable: false, missing: [], arrived: 2 });
  assert.deepEqual(r.notes.map((n) => n.code), ['left-aside', 'twice', 'photo-links']); assert.deepEqual(seen.at(-1), { part: 'Contacts', done: 2, of: 2 });
});

test('box import: shows, asks, and says what did not arrive', { skip: process.platform !== 'linux' && 'needs Linux' }, () => {
  const T = fs.mkdtempSync(path.join(os.tmpdir(), 'hh-import-')), B = path.join(T, 'box'), bin = path.join(T, 'bin'), f = path.join(T, 'my export.ics'), env = { ...process.env, T, BOX_DIR: B, BOX_LOCK_HELD: '1', PATH: `${bin}:${process.env.PATH}` };
  for (const d of [bin, path.join(B, 'secrets')]) fs.mkdirSync(d, { recursive: true });
  fs.cpSync(path.join(import.meta.dirname, '../box/lib'), path.join(B, 'lib'), { recursive: true });
  const put = (p, s) => fs.writeFileSync(p, s, { mode: 0o755 }), calls = path.join(T, 'calls');
  const run = (...a) => { fs.rmSync(calls, { force: true }); const r = spawnSync('bash', [path.join(B, 'lib/import.sh'), ...a], { encoding: 'utf8', input: '', env }); return { code: r.status, said: r.stdout + r.stderr, calls: fs.existsSync(calls) ? fs.readFileSync(calls, 'utf8') : '' }; };
  put(path.join(bin, 'id'), '#!/bin/bash\necho 0\n'); put(path.join(bin, 'docker'), '#!/bin/bash\nprintf "%s\\n" "$*" >> "$T/calls"; cat >> "$T/calls"; cat "$T/answer"\n');
  put(path.join(B, 'state.env'), 'BOX_LANG=en\nAPPS="paperless radicale"\nCAL_USER=famille\n'); put(path.join(B, '.env'), ''); put(path.join(B, 'compose.yaml'), ''); put(f, 'HOLDS THE EVENTS');
  const answer = (s) => put(path.join(T, 'answer'), s + '\n');
  answer('3 0'); let r = run(f); assert.equal(r.code, 1); assert.match(r.said, /nothing was added: .*--yes/); assert.match(r.calls, /BOX_IMPORT=show .*BOX_IMPORT_NAME=my export.ics[^]*HOLDS THE EVENTS/); assert.doesNotMatch(r.calls, /BOX_IMPORT=go/);
  r = run('--yes', f); assert.equal(r.code, 0, r.said); assert.match(r.calls, /BOX_IMPORT=go/); assert.match(r.said, /before you delete anything/);
  answer('3 2'); r = run('--yes', f); assert.equal(r.code, 1); assert.match(r.said, /2 did not arrive/);
  answer('0 0'); r = run(f); assert.equal(r.code, 0); assert.match(r.said, /already on the box/); assert.doesNotMatch(r.calls, /BOX_IMPORT=go/);
  for (const [a, why] of [[[], /FILE…/], [['--no', f], /FILE…/], [[path.join(T, 'none.zip')], /cannot read/], [[T], /cannot read/]]) { r = run(...a); assert.notEqual(r.code, 0); assert.match(r.said, why); assert.equal(r.calls, ''); }
  fs.truncateSync(f, 201 * 1048576); r = run('--yes', f); assert.equal(r.code, 1); assert.match(r.said, /too large/); assert.equal(r.calls, '');
  put(path.join(B, 'state.env'), 'BOX_LANG=en\nAPPS=paperless\n'); fs.truncateSync(f, 5); assert.match(run(f).said, /not installed/);
  fs.rmSync(T, { recursive: true, force: true });
});

test('import: an event repeated without end never reaches Radicale, the ordinary ones do', async () => {
  const x = radicale(), rule = (uid, ...l) => event(uid, uid, ...l), big = `DESCRIPTION:${'x'.repeat(100_000)}`;
  const bad = [['RRULE:FREQ=SECONDLY'], ['rrule;x=y:freq=minutely;count=5'], ['RRULE:FREQ=DAI', ' LY;BYHOUR=1,2,3,4,5;BYMINUTE=1,2,3,4,5'], ['RRULE:FREQ=HOURLY;BYMONTH=2;BYMONTHDAY=30'], ['RRULE:FREQ=DAILY', 'EXRULE:FREQ=SECONDLY'], ['RRULE:FREQ=DAILY;INTERVAL=0'], ['RRULE:FREQ=DAILY;INTERVAL=0;INTERVAL=5'], ['RRULE:FREQ=SECONDLY;freq=DAILY'], ['RRULE:FREQ=YEARLY;interval=-1'], ['RRULE:FREQ=DAILY;INTERVAL=1.5'], ['RRULE:FREQ=DAILY;INTERVAL=0x10'], ['RRULE:FREQ=DAILY;INTERVAL='], ['RRULE:FREQ=DAILY', big], [`RDATE:${Array(5000).fill('20260105T180000').join(',')}`, big]];
  const ancient = ['BEGIN:VEVENT', 'UID:bad-old', 'DTSTART:00010101T100000Z', 'RRULE:FREQ=HOURLY', 'END:VEVENT'];
  const good = [['RRULE:FREQ=HOURLY'], ['RRULE:FREQ=DAILY;BYHOUR=8,12,20'], ['RRULE:FREQ=WEEKLY;INTERVAL=2'], ['RRULE:FREQ=WEEKLY;BYDAY=MO', big], ['RRULE:FREQ=YEARLY', big], ['RRULE:FREQ=DAILY;COUNT=5', big], ['RRULE:FREQ=MONTHLY;BYDAY=1MO'], [big]];
  const r = await x.run(cal('A', ancient, ...bad.map((l, i) => rule(`bad${i}`, ...l)), ...good.map((l, i) => rule(`good${i}`, ...l))), true, 'a.ics');
  assert.deepEqual([r.total, r.missing], [good.length, 0]); assert.deepEqual(r.notes, [{ code: 'too-often', value: bad.length + 1 }]);
  assert.ok([...[...x.store.values()][0].values()].every((d) => !/UID:bad/.test(d)));
});

test('import: a huge time zone is not written again with each event', () => {
  const limits = { archive: 1e6, file: 1e6, total: 1e6, items: 1000, item: 1e6 }, of = (n) => Buffer.from(['BEGIN:VCALENDAR', 'BEGIN:VTIMEZONE', 'TZID:Big', ...Array(100).fill(`X-A:${'a'.repeat(1000)}`), 'END:VTIMEZONE', ...Array.from({ length: n }, (_, i) => ['BEGIN:VEVENT', `UID:${i}`, 'DTSTART;TZID=Big:20260105T180000', 'END:VEVENT']).flat(), 'END:VCALENDAR', ''].join('\r\n'));
  assert.equal(readExport(of(5), 'a.ics', limits).calendars[0].items.length, 5);
  assert.throws(() => readExport(of(20), 'a.ics', limits), { code: 'content-too-large' });
});

test('import: a repeated event without a time zone gets the one of the box, in all its dates; the others are left as they are', () => {
  const ev = (uid, ...l) => ['BEGIN:VEVENT', `UID:${uid}`, ...l, 'END:VEVENT'], read = (zone, ...l) => readExport(Buffer.from(['BEGIN:VCALENDAR', ...l.flat(), 'END:VCALENDAR', ''].join('\r\n')), 'a.ics', undefined, zone).calendars[0].items;
  const weekly = [ev('w', 'DTSTART:20260302T180000', 'DTEND:20260302T190000', 'RRULE:FREQ=WEEKLY;UNTIL=20260420T180000', 'EXDATE:20260309T180000,20260406T180000'), ev('w', 'RECURRENCE-ID:20260413T180000', 'DTSTART:20260414T200000', 'DTEND:20260414T210000')];
  const [w] = read('Europe/Paris', ...weekly), t = w.data.replace(/\r\n /g, '');
  for (const s of ['DTSTART;TZID=Europe/Paris:20260302T180000', 'DTEND;TZID=Europe/Paris:20260302T190000', 'RRULE:FREQ=WEEKLY;UNTIL=20260420T160000Z', 'EXDATE;TZID=Europe/Paris:20260309T180000,20260406T180000', 'RECURRENCE-ID;TZID=Europe/Paris:20260413T180000', 'DTSTART;TZID=Europe/Paris:20260414T200000', 'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU', 'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU']) assert.ok(t.split('\r\n').includes(s), s);
  assert.equal(t.match(/BEGIN:VTIMEZONE/g).length, 1); assert.equal(w.href, read(null, ...weekly)[0].href, 'the same event, not a second one');
  assert.match(read('Europe/Paris', ev('d', 'DTSTART:20260323T180000', 'RRULE:FREQ=WEEKLY;UNTIL=20260406'))[0].data, /UNTIL=20260406T215959Z/, 'the last day whole, in summer');
  for (const l of [ev('day', 'DTSTART;VALUE=DATE:20260325', 'RRULE:FREQ=WEEKLY;COUNT=3', 'EXDATE;VALUE=DATE:20260401'), ev('utc', 'DTSTART:20260325T180000Z', 'RRULE:FREQ=WEEKLY'), ev('once', 'DTSTART:20260325T180000'), ev('ny', 'DTSTART;TZID=America/New_York:20260325T180000', 'RRULE:FREQ=WEEKLY')]) assert.equal(read('Europe/Paris', l)[0].data, read(null, l)[0].data);
  assert.equal(read('Africa/Casablanca', ...weekly)[0].data, read(null, ...weekly)[0].data, 'a zone without a yearly rule: nothing is guessed');
});

test('time zones: what is written says the same hour as Node, every year', () => {
  const at = (l, k) => l.join('\n').split(`BEGIN:${k}`).slice(1).map((x) => x.split('END:')[0]).map((x) => [/DTSTART:(\S+)/.exec(x)[1], /TZOFFSETTO:(\S+)/.exec(x)[1], /BYDAY=(\S+)/.exec(x)?.[1]]), now = new Date('2026-12-27');
  assert.deepEqual(at(vtimezone('Europe/Paris', 2024, now), 'DAYLIGHT'), [['20240331T020000', '+0200', '-1SU']]); assert.deepEqual(at(vtimezone('Europe/Paris', 2024, now), 'STANDARD'), [['20231029T030000', '+0100', undefined], ['20241027T030000', '+0100', '-1SU']]);
  assert.deepEqual(at(vtimezone('America/New_York', 2024, now), 'DAYLIGHT'), [['20240310T020000', '-0400', '2SU']]); assert.equal(at(vtimezone('Asia/Tokyo', 2024, now), 'DAYLIGHT').length, 0);
  assert.ok(at(vtimezone('Europe/Paris', 1990, now), 'STANDARD').some(([d]) => d === '19950924T030000'), 'the former rule, year by year'); assert.equal(vtimezone('Africa/Casablanca', 2024, now), null);
});

test('import: a contact cut half-way takes no other with it', () => {
  const cards = Array.from({ length: 50 }, (_, i) => card(`FN:P${i}`, `TEL:${i}`)); cards[10] = cards[10].replace('END:VCARD\r\n', '');
  const r = readContacts(cards.join(''));
  assert.deepEqual([r.items.length, r.broken], [49, 1]);
  assert.equal(readContacts(card('FN:Camille', 'AGENT:', 'BEGIN:VCARD', 'FN:Assistant', 'END:VCARD')).items.length, 1, 'a card inside another, as the former format allows');
});

test('import: thousands of files that are no export are counted, not listed one by one', () => {
  const x = readExport(zipFile(Array.from({ length: 3000 }, (_, i) => ({ name: `f${i}.ics`, data: Buffer.from('nothing') }))), 'x.zip');
  assert.deepEqual([x.notes.length, x.notes.at(-1)], [21, { code: 'not-an-export', value: '+ 2980' }]);
});
