// Leaving Google or Apple: the calendars and contacts of an official export (.zip, .ics, .vcf), added to Radicale.
// Only adds: an item already there is never written again, nothing is changed nor deleted, and nothing goes anywhere but to the box.
// The export is not trusted: nothing of it is written to a disk, its sizes are bounded and its names are only shown.
import crypto from 'node:crypto';
import { unescapeText, validZone, zonedToUtc } from './ical.mjs';
import { fold } from './ics.mjs';
import { clean, ImportError, LIMITS, openExport, runImport } from './importer.mjs';
import { tr } from './lang.mjs';
import { vtimezone } from './vtimezone.mjs';

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

function decode(buf) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return new TextDecoder('windows-1252').decode(buf); }
}

/** The components called `names`, their lines kept as they were written: [{ kind, lines: [{ raw, depth }] }], and how many were cut. */
function components(text, names) {
  const lines = [];
  for (const l of text.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/)) if (/^[ \t]/.test(l) && lines.length) lines.at(-1).push(l); else if (l) lines.push([l]);
  const found = [], head = [];
  let now = null, broken = 0;
  for (const folded of lines) {
    const m = /^(BEGIN|END):\s*([\w-]+)\s*$/i.exec(folded[0]), kind = m?.[2].toUpperCase(), begin = m && m[1].toUpperCase() === 'BEGIN';
    if (!now) {
      if (begin && names.includes(kind)) now = { kind, open: [kind], lines: [{ raw: folded, depth: 0 }] };
      else if (!m) head.push(folded);
      continue;
    }
    if (begin && kind === now.kind && now.open.length === 1 && !/^AGENT[;:]/i.test(now.lines.at(-1).raw[0])) { broken++; now = { kind, open: [kind], lines: [{ raw: folded, depth: 0 }] }; continue; } // the one before has no end
    now.lines.push({ raw: folded, depth: m ? 0 : now.open.length });
    if (begin) now.open.push(kind);
    else if (m) {
      if (now.open.at(-1) !== kind) { broken++; now = null; continue; }
      now.open.pop();
      if (!now.open.length) { found.push(now); now = null; }
    }
  }
  return { found, head, broken: broken + (now ? 1 : 0) };
}

const unfold = (raw) => raw[0] + raw.slice(1).map((l) => l.slice(1)).join('');
/** The first property of that name, of the component itself: { params, value }. */
function prop(lines, name) {
  const re = new RegExp(`^(?:[\\w-]+\\.)?${name}((?:;(?:"[^"]*"|[^":])*)?):(.*)$`, 'is');
  for (const l of lines) { const m = l.depth === 1 && re.exec(unfold(l.raw)); if (m) return { params: m[1], value: m[2].trim(), line: l }; }
  return null;
}
const text = (p) => (p ? clean(unescapeText(p.value)) : '');

/** Seen in real Google exports: a repetition that ends on a day while the event has an hour, which Radicale refuses. Same last day. */
function repair(lines) {
  const start = prop(lines, 'DTSTART'), rule = prop(lines, 'RRULE'), day = rule && /(^|;)UNTIL=(\d{4})(\d{2})(\d{2})(?=;|$)/i.exec(rule.value);
  if (!start || !day || !/^\d{8}T/.test(start.value)) return false;
  const zone = /;TZID="?([^":;]+)/i.exec(start.params)?.[1], end = [+day[2], +day[3], +day[4], 23, 59, 59];
  const until = /Z$/.test(start.value) ? `${day[2]}${day[3]}${day[4]}T235959Z` : zone && validZone(zone) ? new Date(zonedToUtc(...end, zone)).toISOString().replace(/[-:]|\.\d+/g, '') : `${day[2]}${day[3]}${day[4]}T235959`;
  rule.line.raw = fold(`RRULE:${rule.value.replace(/UNTIL=\d{8}(?=;|$)/i, `UNTIL=${until}`)}`).split('\r\n');
  return true;
}

/**
 * A repeated event at « 18:00 » without saying of which place: Radicale then cannot unfold the whole calendar any more. It gets the
 * time zone of the box, in all of its dates, its exceptions included. Whole days are left alone, and so is what is not surely right.
 */
function settle(parts, zone, zones) {
  const main = parts.find((c) => !prop(c.lines, 'RECURRENCE-ID')), start = main && prop(main.lines, 'DTSTART'), FLOATING = /^\d{8}T\d{6}$/;
  if (!zone || !start || !FLOATING.test(start.value) || /;TZID=/i.test(start.params) || !parts.some((c) => prop(c.lines, 'RRULE') || prop(c.lines, 'RDATE'))) return;
  if (!zones.has(zone)) { const z = vtimezone(zone, Math.max(1900, +start.value.slice(0, 4))); if (!z) return; zones.set(zone, { lines: z.map((raw) => ({ raw: [raw] })) }); }
  for (const c of parts) for (const l of c.lines) {
    if (l.depth !== 1) continue;
    const s = unfold(l.raw), m = /^((?:[\w-]+\.)?(?:DTSTART|DTEND|DUE|RECURRENCE-ID|EXDATE|RDATE)(?:;(?:"[^"]*"|[^":])*)?):(.*)$/is.exec(s), until = /^(?:[\w-]+\.)?(?:RRULE|EXRULE)[;:].*?UNTIL=(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)(?=;|\s*$)/is.exec(s);
    if (m && !/;TZID=/i.test(m[1]) && m[2].split(',').every((v) => FLOATING.test(v.trim().split('/')[0]))) l.raw = fold(`${m[1]};TZID=${zone}:${m[2]}`).split('\r\n');
    // The end of a repetition is written in UTC as soon as its start has a time zone.
    else if (until) l.raw = fold(s.replace(/UNTIL=\d{8}T\d{6}/i, `UNTIL=${new Date(zonedToUtc(...until.slice(1, 7).map(Number), zone)).toISOString().replace(/[-:]|\.\d+/g, '')}`)).split('\r\n');
  }
}

const write = (lines) => lines.flatMap((l) => l.raw).join('\r\n');

const SPAN = 1200, HEAVY = 20 << 20; // the days that readable() asks for, and what one event may weigh once unfolded over them
/**
 * An event « every second », found in an unwanted invitation for instance: Radicale unfolds every repetition in memory, for each
 * phone that asks, and the whole box goes down with it. Such an event is never sent to it.
 */
function tooOften(lines, size) {
  const from = /^(\d{4})(\d{2})(\d{2})/.exec(prop(lines, 'DTSTART')?.value), old = from ? Math.max(0, (Date.now() - Date.UTC(2000, from[2] - 1, from[3])) / 864e5 + (2000 - from[1]) * 365) : 0; // they are counted from the first one
  let times = 0;
  for (const l of lines) {
    const m = l.depth === 1 && /^(RRULE|EXRULE|RDATE)(?:;(?:"[^"]*"|[^":])*)?:(.*)$/is.exec(unfold(l.raw));
    if (!m) continue;
    if (m[1].toUpperCase() === 'RDATE') { times += m[2].split(',').length; continue; }
    const given = m[2].toUpperCase().split(';').filter((x) => x.trim()).map((x) => x.trim().split('=').map((y) => y.trim())), r = Object.fromEntries(given), n = (k) => r[k]?.split(',').length ?? 1, by = Object.keys(r).filter((k) => k.startsWith('BY'));
    if (!['HOURLY', 'DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].includes(r.FREQ) || (r.FREQ === 'HOURLY' && by.length)) return true; // some of these never fall on any date, and are looked for without end
    if (Object.keys(r).length !== given.length) return true; // said twice: which one Radicale keeps is not ours to guess
    if (r.INTERVAL !== undefined && !/^0*[1-9]\d{0,4}$/.test(r.INTERVAL)) return true; // « every 0 days »: Radicale takes it, then never stops counting
    const aDay = (r.FREQ === 'HOURLY' ? 24 : 1) * n('BYHOUR') * n('BYMINUTE') * n('BYSECOND');
    if (aDay > 24 || aDay * old > 200_000) return true;
    const days = { WEEKLY: 172 * n('BYDAY'), MONTHLY: 40 * n('BYMONTHDAY') * (r.BYDAY ? 5 * n('BYDAY') : 1), YEARLY: by.length ? SPAN : 4 }[r.FREQ] ?? SPAN;
    times += Math.min(Number(r.COUNT) || Infinity, Math.min(days, SPAN) * aDay);
  }
  return times * size > HEAVY;
}

/** One .ics: its calendar, and one object for each event or task, with its exceptions and its time zones. */
export function readCalendar(content, fallback, zone = null) {
  const { found, head, broken } = components(content, ['VEVENT', 'VTODO', 'VJOURNAL', 'VTIMEZONE', 'VFREEBUSY']), zones = new Map(), groups = new Map();
  let twice = 0, other = 0, often = 0;
  for (const c of found) {
    if (c.kind === 'VTIMEZONE') { const id = prop(c.lines, 'TZID')?.value; if (id && !zones.has(id)) zones.set(id, c); continue; }
    if (c.kind === 'VFREEBUSY') { other++; continue; }
    if (tooOften(c.lines, c.lines.reduce((n, l) => n + l.raw.reduce((k, x) => k + x.length, 0), 0))) { often++; continue; }
    repair(c.lines);
    let uid = prop(c.lines, 'UID')?.value;
    if (!uid) { // the same export always gives the same one
      uid = `${sha(write(c.lines.filter((l) => !/^(DTSTAMP|CREATED|LAST-MODIFIED)/i.test(l.raw[0]))))}@hearthold-import`;
      c.lines.splice(1, 0, { raw: fold(`UID:${uid}`).split('\r\n'), depth: 1 });
    }
    const key = `${c.kind}\n${uid}`, rid = prop(c.lines, 'RECURRENCE-ID')?.value ?? '', g = groups.get(key) || groups.set(key, { kind: c.kind, parts: new Map() }).get(key);
    if (g.parts.has(rid)) twice++; else g.parts.set(rid, c);
  }
  // Invited to one date only of a series: the export holds that date without the series, and Radicale then cannot read the calendar
  // any more. It becomes an event of its own.
  for (const [key, g] of [...groups]) {
    if (g.parts.has('')) continue;
    groups.delete(key);
    for (const [rid, c] of g.parts) {
      const uid = prop(c.lines, 'UID'), alone = `${uid.value}-${rid}`, date = prop(c.lines, 'RECURRENCE-ID').line;
      uid.line.raw = fold(`UID:${alone}`).split('\r\n');
      c.lines = c.lines.filter((l) => l !== date);
      groups.set(`${g.kind}\n${alone}`, { kind: g.kind, parts: new Map([['', c]]) });
    }
  }
  const items = [...groups].map(([key, g]) => {
    settle([...g.parts.values()], zone, zones);
    const parts = [...g.parts.values()], main = g.parts.get(''), body = parts.map((c) => write(c.lines)).join('\r\n');
    const used = new Set([...body.replace(/\r\n[ \t]/g, '').matchAll(/;TZID="?([^":;\r\n]+)/gi)].map((m) => m[1]));
    const needed = [...used].filter((z) => zones.has(z)).map((z) => write(zones.get(z).lines));
    return { href: `${sha(key).slice(0, 40)}.ics`, kind: g.kind, title: text(prop(main.lines, 'SUMMARY')), date: /^\d{8}/.exec((prop(main.lines, 'DTSTART') || prop(main.lines, 'DUE'))?.value)?.[0] ?? '',
      data: ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//hearthold//import//EN', ...needed, body, 'END:VCALENDAR', ''].join('\r\n') };
  });
  const name = prop(head.map((raw) => ({ raw, depth: 1 })), 'X-WR-CALNAME');
  return { name: (text(name) || clean(fallback) || 'Import').normalize('NFC'), items, broken, twice, other, often };
}

/** One .vcf. Contacts of Google have no identity of their own: it is made from what they hold, without what changes at each export. */
export function readContacts(content) {
  const { found, broken } = components(content, ['VCARD']);
  const items = found.map((c) => {
    let uid = prop(c.lines, 'UID')?.value;
    const photo = prop(c.lines, 'PHOTO'), add = (raw) => c.lines.splice(1 + (/^VERSION/i.test(c.lines[1]?.raw[0]) ? 1 : 0), 0, { raw, depth: 1 });
    if (!uid) { uid = `${sha(write(c.lines.filter((l) => !/^(?:[\w-]+\.)?(PHOTO|REV|PRODID)[;:]/i.test(l.raw[0]))))}@hearthold-import`; add(fold(`UID:${uid}`).split('\r\n')); }
    let title = text(prop(c.lines, 'FN'));
    if (!title) { // the format wants a name, and some contacts are only a number or an address
      title = ['ORG', 'EMAIL', 'TEL', 'N'].map((k) => text(prop(c.lines, k)).replace(/^[;\s]+|[;\s]+$/g, '')).find(Boolean) || '?';
      const empty = prop(c.lines, 'FN'), fn = fold(`FN:${title.replace(/([\\;,])/g, '\\$1')}`).split('\r\n');
      if (empty) empty.line.raw = fn; else add(fn);
    }
    if (!prop(c.lines, 'N')) add(['N:;;;;']);
    return { href: `${sha(uid).slice(0, 40)}.vcf`, kind: 'VCARD', title, date: '', link: /^https?:/i.test(photo?.value), data: write(c.lines) + '\r\n' };
  });
  return { items, broken };
}

/** What an export holds: { calendars: [{ name, items }], contacts, notes: [{ code, value }] }. Nothing left out is left unsaid. */
export function readExport(buf, name, limits = LIMITS, zone = null) {
  const { files, notes } = openExport(buf, name, ['.ics', '.vcf'], limits), calendars = new Map(), contacts = new Map(), n = { twice: 0, broken: 0, busy: 0, 'too-often': 0 };
  let count = 0, weight = 0;
  const keep = (map, items) => {
    for (const i of items) { const size = Buffer.byteLength(i.data); if (size > limits.item) n.broken++; else if (map.has(i.href)) n.twice++; else { map.set(i.href, i); count++; weight += size; } }
    if (weight > limits.total) throw new ImportError('content-too-large'); // each event carries its time zone: a huge one would be written as many times
    if (count > limits.items) throw new ImportError('too-many', limits.items);
  };
  for (const f of files) {
    const content = decode(f.data), what = /^\s*BEGIN:(VCALENDAR|VCARD)\s*$/im.exec(content.slice(0, 5000).replace(/^\uFEFF/, ''))?.[1].toUpperCase();
    if (what === 'VCALENDAR') {
      const c = readCalendar(content, f.name, zone);
      if (!calendars.has(c.name)) calendars.set(c.name, new Map());
      keep(calendars.get(c.name), c.items); n.broken += c.broken; n.twice += c.twice; n.busy += c.other; n['too-often'] += c.often;
    } else if (what === 'VCARD') { const c = readContacts(content); keep(contacts, c.items); n.broken += c.broken; }
    else notes.push({ code: content.trim() ? 'not-an-export' : 'empty-file', value: clean(f.name, 100) });
  }
  for (const code of ['damaged-file', 'not-an-export', 'empty-file']) { // an archive can hold thousands of them: a few by name, the others counted
    const l = notes.filter((x) => x.code === code), rest = l.slice(20);
    if (rest.length) { const out = new Set(rest); notes.splice(0, notes.length, ...notes.filter((x) => !out.has(x)), { code, value: `+ ${rest.length}` }); }
  }
  const all = { ...n, 'photo-links': [...contacts.values()].filter((i) => i.link).length };
  for (const [code, value] of Object.entries(all)) if (value) notes.push({ code, value });
  return { calendars: [...calendars].map(([title, m]) => ({ name: title, items: [...m.values()] })), contacts: [...contacts.values()], notes };
}

/** Where each part goes: places of their own, always the same for the same name, never a calendar made by the household. */
const places = (x) => [...x.calendars.map((c) => ({ path: `import-${sha(c.name).slice(0, 16)}`, name: c.name, kind: 'calendar', items: c.items })), { path: 'import-contacts', name: 'Contacts', kind: 'contacts', items: x.contacts }];

const xml = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
function radicale({ url, user, password, fetchImpl, added = () => {}, home = `${url.replace(/\/+$/, '')}/${encodeURIComponent(user)}/` }) {
  const headers = { Authorization: 'Basic ' + Buffer.from(`${user}:${password}`).toString('base64') };
  const ask = async (method, where, body = undefined, type = 'text/plain', more = {}) => {
    try { return await fetchImpl(home + where, { method, body, redirect: 'error', signal: AbortSignal.timeout(60000), headers: { ...headers, 'Content-Type': type, ...more } }); }
    catch { throw new Error(tr('Radicale does not answer. What arrived stays: the same command goes on from there')); }
  };
  return {
    /** What is there, by name, each with its version (it changes when somebody edits it); null: no such place yet. */
    async list(p) {
      const r = await ask('PROPFIND', `${p}/`, '<?xml version="1.0"?><D:propfind xmlns:D="DAV:"><D:prop><D:getetag/></D:prop></D:propfind>', 'application/xml', { Depth: '1' });
      if (r.status === 404) return null;
      if (r.status !== 207) throw new Error(tr('Radicale refused the household account (HTTP %s)', r.status));
      return new Map((await r.text()).split(/<(?:\w+:)?href>/).slice(1).map((x) => [x.slice(0, x.indexOf('<')).split('/').at(-1), /<(?:\w+:)?getetag>([^<]+)</.exec(x)?.[1].replaceAll('&quot;', '"') ?? null]).filter(([n]) => n));
    },
    async create({ path: p, name, kind, items }) {
      const kinds = [...new Set(['VEVENT', 'VTODO', ...items.map((i) => i.kind)])].map((k) => `<C:comp name="${k}"/>`).join('');
      const r = kind === 'contacts'
        ? await ask('MKCOL', `${p}/`, `<?xml version="1.0"?><D:mkcol xmlns:D="DAV:" xmlns:R="urn:ietf:params:xml:ns:carddav"><D:set><D:prop><D:resourcetype><D:collection/><R:addressbook/></D:resourcetype><D:displayname>${xml(name)}</D:displayname></D:prop></D:set></D:mkcol>`, 'application/xml')
        : await ask('MKCALENDAR', `${p}/`, `<?xml version="1.0"?><C:mkcalendar xmlns:D="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav"><D:set><D:prop><D:displayname>${xml(name)}</D:displayname><C:supported-calendar-component-set>${kinds}</C:supported-calendar-component-set></D:prop></D:set></C:mkcalendar>`, 'application/xml');
      if (r.status !== 201) throw new Error(tr('Radicale: could not create the calendar (HTTP %s)', r.status)); // this goes to the journal: no name
    },
    /** True: there now. Only creates: something of that name, changed on a phone since, is left as it is. */
    async add(p, i) {
      const r = await ask('PUT', `${p}/${i.href}`, i.data, i.kind === 'VCARD' ? 'text/vcard; charset=utf-8' : 'text/calendar; charset=utf-8', { 'If-None-Match': '*' });
      if (r.status === 401 || r.status === 403 || r.status >= 500) throw new Error(tr('Radicale refused to write (HTTP %s). What arrived stays', r.status));
      if (r.status === 201) added({ path: p, href: i.href, etag: r.headers?.get('etag') });
      return r.status === 201 ? 'added' : r.status === 412 || r.status === 409 ? 'there' : null;
    },
    /** Read as Hearthold and the phones do, repetitions unfolded: Radicale takes some events that then make the whole calendar unreadable. */
    async readable(p, item) {
      if (p === 'import-contacts') return true;
      const at = (days) => new Date(Date.now() + days * 864e5).toISOString().slice(0, 10).replaceAll('-', '') + 'T000000Z', span = `start="${at(-400)}" end="${at(800)}"`;
      const r = await ask('REPORT', `${p}/${item?.href ?? ''}`, `<?xml version="1.0"?><C:calendar-query xmlns:D="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav"><D:prop><C:calendar-data><C:expand ${span}/></C:calendar-data></D:prop><C:filter><C:comp-filter name="VCALENDAR"><C:comp-filter name="VEVENT"><C:time-range ${span}/></C:comp-filter></C:comp-filter></C:filter></C:calendar-query>`, 'application/xml', { Depth: '1' });
      await r.text();
      return r.status === 207;
    },
    /** Only for what this very command has just added. */
    async takeBack(p, i) {
      const r = await ask('DELETE', `${p}/${i.href}`);
      return r.status === 200 || r.status === 204;
    },
    /** Taken back later, when asked: only the very version that was added. Edited since on a phone, it stays. */
    async undo({ path: p, href, etag }) {
      const r = await ask('DELETE', `${p}/${href}`, undefined, 'text/plain', { 'If-Match': etag });
      if (![200, 204, 404, 409, 412].includes(r.status)) throw new Error(tr('Radicale refused to write (HTTP %s). What arrived stays', r.status));
      return r.status === 200 || r.status === 204;
    },
    async close(p) { await ask('DELETE', `${p}/`); },
  };
}

/** Takes back what one import added, `items`: [{ path, href, etag }]. { removed, kept }: kept, somebody edited them since. A calendar left empty goes too. */
export async function undoExport({ items, url, home, user, password, fetchImpl = fetch, progress = () => {} }) {
  const target = radicale({ url, home, user, password, fetchImpl }), out = { removed: 0, kept: 0 };
  let done = 0;
  for (const p of new Set(items.map((i) => i.path))) {
    if (!/^import-[a-z0-9]+$/.test(p)) continue; // never a calendar made by the household
    const there = await target.list(p), queue = items.filter((i) => i.path === p);
    await Promise.all(Array.from({ length: 4 }, async () => {
      for (let i; (i = queue.shift());) {
        if (there?.has(i.href)) { if (i.etag && there.get(i.href) === i.etag && (await target.undo(i))) out.removed++; else out.kept++; }
        progress({ done: ++done, of: items.length });
      }
    }));
    if (there && (await target.list(p))?.size === 0) await target.close(p);
  }
  return out;
}

/** `home`: the folder of the household, when `user` is not the one it is named after. `zone`: the time zone of the box. For a command or a screen: figures only, no words. Errors: ImportError (the file), or Error already in words (Radicale). */
export async function importExport({ buf, name, go, url, home, user, password, fetchImpl = fetch, limits, zone, progress, added }) {
  const x = readExport(buf, name, limits, zone && validZone(zone) ? zone : null), parts = places(x);
  if (!parts.some((p) => p.items.length)) return { total: 0, fresh: 0, missing: 0, parts: [], notes: x.notes };
  return { ...(await runImport({ parts, target: radicale({ url, home, user, password, fetchImpl, added }), go, progress })), notes: x.notes };
}

const NOTES = {
  'archive-too-large': (v) => tr('this file is too large (more than %s MB): ask for calendars and contacts only', v),
  tgz: () => tr('.tgz is not read: ask for the export again as .zip'),
  'archive-unreadable': (v) => tr('this archive cannot be read (%s)', v),
  'content-too-large': () => tr('the calendars and contacts of this archive are too large: nothing was read'),
  'too-many': (v) => tr('more than %s events and contacts: nothing was read', v),
  'damaged-file': (v) => tr('NOT READ, damaged: %s', v),
  'inner-archives': (v) => tr('%s archive(s) inside this one were not opened: extract them, then give them one by one', v),
  'left-aside': (v) => tr('Left aside, neither calendars nor contacts: %s', v),
  'not-an-export': (v) => tr('NOT READ, neither a calendar nor contacts: %s', v),
  'empty-file': (v) => tr('Empty: %s', v),
  twice: (v) => tr('Several times in the export, kept once: %s', v),
  broken: (v) => tr('NOT READ, damaged or too large: %s', v),
  'too-often': (v) => tr('NOT READ, repeated too often (every minute, for instance) or too large to be repeated: %s', v),
  busy: (v) => tr('Left aside, busy times without any event: %s', v),
  'photo-links': (v) => tr('%s contact(s) have their photo as a link to the former service: the link is kept, the photo may disappear with that account', v),
};
/** A note or an ImportError, in the language of the person. */
export const inWords = ({ code, value }) => NOTES[code](value);

const day = (d) => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;
/** The same figures, as lines for a terminal. */
export function reportLines(r, go) {
  const out = [];
  for (const p of r.parts) {
    const label = p.kind === 'contacts' ? tr('Contacts') : tr('Calendar « %s »', p.name);
    if (!go) { out.push(tr('%s: %s to add, %s already there', label, p.fresh, p.total - p.fresh) + (p.from ? ` (${day(p.from)} → ${day(p.to)})` : '')); continue; }
    out.push(tr('%s: %s of %s are on the box', label, p.arrived, p.total));
    for (const i of p.missing.slice(0, 20)) out.push('  ' + tr('NOT ARRIVED: %s', `${i.date ? day(i.date) + ' ' : ''}${i.title || '?'}`));
    if (p.missing.length > 20) out.push('  ' + tr('and %s more', p.missing.length - 20));
    if (p.unreadable) out.push('  ' + tr('WARNING: this calendar cannot be read, an event added earlier prevents it'));
  }
  if (!go) out.push(...r.notes.map(inWords));
  return out;
}

/** « box import »: says it on `log`, gives the figures. */
export async function importCommand({ log, go, ...o }) {
  let r;
  try { r = await importExport({ go, ...o }); } catch (e) { throw e instanceof ImportError ? new Error(inWords(e)) : e; }
  reportLines(r, go).forEach((l) => log(l));
  if (!r.total) throw new Error(tr('no event and no contact in this file'));
  return r;
}
