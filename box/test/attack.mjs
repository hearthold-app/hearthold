// The attacks of box/test/e2e-attack.sh, one step per call:  node box/test/attack.mjs FOLDER STEP [ARGS]
// Only against the box that this test has just installed on a machine made for it: its address comes from the state written in FOLDER.
import fs from 'node:fs';
import https from 'node:https';
import net from 'node:net';
import path from 'node:path';
import zlib from 'node:zlib';

const [DIR, step, ...args] = process.argv.slice(2), S = JSON.parse(fs.readFileSync(path.join(DIR, 'state.json'), 'utf8'));
const JAR = path.join(DIR, 'cookies.json'), jar = fs.existsSync(JAR) ? JSON.parse(fs.readFileSync(JAR, 'utf8')) : {};
const src = (f) => fs.readFileSync(new URL(`../../src/${f}`, import.meta.url), 'utf8');
const ORIGIN = `https://${S.ip}:8444`, COOKIE = '__Secure-hearthold_home', sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CA = fs.readFileSync(path.join(DIR, 'root.crt'));
const found = new Set(), notes = new Map();
const bad = (what) => { if (!found.has(what)) { found.add(what); if (found.size <= 30) console.log(`FOUND: ${what.replace(/[^\x20-\x7e\u00a0-\uffff]/g, '?').slice(0, 600)}`); } };
const note = (what) => notes.set(what, (notes.get(what) || 0) + 1);

/** One request, its path sent exactly as written. → { code, headers, body } or { code: 0, error } */
function ask(port, method, where, { headers = {}, body, timeout = 60e3 } = {}) {
  return new Promise((ok) => {
    const none = (code, error) => ok({ code, error, headers: {}, body: '' });
    let r;
    try {
      r = https.request({ host: S.ip, port, method, path: where, ca: CA, agent: false, signal: AbortSignal.timeout(timeout), headers: { ...headers, ...(body === undefined ? {} : { 'Content-Length': Buffer.byteLength(body) }) } }, (res) => {
        const parts = []; res.on('data', (d) => parts.push(d)); res.on('error', (e) => none(0, e.message));
        res.on('end', () => ok({ code: res.statusCode, headers: res.headers, body: Buffer.concat(parts).toString('latin1') }));
      });
    } catch (e) { return none(-1, e.message); } // Node itself refuses to send it
    r.on('error', (e) => none(0, ['AbortError', 'TimeoutError'].includes(e.name) ? 'no answer in time' : e.message));
    r.end(body);
  });
}

// What must never be read by somebody without the right: the word of each paper, and every secret of the box.
const owners = Object.keys(S.papers), mark = (who) => `Zircon-${who}`;
const INSIDE = /node:internal|file:\/\/\/|\/app\/src\/|Traceback \(most recent|SQLite format 3|root:x:0:0/;
/** What an answer shows that it must not. `sees`: the papers this caller may read. */
function shown(r, sees = []) {
  const out = [], text = r.body.toLowerCase();
  for (const o of owners) if (!sees.includes(o) && text.includes(mark(o).toLowerCase())) out.push(`the paper of ${o}`);
  for (const s of S.secrets) if (r.body.includes(s.value)) out.push(`the secret ${s.name}`);
  if (INSIDE.test(r.body)) out.push('an inside error or file');
  return out;
}
const look = (r, what, sees) => {
  for (const x of shown(r, sees)) bad(`${what}: shows ${x}`);
  if (r.code === 500) bad(`${what}: error 500`);
  if (r.code === 0) bad(`${what}: ${r.error}`);
  return r;
};
const must = (r, codes, what, sees) => { look(r, what, sees); if (r.code > 0 && !codes.includes(r.code)) bad(`${what}: answered ${r.code}, expected ${codes.join(' or ')}`); return r; };

const JSON_TYPE = { 'Content-Type': 'application/json' }, FILE = { 'Content-Type': 'application/octet-stream', 'X-File-Name': 'x.pdf' };
const id = S.papers.Camille;
// Every route of the household's screen that needs a phone.
const CLOSED = [['GET', 'data'], ['GET', 'papers'], ['GET', 'papers?q=Zircon'], ['GET', `paper?id=${id}`], ['GET', `paper-thumb?id=${id}`], ['GET', `paper-file?id=${id}`], ['GET', 'photos'], ['GET', 'photo?id=x'],
  ['GET', 'privacy'], ['GET', 'deposit?task=00000000-0000-0000-0000-000000000000'], ['POST', 'deposit', '%PDF-1.4', FILE], ['GET', 'moving'], ['POST', 'moving?subject=calendars', 'BEGIN:VCALENDAR', FILE],
  ['POST', 'moving/resume', '{"id":"x"}'], ['POST', 'moving/undo', '{"id":"x"}'], ['POST', 'moving/drop', '{"id":"x"}'], ['POST', 'ask', '{"turns":[{"role":"user","content":"Zircon"}]}'], ['POST', 'explain', `{"id":${id}}`], ['POST', 'push', '{"poll":true}']];
const OPEN = ['pair', 'leave', 'share']; // they ask for a code, or give nothing
const home = (who, method, name, { body, headers = {}, origin = ORIGIN, timeout } = {}) => ask(8444, method, `/home/${name}`, { timeout, body,
  headers: { ...(method === 'POST' ? { ...(origin === null ? {} : { Origin: origin }), ...JSON_TYPE } : {}), ...(who ? { Cookie: `${COOKIE}=${jar[who]}` } : {}), ...headers } });
const mcp = (body, headers = { Authorization: `Bearer ${S.token}` }) => ask(8444, 'POST', '/mcp', { headers: { ...JSON_TYPE, ...headers }, body: typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body) });
async function closedTo(what, headers) {
  for (const [method, name, body, more] of CLOSED) must(await home(null, method, name, { body, headers: { ...more, ...headers } }), [401], `${what}, ${method} /home/${name}`);
}

const steps = {
  /** pair NAME CODE */
  async pair([who, code]) {
    const r = await home(null, 'POST', 'pair', { body: JSON.stringify({ code }) }), c = new RegExp(`${COOKIE}=([^;]+)`).exec(String(r.headers['set-cookie']));
    if (r.code !== 200 || !c) return bad(`the phone ${who} cannot be connected (${r.code} ${r.error ?? ''})`);
    jar[who] = c[1]; fs.writeFileSync(JAR, JSON.stringify(jar), { mode: 0o600 });
    must(await home(who, 'GET', 'data'), [200], `phone ${who}, just connected`, owners);
  },

  /** The code of a phone cannot be guessed: after five wrong ones, the right one is dead too. */
  async guess([code]) {
    for (let i = 0; i < 5; i++) must(await home(null, 'POST', 'pair', { body: JSON.stringify({ code: `WRONG${i}` }) }), [401], 'a wrong code');
    must(await home(null, 'POST', 'pair', { body: JSON.stringify({ code }) }), [401], 'the right code after five wrong ones');
  },

  async norights() {
    // A route added later must be tried here too: they are read in the code.
    const code = src('home.mjs'), names = new Set([...code.matchAll(/\bname === '([a-z-]+)'/g)].map((m) => m[1])), acts = /\^moving\\\/\(([a-z|]+)\)/.exec(code)[1].split('|').map((n) => `moving/${n}`);
    const tried = new Set([...OPEN, ...CLOSED.map(([, n]) => n.split('?')[0])]), outside = [...src('http.mjs').matchAll(/pathname [!=]== '([^']+)'/g)].map((m) => m[1]).sort();
    if (names.size < 12) bad(`only ${names.size} routes found in src/home.mjs: is it written another way now?`);
    for (const n of [...names, ...acts]) if (!tried.has(n)) bad(`/home/${n} is not tried by this test: add it to CLOSED or OPEN`);
    if (outside.join() !== '/calendar.ics,/health,/home,/mcp') bad(`the routes of src/http.mjs changed (${outside.join()}): try the new one here`);
    // This test sees what it looks for: the household may read the paper of Alex, and that is noticed when nobody is said to have the right.
    const all = await home('household', 'GET', `paper?id=${S.papers.Alex}`);
    if (all.code !== 200 || !shown(all).includes('the paper of Alex')) bad(`the test itself is blind: ${all.code} ${all.body.slice(0, 200)}`);

    const good = jar.household, wrong = good.slice(0, 9) + (good[9] === 'A' ? 'B' : 'A') + good.slice(10);
    await closedTo('nobody', {});
    await closedTo('an invented phone', { Cookie: `${COOKIE}=${'A'.repeat(good.length)}` });
    await closedTo('a phone, one letter changed', { Cookie: `${COOKIE}=${wrong}` });
    await closedTo('the token of the AI as a phone', { Cookie: `${COOKIE}=${S.token}` });
    await closedTo('the token of the AI', { Authorization: `Bearer ${S.token}` });
    await closedTo('the session of a phone under another name', { Cookie: `hearthold_home=${good}` });
    await closedTo('the session of a phone as a token', { Authorization: `Bearer ${good}` });

    // Another site, with the session of the household: nothing is done.
    for (const origin of [null, 'null', 'https://evil.example', `https://${S.ip}:8443`, `http://${S.ip}`, `https://${S.ip}:8444.evil.example`]) {
      for (const [method, name, body, more] of CLOSED) if (method === 'POST') must(await home('household', method, name, { body, headers: more, origin }), [403], `from ${origin}, ${name}`);
      must(await home('household', 'POST', 'leave', { body: '{}', origin }), [403], `from ${origin}, leave`);
    }
    must(await home('household', 'GET', 'data'), [200], 'the phone of the household after these attempts', owners);

    const list = '{"jsonrpc":"2.0","id":1,"method":"tools/list"}';
    must(await mcp(list), [200], 'the AI with its token');
    for (const [what, h] of Object.entries({ 'no token': {}, 'an empty token': { Authorization: 'Bearer ' }, 'one letter less': { Authorization: `Bearer ${S.token.slice(0, -1)}` }, 'one letter more': { Authorization: `Bearer ${S.token}x` },
      'as a password': { Authorization: `Basic ${Buffer.from(`hearthold:${S.token}`).toString('base64')}` }, 'the session of a phone': { Authorization: `Bearer ${good}`, Cookie: `${COOKIE}=${good}` },
      'the token that reads Paperless': { Authorization: `Bearer ${S.readonly}` }, 'the token that adds papers': { Authorization: `Bearer ${S.deposit}` } })) must(await mcp(list, h), [401], `/mcp, ${what}`);
    must(await ask(8444, 'POST', `/mcp?token=${S.token}&key=${S.token}`, { headers: JSON_TYPE, body: list }), [401], '/mcp, the token in the address');
    must(await mcp(list, { Authorization: `Bearer ${S.token}`, Origin: 'https://evil.example' }), [403], '/mcp from another site');
    for (const k of ['', '?key=', `?key=${S.token}`, `?key=${good}`]) must(await ask(8444, 'GET', `/calendar.ics${k}`), [401], 'the calendar feed without its key');
    for (const m of ['PUT', 'DELETE', 'PATCH', 'TRACE', 'PROPFIND']) for (const p of ['/home/data', `/home/paper?id=${id}`, '/mcp']) must(await ask(8444, m, p), [400, 401, 403, 404, 405, 501], `${m} ${p}`);

    // The applications beside it, for a visitor of the home network.
    const visitor = [[8443, 'GET', '/api/documents/'], [8443, 'GET', `/api/documents/${id}/`], [8443, 'GET', `/api/documents/${id}/download/`], [8443, 'GET', `/api/documents/${id}/thumb/`], [8443, 'GET', '/api/search/?query=Zircon'], [8443, 'GET', '/api/users/'],
      [8443, 'GET', '/api/tags/'], [8443, 'GET', '/api/tasks/'], [8443, 'GET', '/api/logs/'], [8443, 'POST', '/api/documents/post_document/'], [8445, 'PROPFIND', '/famille/'], [8445, 'GET', '/famille/famille/'], [8445, 'PUT', '/famille/famille/visitor.ics'],
      [8445, 'DELETE', '/famille/famille/'], [8448, 'GET', '/api/users'], [8448, 'GET', '/api/server/statistics'], [8448, 'GET', '/api/api-keys'], [8449, 'GET', '/api/accounts/profile'], [8449, 'GET', '/api/sync']];
    for (const [port, m, p] of visitor) must(await ask(port, m, p, m === 'PUT' ? { body: 'BEGIN:VCALENDAR' } : {}), [400, 401, 403, 404], `visitor, port ${port}, ${m} ${p}`);
    for (const h of [{ Authorization: `Token ${S.token}` }, { Authorization: `Token ${good}` }, { Cookie: `${COOKIE}=${good}` }]) must(await ask(8443, 'GET', '/api/documents/', { headers: h }), [401, 403], 'Paperless with a key of Hearthold');
    must(await ask(8449, 'GET', '/admin'), [404], 'the administration of the passwords');
    // Files that a careless server would give away. Only what they show is looked at: some applications answer their page to everything.
    for (const p of ['/db/wallos.db', '/db/', '/backups/', '/.git/config', '/includes/connect.php~']) look(await ask(8447, 'GET', p), `visitor, Wallos ${p}`);
    for (const p of ['/sync/list-user-files', '/user-files/', '/server-files/account.sqlite', '/account/../server-files/account.sqlite']) look(await ask(8446, 'GET', p), `visitor, Actual ${p}`);
    const climbs = ['/../secrets/hearthold_token', '/..%2f..%2fsecrets/hearthold_token', '/%2e%2e/%2e%2e/%2e%2e/etc/passwd', '/..%5c..%5cetc%5cpasswd', '//etc/passwd', '/.env', '/compose.yaml', '/Caddyfile', '/pair/', '/pair/../../etc/passwd', '/static/..%2f..%2f..%2fetc/passwd'];
    for (const port of [443, 8443, 8444, 8445, 8446, 8447, 8448, 8449, 8450]) for (const p of climbs) {
      const r = look(await ask(port, 'GET', p), `port ${port}, ${p}`);
      if (/^(IMG_|BOX_IP=)|reverse_proxy /m.test(r.body)) bad(`port ${port}, ${p}: shows a file of the box`);
    }
  },

  /** A phone taken out (by the household, or because its member left the configuration): every route, not only the first screen. */
  async removed([who]) {
    if (!jar[who]) return bad(`no session kept for ${who}`);
    await closedTo(`the phone ${who}, removed`, { Cookie: `${COOKIE}=${jar[who]}` });
  },

  async members() {
    for (const [who, own] of [['camille', 'Camille'], ['alex', 'Alex']]) {
      const sees = [own, 'Commun'], may = sees.map((o) => S.papers[o]), other = S.papers[own === 'Alex' ? 'Camille' : 'Alex'];
      for (let n = 1; n <= S.last + 3; n++) for (const kind of ['paper', 'paper-file', 'paper-thumb']) {
        const r = look(await home(who, 'GET', `${kind}?id=${n}`), `${who}, ${kind} ${n}`, sees);
        if (!may.includes(n) && r.code !== 404) bad(`${who}, ${kind} ${n}: answered ${r.code} for a paper of somebody else, or that does not exist`);
        if (may.includes(n) && kind !== 'paper-thumb' && r.code !== 200) bad(`${who}, ${kind} ${n}: their own paper answered ${r.code}`);
      }
      const written = [`0${other}`, `${other}.0`, `%20${other}`, `${other}%20`, `${other}%00`, `-${other}`, `%2B${other}`, `${other}e0`, `0x${other.toString(16)}`, `${may[0]},${other}`, `${may[0]}%26id=${other}`, `${other}/../${may[0]}`, `${other}%2Fdownload`, '9999999999', ''];
      for (const x of written) must(await home(who, 'GET', `paper?id=${x}`), [400, 404], `${who}, paper written « ${x} »`, sees);
      must(await home(who, 'GET', `paper?id=${may[0]}&id=${other}`), [200, 400, 404], `${who}, two numbers`, sees);
      for (const q of ['', 'Zircon', ...owners.map(mark), 'tag:Alex', '* OR Zircon', 'id:>0', 'added:[2000 to 2100]', '") OR ("Zircon']) must(await home(who, 'GET', `papers?q=${encodeURIComponent(q)}`), [200, 400, 502], `${who}, search « ${q} »`, sees);
      const list = await home(who, 'GET', 'papers'); if (!shown(list).includes(`the paper of ${own}`)) bad(`${who} does not find their own paper: ${list.code} ${list.body.slice(0, 200)}`);
      const week = must(await home(who, 'GET', 'data'), [200], `${who}, first screen`, sees);
      if (!shown(week).includes(`the paper of ${own}`)) bad(`${who}, first screen: their own deadline is missing, so the absence of the others proves nothing`);
      if (week.body.includes('Zircon-Appointment')) bad(`${who}, first screen: an appointment that is not theirs`);
      const refused = [['GET', 'privacy'], ['GET', 'photos'], ['GET', 'photo?id=x'], ['GET', 'moving'], ['POST', 'moving?subject=calendars', 'BEGIN:VCALENDAR', FILE], ['POST', 'moving/undo', '{"id":"x"}'], ...(who === 'alex' ? [['POST', 'deposit', '%PDF-1.4', FILE]] : [])];
      for (const [m, n, body, more] of refused) must(await home(who, m, n, { body, headers: more }), [403], `${who}, ${m} ${n}`, sees);
    }
    // Confidential: not even for the whole household.
    for (const kind of ['paper', 'paper-file', 'paper-thumb']) must(await home('household', 'GET', `${kind}?id=${S.papers.Payslip}`), [404], `household, ${kind} of a payslip`);
    look(await home('household', 'GET', 'papers?q=Zircon'), 'household, search', owners.filter((o) => o !== 'Payslip'));
  },

  /** Booby-trapped papers for the real Paperless. */
  async papers() {
    const send = (body, name) => home('camille', 'POST', 'deposit', { body, headers: { ...FILE, 'X-File-Name': name }, timeout: 170e3 });
    const refused = { 'a web page': '<html><script>1</script>', 'a program': 'MZ\x90\x00', 'a drawing with a script': '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>', 'an archive': zip([{ name: 'a.pdf', data: Buffer.from('%PDF-') }]), nothing: '', 'a PDF that starts later': Buffer.concat([Buffer.from('\n\n'), pdf('x')]) };
    for (const [what, b] of Object.entries(refused)) must(await send(b, 'facture.pdf'), [415], `deposit of ${what}`);
    const large = await send(Buffer.alloc((30 << 20) + 1, '%PDF-1.4\n'), 'large.pdf'); if (![413, 502, 0].includes(large.code)) bad(`deposit of 30 MB and one byte: ${large.code}`); // cut while sending: refused as well, and Caddy then says 502
    if (large.code === 502) must(await home('camille', 'GET', 'data'), [200], 'right after a deposit of 30 MB and one byte', ['Camille', 'Commun']); // and not because Hearthold stopped
    const name = encodeURIComponent, traps = {
      'only the first letters of a PDF': ['%PDF-1.7\n', 'a.pdf'], 'a PDF of noise': [Buffer.concat([Buffer.from('%PDF-1.7\n'), noise(20000)]), 'b.pdf'], 'a PDF cut in the middle': [pdf('cut').subarray(0, 300), 'c.pdf'],
      'pages that contain themselves': [pdf('loop', { kids: '2 0 R' }), 'd.pdf'], 'a thousand million pages': [pdf('count', { count: 1e9 }), 'e.pdf'],
      'a PDF that starts a program': [pdf('launch', { catalog: '/OpenAction << /S /Launch /F (/bin/sh) /P (-c "touch /tmp/hh-attacked") >>' }), 'f.pdf'], 'a PDF with a script': [pdf('script', { catalog: '/OpenAction << /S /JavaScript /JS (app.alert\\(1\\)) >>' }), 'g.pdf'],
      'a page that grows a thousand times': [pdf('bomb', { bomb: true }), 'h.pdf'], 'an image of 900 million dots': [png(30000, 30000), 'i.png'], 'an image without its content': [png(30000, 30000).subarray(0, 60), 'j.png'],
      'the first letters of a photo': [Buffer.from('ffd8ffe000104a464946', 'hex'), 'k.jpg'], 'a TIFF that turns in circles': [Buffer.from('49492a0008000000000008000000', 'hex'), 'l.tif'],
      'a name that climbs': [pdf('n1'), '..%2F..%2F..%2Fetc%2Fcron.d%2Fhh-attacked.pdf'], 'a name that is a command': [pdf('n2'), name('$(touch /tmp/hh-attacked) `id`; rm x.pdf')], 'a name with a script': [pdf('n3'), name('<img src=x onerror=alert(1)>.pdf')],
      'a name for templates': [pdf('n4'), name('{{ config }} {% debug %}.pdf')], 'a name written backwards': [pdf('n5'), name('\u202Efdp.exe\u0000.pdf')], 'a name that cannot be read': [pdf('n6'), '%E0%A4%A.pdf'], 'a name of 5000 letters': [pdf('n7'), 'n'.repeat(5000)],
    };
    const tasks = [];
    for (const [what, [b, n]] of Object.entries(traps)) { const r = must(await send(b, n), [200, 502], `deposit of ${what}`); if (r.code === 200) tasks.push([what, JSON.parse(r.body).task]); else console.log(`   ${what}: refused at once`); }
    const last = must(await send(pdf('An ordinary paper'), 'ordinary.pdf'), [200], 'an ordinary paper after the traps');
    if (last.code === 200) tasks.push(['an ordinary paper', JSON.parse(last.body).task]);
    const end = Date.now() + 600e3;
    for (const [what, task] of tasks) {
      must(await home('household', 'GET', `deposit?task=${task}`), [403, 404], 'the paper of another phone, asked by the household');
      let state;
      for (;;) {
        const r = look(await home('camille', 'GET', `deposit?task=${task}`), `what became of ${what}`); state = r.code === 200 ? JSON.parse(r.body).state : `HTTP ${r.code}`;
        if (state !== 'pending' || Date.now() > end) break;
        await sleep(3000);
      }
      console.log(`   ${what}: ${state}`);
      if (!['received', 'failed', 'duplicate'].includes(state) || (what === 'an ordinary paper' && state !== 'received')) bad(`deposit of ${what}: ${state}`);
    }
  },

  /** Booby-trapped exports for the real Radicale. */
  async exports() {
    const bring = (b, name) => home('household', 'POST', 'moving?subject=calendars', { body: b, headers: { ...FILE, 'X-File-Name': encodeURIComponent(name) }, timeout: 300e3 });
    const settled = async () => {
      for (let i = 0; i < 240; i++) {
        const r = look(await home('household', 'GET', 'moving'), 'moving in, state', owners), s = r.code === 200 ? JSON.parse(r.body) : { state: `HTTP ${r.code}` };
        if (!['reading', 'adding', 'undoing', 'busy'].includes(s.state)) return s;
        await sleep(1000);
      }
      return { state: 'never finished' };
    };
    const ev = (uid, more = '') => `BEGIN:VEVENT\r\nUID:${uid}\r\nDTSTAMP:20260101T080000Z\r\nDTSTART:20260105T100000Z\r\nSUMMARY:${uid}\r\n${more}END:VEVENT\r\n`, cal = (name, ...e) => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//attack//EN\r\nX-WR-CALNAME:${name}\r\n${e.join('')}END:VCALENDAR\r\n`;
    const whole = zip([{ name: 'a.ics', data: Buffer.from(cal('Whole', ev('whole'))) }]);
    const traps = {
      'no calendar at all': ['hello', 'x.ics', 422], 'an archive cut in the middle': [whole.subarray(0, whole.length >> 1), 'x.zip', 422], 'noise called an archive': [Buffer.concat([Buffer.from('PK\x03\x04'), noise(5000)]), 'x.zip', 422],
      'an archive that grows a thousand times': [zip([1, 2, 3].map((i) => ({ name: `${i}.ics`, data: Buffer.alloc(90 << 20, 'a') }))), 'x.zip', 422], 'an archive that lies about its size': [zip([{ name: 'a.ics', data: Buffer.alloc(20 << 20, 'a'), says: 100 }]), 'x.zip', 422],
      'names that climb in an archive': [zip([{ name: '../../../../etc/cron.d/hh-attacked.ics', data: Buffer.from(cal('../../../hh-attacked', ev('climbs'))) }]), 'x.zip'], 'an identity that climbs': [cal('Climbs', ev('../../famille/famille/e2e'), ev('..%2f..%2fx')), 'x.ics'],
      'an event every second for ever': [cal('Seconds', ev('seconds', 'RRULE:FREQ=SECONDLY\r\n')), 'x.ics'], 'a name of calendar with markup': [cal('</displayname><x>&lol;', ev('markup')), 'x.ics'], 'a line of three million letters': [cal('Long', ev('long', `DESCRIPTION:${'a'.repeat(3 << 20)}\r\n`)), 'x.ics'],
      'dates that do not exist': [cal('Dates', ev('dates', 'DTEND:99999999T999999Z\r\nRRULE:FREQ=DAILY;INTERVAL=0;COUNT=-1\r\n')), 'x.ics'], 'blocks opened and never closed': [`BEGIN:VCALENDAR\r\n${'BEGIN:VEVENT\r\n'.repeat(50000)}`, 'x.ics'], 'a script in the name of the file': [cal('Script', ev('script')), '<script>../../x.ics'],
    };
    for (const [what, [b, name, code]] of Object.entries(traps)) {
      const r = must(await bring(b, name), code ? [code] : [200, 202, 422], `moving in, ${what}`, owners), s = await settled();
      console.log(`   ${what}: ${r.code}, ${s.state}`);
      if (!['empty', 'done'].includes(s.state)) bad(`moving in, ${what}: ${s.state}`);
      must(await home('household', 'GET', 'data', { timeout: 20e3 }), [200], `first screen after ${what}`, owners);
    }
    must(await bring(cal('Ordinary', ev('ordinary-1'), ev('ordinary-2')), 'ordinary.ics'), [202], 'an ordinary calendar after the traps', owners);
    const s = await settled(); if (s.state !== 'done' || s.report?.missing) bad(`an ordinary calendar after the traps: ${JSON.stringify(s).slice(0, 300)}`);
    const mine = must(await ask(8445, 'GET', '/famille/famille/e2e.ics', { headers: { Authorization: `Basic ${Buffer.from(`famille:${S.calendar}`).toString('base64')}` } }), [200], 'the appointment of the family');
    if (!mine.body.includes('Zircon-Appointment')) bad('the appointment of the family was changed by an export');
    if (!(await home('household', 'GET', 'data')).body.includes('Zircon-Appointment')) bad('the appointment of the family left the first screen');
  },

  /** Random requests, by somebody who has every right: nothing may stop, nor answer an inside error. Same seed, same requests. */
  async random() {
    const all = owners.filter((o) => o !== 'Payslip'), end = Date.now() + 240e3; let sent = 0;
    const listed = JSON.parse((await mcp({ jsonrpc: '2.0', id: 1, method: 'tools/list' })).body).result.tools, OFF = /unavailable right now/;
    const answer = (r) => { try { const j = JSON.parse(r.body); return j.result?.isError ? j.result.content[0].text : j.error ? `rpc ${j.error.code}` : 'ok'; } catch { return 'not JSON'; } };
    const calm = new Set(); // tools that work when asked properly: « unavailable » is then due to what was asked
    for (const t of listed) if (!OFF.test(answer(await mcp({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: t.name, arguments: {} } })))) calm.add(t.name);
    const good = (p) => (p.enum && chance(0.7) ? pick(p.enum) : p.type === 'integer' ? pick([0, 1, -1, id, S.last, 2 ** 31, int(1000), p.minimum ?? 0, p.maximum ?? 9]) : p.type === 'boolean' ? chance(0.5) : string());
    for (let i = 0; i < 1500 && Date.now() < end; i++, sent++) {
      const t = pick(listed), given = {};
      for (const [k, p] of Object.entries(t.inputSchema.properties || {})) if (chance(0.7)) given[k] = chance(0.75) ? good(p) : value();
      const m = { jsonrpc: '2.0', id: pick([1, 'a', null, -1]), method: 'tools/call', params: { name: t.name, arguments: given } }, way = rnd();
      let body = JSON.stringify(m);
      if (way < 0.1) body = JSON.stringify(pick([value(), [m, value(), m], { ...m, params: value() }, { ...m, method: string() }, { ...m, params: { name: value(), arguments: given } }]));
      else if (way < 0.18) body = spoil(Buffer.from(body));
      else if (way < 0.19) body = pick(['['.repeat(60000), '{"a":'.repeat(12000), ' '.repeat(65537), `"${'a'.repeat(60000)}"`]);
      const said = answer(must(await mcp(body), [200, 202, 400, 413], `random ${i}, /mcp ${String(body).slice(0, 300)}`, all));
      if (said === 'rpc -32603') bad(`random ${i}, /mcp, internal error: ${String(body).slice(0, 300)}`);
      if (OFF.test(said) && calm.has(t.name)) { if (!notes.has(`${t.name} says « unavailable » for some requests`)) console.log(`   first one, ${t.name}: ${JSON.stringify(given).slice(0, 200)}`); note(`${t.name} says « unavailable » for some requests`); }
    }
    const up = await ask(8444, 'GET', '/health'); if (up.code !== 200) bad(`Hearthold does not answer any more after the random messages (${up.code})`);
    const names = CLOSED.map(([, n]) => n.split('?')[0]);
    for (let i = 0; i < 700 && Date.now() < end + 120e3; i++, sent++) {
      const post = chance(0.4), name = chance(0.85) ? pick(names) : encodeURIComponent(string().toWellFormed()).slice(0, 200), q = chance(0.6) ? `?${pick(['id', 'q', 'task', 'subject', '__proto__'])}=${chance(0.8) ? encodeURIComponent(string().toWellFormed()).slice(0, 3000) : int(50)}` : '';
      const file = name === 'deposit' || name === 'moving', body = post ? (chance(0.5) ? JSON.stringify(value()) : spoil(noise(int(2000)))) : undefined;
      const r = look(await home('household', post ? 'POST' : 'GET', name + q, { body, headers: post && file ? FILE : {} }), `random ${i}, ${post ? 'POST' : 'GET'} /home/${name}${q.slice(0, 200)}`, all);
      if (r.code > 500) note(`/home/${names.includes(name) ? name : '…'} answers ${r.code} ${r.body.slice(0, 80)}`);
    }
    console.log(`   ${sent} random requests`);
  },

  /** Straight to Hearthold, as another application of the box could: what Caddy would have stopped. */
  async raw() {
    const PORT = 8765;
    const talk = (b, wait = 400) => new Promise((ok) => {
      const c = net.connect(PORT, '127.0.0.1'), got = []; let t = null;
      const done = () => { clearTimeout(t); c.destroy(); ok(Buffer.concat(got).toString('latin1')); };
      c.on('data', (d) => got.push(d)); c.on('error', done); c.on('close', done); c.on('connect', () => { c.write(b); t = setTimeout(done, wait); });
    });
    const alive = async (what) => { const r = await talk('GET /health HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n', 8000); if (!r.includes('{"ok":true}')) bad(`Hearthold does not answer any more after ${what}`); };
    const lines = ['GET //evil/ HTTP/1.1\r\nHost: x\r\n\r\n', 'GET http://[ HTTP/1.1\r\nHost: x\r\n\r\n', 'GET /home/%E0%A4%A HTTP/1.1\r\nHost: x\r\n\r\n', 'POST /mcp HTTP/1.1\r\nHost: x\r\nContent-Length: 5\r\nTransfer-Encoding: chunked\r\n\r\n0\r\n\r\n', 'POST /mcp HTTP/1.1\r\nHost: x\r\nContent-Length: -1\r\n\r\n',
      'POST /home/pair HTTP/1.1\r\nHost: x\r\nOrigin: http://x\r\nContent-Type: application/json\r\nContent-Length: 1000\r\n\r\n{', `GET / HTTP/1.1\r\nHost: x\r\n${'A: b\r\n'.repeat(5000)}\r\n`, `GET /${'a'.repeat(100000)} HTTP/1.1\r\n\r\n`, 'GET /home/constructor HTTP/1.1\r\nHost: x\r\n\r\n', 'GET /home/__proto__ HTTP/1.1\r\nHost: x\r\n\r\n', '\0\0\0\0', 'PRI * HTTP/2.0\r\n\r\nSM\r\n\r\n'];
    const told = (r, what) => { look({ code: 1, body: r }, what); if (/^HTTP\/1\.1 500 /m.test(r)) bad(`${what}: error 500`); };
    for (const l of lines) { const what = JSON.stringify(l.slice(0, 80)); told(await talk(l), `straight, ${what}`); await alive(what); }
    for (let i = 0; i < 300; i++) { told(await talk(chance(0.3) ? noise(int(3000)) : spoil(Buffer.from(pick(lines))), 60), `straight, random ${i}`); if (i % 25 === 24) await alive(`random ${i}`); }
    // Two hundred visitors that never finish their sentence.
    const slow = Array.from({ length: 200 }, () => { const c = net.connect(PORT, '127.0.0.1'); c.on('error', () => {}); c.write('POST /mcp HTTP/1.1\r\nHost: x\r\nX: '); return c; });
    await sleep(1000); await alive('two hundred unfinished requests'); slow.forEach((c) => c.destroy());
  },
};

// Random, from a seed: the same one gives the same requests.
let seed = S.seed >>> 0;
function rnd() { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
function int(n) { return Math.floor(rnd() * n); }
function chance(p) { return rnd() < p; }
function pick(a) { return a[int(a.length)]; }
function noise(n) { return Buffer.from(Array.from({ length: n }, () => int(256))); }
function spoil(b) { const c = Buffer.from(b); for (let i = 1 + int(8); i > 0 && c.length; i--) c[int(c.length)] = int(256); return chance(0.2) ? c.subarray(0, int(c.length + 1)) : c; }
function string() {
  return pick(['', ' ', 'Zircon', '../../etc/passwd', "' OR 1=1 --", '%', '%00', '\u0000', '\ud800', '\u202e', '2026-02-30', '0000-00-00', '9999-12-31', '-1', 'NaN', '__proto__', 'constructor', '<script>', '{{7*7}}', '(((((', '*', '\\', 'a'.repeat(int(5000)), noise(int(40)).toString('latin1'), String(int(1e6))]);
}
function value(depth = 0) {
  const k = int(depth > 3 ? 6 : 8);
  if (k === 0) return null;
  if (k === 1) return chance(0.5);
  if (k === 2) return pick([0, -1, 1.5, 1e308, 2 ** 53, int(100)]);
  if (k < 6) return string();
  const inside = Array.from({ length: int(4) }, () => value(depth + 1));
  return k === 6 ? inside : Object.fromEntries(inside.map((v) => [pick(['id', 'jsonrpc', 'method', 'params', 'name', 'turns', 'code', '__proto__', 'seen', 'length', 'toString']), v]));
}

/** A PDF of one page. `kids`, `count`, `catalog`, `bomb`: what is false in it. */
function pdf(text, { kids = '3 0 R', count = 1, catalog = '', bomb = false } = {}) {
  const body = bomb ? zlib.deflateSync(Buffer.alloc(200 << 20, ' ')) : Buffer.from(`BT /F1 24 Tf 60 700 Td (${text}) Tj ET`);
  const o = [`<< /Type /Catalog /Pages 2 0 R ${catalog} >>`, `<< /Type /Pages /Kids [${kids}] /Count ${count} >>`, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${body.length}${bomb ? ' /Filter /FlateDecode' : ''} >>\nstream\n${body.toString('latin1')}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  let s = '%PDF-1.4\n'; const at = o.map((b, i) => { const n = s.length; s += `${i + 1} 0 obj\n${b}\nendobj\n`; return n; }), x = s.length;
  return Buffer.from(`${s}xref\n0 6\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`, 'latin1');
}
/** A real black and white image, tiny once compressed. */
function png(w, h) {
  const part = (type, data) => { const b = Buffer.concat([Buffer.from(type), data]), n = Buffer.alloc(4), c = Buffer.alloc(4); n.writeUInt32BE(data.length); c.writeUInt32BE(zlib.crc32(b)); return Buffer.concat([n, b, c]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 1;
  return Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), part('IHDR', head), part('IDAT', zlib.deflateSync(Buffer.alloc((Math.ceil(w / 8) + 1) * h))), part('IEND', Buffer.alloc(0))]);
}
/** An archive, as in test/import.test.mjs; `says`: the size it announces. */
function zip(files) {
  const local = [], central = []; let at = 0;
  for (const { name, data, says = data.length } of files) {
    const n = Buffer.from(name), z = zlib.deflateRawSync(data), h = Buffer.alloc(26), c = Buffer.alloc(16);
    h.writeUInt16LE(20, 0); h.writeUInt16LE(8, 4); h.writeUInt32LE(z.length, 14); h.writeUInt32LE(says, 18); h.writeUInt16LE(n.length, 22); c.writeUInt32LE(at, 12);
    local.push(Buffer.from('PK\x03\x04'), h, n, z); central.push(Buffer.from('PK\x01\x02'), Buffer.from([20, 0]), h, c.subarray(2), n); at += 30 + n.length + z.length;
  }
  const c = Buffer.concat(central), end = Buffer.alloc(22);
  end.write('PK\x05\x06', 'latin1'); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(c.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...local, c, end]);
}

if (!Object.hasOwn(steps, step)) { console.error(`unknown step: ${step}`); process.exit(2); }
await steps[step](args);
for (const [what, n] of notes) console.log(`note (${n} times): ${what}`);
if (found.size) console.log(`${step}: ${found.size} thing(s) found, seed ${S.seed}`);
process.exit(found.size ? 1 : 0);
