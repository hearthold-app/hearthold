// Every screen of the page of the household, in a real browser: the demo household behind a small go-between that brings about what the
// demo never shows (a box out of reach, a letter explained, a move under way). Used by screens.test.mjs, and by hand for pictures:
//   node test/screens.mjs FOLDER [light,dark,large] [part of a name]
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { argv, env, execPath, platform } from 'node:process';

const ROOT = path.join(import.meta.dirname, '..'), wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const browser = [env.CHROME, '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find((f) => f && fs.existsSync(f));

const later = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const app = (name, port) => ({ name, url: `https://192.168.1.10:${port}/` });
/** The demo household, as a real phone sees it: everything is on. */
const all = (j) => ({ ...j, demo: undefined, moving: true, deposit: 'household', privacy: true, push: { key: 'BA', at: '08:00', on: false }, assistant: { local: false, host: 'swedencentral.api.cognitive.microsoft.com' },
  links: [app('Papiers', 8443), app('Photos', 8448), app('Abonnements', 8447), app('Budget', 8446), app('Mots de passe', 8449), app('Agenda', 8445)] });
const bare = (j) => ({ ...all(j), deadlines: [], events: [], tasks: [], budget: undefined, photos: undefined, fresh: true, assistant: undefined });
const ill = (j) => ({ ...all(j), box: { ...j.box, ok: false, backup: { state: 'late', last: Date.now() / 1000 - 4 * 86400 }, disk: { state: 'full', free_gb: 3, total_gb: 500 } } });
const quiet = (j) => ({ ...all(j), deadlines: [], events: [], tasks: [] });
const part = (o) => ({ kind: 'calendar', name: 'Famille', arrived: 214, total: 214, from: '20190204', to: '20270618', ...o });
const moved = (x) => ({ data: all, moving: { id: 'a', earlier: [], ...x } });
const ago = (n) => later(-n);
const watch = { data: ill, privacy: { ai: { since: null, times: 12, papers: 9, kept: 2, photos: 0 }, devices: [{ name: 'Android', used: later(0), since: ago(90), me: true }, { id: '0a1b2c3d', name: 'iPad', used: ago(74), since: ago(200) }, { id: '1a2b3c4d', name: 'iPhone', used: ago(1), since: ago(1), member: 'Camille' }] } };
/** Six months of a budget, the current one first. `now`: what is changed in it. */
const spent = (name, cost, budgeted) => ({ name, spent: cost, budgeted, left: budgeted === undefined ? undefined : budgeted - cost }), monthAgo = (n) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
const purse = (now = {}, count = 6) => ({ data: all, budget: { currency: 'EUR', as_of: ago(1), months: Array.from({ length: count }, (_, i) => ({ month: monthAgo(i), partial: !i || undefined, spent: 2310.4 - i * 90, received: 3120,
  lines: [spent('Logement et charges de copropriété', 980, 1000), spent('Courses', i ? 420 : 612.35, 450), spent('Transports', i ? 90 : 210), { masked: true, spent: 145, budgeted: 200, left: 55 }, spent(undefined, 38.5)], ...(i ? {} : now) })) } });
const letter = { what: 'Votre assurance habitation est renouvelée pour un an. La cotisation augmente un peu.', bank: true, unsure: true, asks: [{ by: later(18), do: 'Payer 158,00 € par carte ou par virement.' }, { do: 'Vérifier la surface du logement indiquée au contrat.' }] };
const click = (words, sel = 'button,a,summary') => `[...document.querySelectorAll('${sel}')].filter((e) => e.offsetParent).find((e) => ${words}.test(e.textContent + ' ' + (e.getAttribute('aria-label') || '')))?.click()`;
const add = "document.querySelector('nav .add').click()", explain = click('/Expliquer/'), scan = [[add, 300], [click('/Photographier/'), 6000]], taken = [...scan, ["document.querySelector('.shoot').click()", 3500]];
const kept = [...taken, [click('/^Valider/'), 2500], [click('/^Garder/'), 1500]];

/** [name, what the go-between answers, address, what to press ([script, wait], …)]. A number is a refusal, « dead » no answer at all. */
export const SCENES = [
  ['01 accueil', { data: all }, '#/home'], ['02 accueil, maison vide', { data: bare }, '#/home'], ['03 accueil, rien à faire', { data: quiet }, '#/home'], ['04 accueil, box malade', { data: ill }, '#/home'], ['05 accueil, sources en panne', { data: (j) => ({ ...all(j), deadlines: null, events: null, tasks: null }) }, '#/home'],
  ['10 agenda', { data: all }, '#/week'], ['11 agenda vide', { data: bare }, '#/week'], ['12 échéances', { data: all }, '#/due'], ['13 échéances vides', { data: bare }, '#/due'], ['14 maison', { data: all }, '#/more'], ['15 maison, box malade', { data: ill }, '#/more'],
  ['20 papiers', { data: all }, '#/papers'], ['21 papiers, rien trouvé', { data: all }, '#/papers', [["const i = document.querySelector('main input'); i.value = 'girafe'; i.dispatchEvent(new Event('input', { bubbles: true }))", 1200]]], ['22 papiers en panne', { data: all, papers: 502 }, '#/papers'],
  ['23 un papier', { data: all }, '#/paper/101'], ['24 courrier expliqué', { data: all, explain: letter }, '#/paper/101', [[explain, 900]]], ['25 courrier, arnaque', { data: all, explain: { warn: true, what: '', asks: [] } }, '#/paper/101', [[explain, 900]]], ['26 courrier, erreur', { data: all, explain: 502 }, '#/paper/101', [[explain, 900]]],
  ['30 photos', { data: all }, '#/photos'], ['31 photo en grand', { data: all }, '#/photos', [["document.querySelector('button.shot').click()", 800]]], ['32 photos, à relier', { data: (j) => ({ ...all(j), photos: 'again' }) }, '#/photos', [["document.querySelector('details').open = true", 200]]], ['33 photos en panne', { data: all, photos: 502 }, '#/photos'],
  ['34 demander', { data: all }, '#/ask'], ['35 demander, réponse', { data: all }, '#/ask', [["document.querySelector('.tries button').click()", 1200]]], ['36 demander, erreur', { data: all, ask: 502 }, '#/ask', [["document.querySelector('.tries button').click()", 900]]], ['37 vigie', { data: all }, '#/privacy'],
  ['38 vigie, trois choses à faire', watch, '#/privacy'], ['39 vigie, couper un appareil', watch, '#/privacy', [[click('/^Couper/', '.todo button'), 300]]],
  ['70 budget', purse(), '#/budget'], ['76 budget, à relier', { data: (j) => ({ ...all(j), budget: 'again' }) }, '#/budget'], ['71 budget, mois dépassé', purse({ spent: 12480.9, received: 3120 }), '#/budget'], ['72 budget, sans revenu', purse({ received: 0 }), '#/budget'], ['73 budget, premier mois vide', purse({ spent: 0, received: 0, lines: [] }, 1), '#/budget'],
  ['74 budget, un mois passé', purse(), '#/budget', [["document.querySelectorAll('.month')[2].click()", 300]]], ['75 budget indisponible', { data: all, budget: 502 }, '#/budget'],
  ['40 premiers pas', { data: bare }, '#/start'], ['41 emménager', moved({ state: 'none' }), '#/moving'], ['42 emménager, Google', moved({ state: 'none' }), '#/moving', [[click('/^Google/'), 500]]], ['43 emménager, en cours', moved({ state: 'adding', progress: { done: 120, of: 340 } }), '#/moving'],
  ['44 emménager, fini', moved({ state: 'done', earlier: [{ id: 'a', at: later(0), count: 302, parts: [part(), { kind: 'contacts' }] }], report: { missing: 0, fresh: 302, parts: [part(), { kind: 'contacts', arrived: 88, total: 88 }], notes: [{ code: 'photo-links', value: 12 }] } }), '#/moving'],
  ['45 emménager, il manque', moved({ state: 'done', report: { missing: 2, fresh: 300, parts: [part({ arrived: 212, lost: 2, missing: [{ title: 'Répétition de chorale', date: '20260912' }, { title: '', date: '20261003' }] })], notes: [] } }), '#/moving'], ['46 emménager, arrêté', moved({ state: 'stopped' }), '#/moving'],
  ['50 ajouter un papier', { data: all }, '#/home', [[add, 500]]], ['51 scan, viser', { data: all }, '#/home', scan], ['52 scan, mise au propre', { data: all }, '#/home', taken], ['53 scan, coins', { data: all }, '#/home', [...taken, [click('/Ajuster/'), 1200]]], ['54 scan, page gardée', { data: all }, '#/home', kept],
  ['55 papier envoyé', { data: all, deposit: { task: 'a', state: 'added' } }, '#/home', [...kept, [click('/^Envoyer/'), 4500]]], ['56 envoi raté', { data: all, deposit: 502 }, '#/home', [...kept, [click('/^Envoyer/'), 2500]]],
  ['57 caméra refusée', { data: all }, '#/home', [["navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('x', 'NotAllowedError'))", 0], [add, 300], [click('/Photographier/'), 900]]],
  ['60 box injoignable', { data: 'dead' }, '#/home'], ['61 liaison', { data: 401 }, ''], ['62 liaison, code du lien', { data: 401 }, '#ABCDE-23456'], ['63 liaison, code refusé', { data: 401, pair: 403 }, '#ABCDE-23456', [["document.querySelector('form button').click()", 900]]],
];

/** The start page of the box, as install.sh writes it: on Linux, or already written in the folder BOX_PAGE. → its folder, or null */
export function boxPage() {
  if (env.BOX_PAGE || platform !== 'linux') return env.BOX_PAGE || null;
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'hearthold-box-page-')), r = spawnSync('bash', [path.join(ROOT, 'box/install.sh'), '--dry-run', '--lang', 'fr', '--install-dir', folder, '--ip', '192.168.1.10'], { encoding: 'utf8' });
  if (r.status) throw new Error(r.stderr);
  return path.join(folder, 'home');
}
const checked = (x) => ({ 'status.json': { checked: Date.now() / 1000 - 300, problems: [], backup: true, ...x } }), onward = [["[...document.querySelectorAll('.step:not([hidden]) .ways button')].pop().click()", 200]];
const folds = [["document.querySelectorAll('details').forEach((d) => { d.open = true; })", 200]];
export const BOX_SCENES = [
  ['80 page de la box', checked({}), '/box/index.html'], ['81 page de la box, tout ouvert', checked({ backup: false }), '/box/index.html', folds], ['82 page de la box, problème', checked({ problems: ['La dernière sauvegarde a échoué.'] }), '/box/index.html'],
  ['83 page de la box, téléphone', checked({}), '/box/index.html', onward], ['84 page de la box, dernière étape', checked({}), '/box/index.html', [...onward, ...onward, ...onward, ...onward, ...onward, ...folds]], ['85 page de la box, tout est fait', checked({}), '/box/index.html', [...onward, ...onward, ...onward, ...onward, ...onward, ...onward]],
  ['86 page de la box, sans nouvelles', checked({ checked: Date.now() / 1000 - 9 * 3600 }), '/box/index.html'],
];

const free = () => new Promise((r) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });

/** The demo, the go-between and the browser. `box`: the folder of the start page of the box, served under /box/. */
export async function open({ camera, box } = {}) {
  const [port, debug] = [await free(), await free()], folder = fs.mkdtempSync(path.join(os.tmpdir(), 'hearthold-screens-'));
  const demo = spawn(execPath, [path.join(ROOT, 'src/cli.mjs'), 'serve', '--http', '--demo'], { env: { ...env, HEARTHOLD_HOST: '127.0.0.1', HEARTHOLD_PORT: String(port), HEARTHOLD_TOKEN: 'x'.repeat(40) }, stdio: 'ignore' });
  let state = {};
  const json = (res, code, x) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(x)); };
  const between = http.createServer((req, res) => {
    const { pathname } = new URL(req.url, 'http://x'), name = pathname.replace(/^\/(home|box)\//, ''), a = Object.hasOwn(state, name) ? state[name] : null, change = typeof a === 'function' ? a : null;
    if (a === 'dead') return req.socket.destroy();
    if (typeof a === 'number') return json(res, a, { error: 'model' });
    if (a && !change) return json(res, 200, a);
    if (box && pathname.startsWith('/box/')) {
      const f = path.join(box, path.basename(pathname)), there = fs.existsSync(f);
      res.writeHead(there ? 200 : 404, { 'Content-Type': f.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' }); return res.end(there ? fs.readFileSync(f) : '');
    }
    const up = http.request({ host: '127.0.0.1', port, path: req.url, method: req.method, headers: { ...req.headers, host: `127.0.0.1:${port}`, origin: `http://127.0.0.1:${port}` } }, (r) => {
      if (!change) { res.writeHead(r.statusCode, r.headers); return r.pipe(res); }
      let t = ''; r.setEncoding('utf8'); r.on('data', (d) => { t += d; }); r.on('end', () => json(res, r.statusCode, change(JSON.parse(t))));
    });
    up.on('error', () => res.destroy()); req.pipe(up);
  });
  await new Promise((r) => between.listen(0, '127.0.0.1', r));
  const at = `http://127.0.0.1:${between.address().port}`;
  const shown = spawn(browser, ['--headless=new', `--remote-debugging-port=${debug}`, `--user-data-dir=${folder}`, '--no-first-run', '--disable-gpu', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream',
    ...(camera ? [`--use-file-for-fake-video-capture=${camera}`] : []), ...(env.CI ? ['--no-sandbox'] : []), 'about:blank'], { stdio: 'ignore' });
  const until = async (what, f) => { for (let i = 0; i < 120; i++) { try { const x = await f(); if (x) return x; } catch { /* not yet */ } await wait(250); } throw new Error(`${what}: no answer`); };
  await until('the demo', async () => (await fetch(`http://127.0.0.1:${port}/health`)).ok);
  const tab = await until('the browser', async () => (await (await fetch(`http://127.0.0.1:${debug}/json`)).json()).find((x) => x.type === 'page'));
  const ws = new WebSocket(tab.webSocketDebuggerUrl), asked = new Map();
  let n = 0;
  await new Promise((r) => { ws.onopen = r; });
  ws.onmessage = (m) => { const d = JSON.parse(m.data), take = asked.get(d.id); asked.delete(d.id); if (typeof take === 'function') take(d.result ?? d); };
  const c = (method, params = {}) => new Promise((r) => { asked.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })); });
  const js = async (expression) => (await c('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result?.value;
  await c('Page.enable');
  await c('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36', acceptLanguage: 'fr-FR' });
  await c('Emulation.setTouchEmulationEnabled', { enabled: true });
  // An evening, whatever the hour of the machine: the pictures compare.
  await c('Page.addScriptToEvaluateOnNewDocument', { source: 'Date.prototype.getHours = () => 18' });
  return {
    c, js,
    size: (width, height = 800) => c('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: true }),
    look: ({ dark = false, percent = 100 }) => Promise.all([c('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }, { name: 'prefers-reduced-motion', value: 'reduce' }] }),
      c('Page.setFontSizes', { fontSizes: { standard: Math.round(0.16 * percent), fixed: Math.round(0.13 * percent) } })]),
    async show([, answers, address, press = []], pause = 500) {
      state = answers;
      await c('Page.navigate', { url: 'about:blank' });
      await c('Storage.clearDataForOrigin', { origin: at, storageTypes: 'local_storage' });
      await c('Page.navigate', { url: at + (address.startsWith('/') ? address : `/home/${address}`) });
      await until('the page', () => js("document.readyState === 'complete' && !!document.body.innerText.trim()"));
      await wait(pause);
      for (const [script, ms] of press) { await js(`{${script}}`); await wait(ms); }
    },
    picture: async () => Buffer.from((await c('Page.captureScreenshot', { format: 'png' })).data, 'base64'),
    async close() {
      await Promise.race([c('Browser.close'), wait(3000)]); ws.close(); demo.kill(); shown.kill(); between.close(); between.closeAllConnections(); await wait(500);
      try { fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch { /* still held by the browser: the system clears it */ }
    },
  };
}

/** In the page: what goes out of the screen, is cut in its box, or lies under the bar. What is made to scroll sideways is left alone. */
export const outside = (width) => `(() => {
  const out = [], W = ${width}, say = (e, why) => out.push(why + ': ' + (e.className.baseVal ?? e.className ?? '') + ' <' + e.tagName.toLowerCase() + '> « ' + (e.innerText || e.placeholder || e.getAttribute('aria-label') || '').trim().slice(0, 40) + ' »');
  const top = document.querySelector('dialog[open]') || document.querySelector('.camera'), nav = document.querySelector('nav')?.getBoundingClientRect();
  if (document.documentElement.scrollWidth > W + 1) out.push('the page is ' + document.documentElement.scrollWidth + ' wide');
  for (const e of (top || document.body).querySelectorAll('*')) {
    if (e.closest('.reel, .strip') || (e.closest('svg') && e.tagName !== 'svg')) continue;
    const r = e.getBoundingClientRect(), s = getComputedStyle(e);
    if (!r.width || !r.height || s.visibility === 'hidden' || !e.checkVisibility()) continue;
    const words = [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim()), used = e.matches('button, a, input, textarea, summary');
    if ((words || used) && (r.right > W + 1 || r.left < -1)) say(e, 'out of the screen (' + Math.round(r.left) + ' to ' + Math.round(r.right) + ')');
    if ((words || used) && e.clientWidth && e.scrollWidth > e.clientWidth + 2 && s.display !== 'inline' && s.textOverflow !== 'ellipsis' && !e.matches('input, .who')) say(e, 'wider than its box');
    if (used && e.closest('nav, .camera .bar') && (r.bottom > innerHeight + 1 || r.top < 0)) say(e, 'below the screen');
    if (e.matches('.composer') && nav?.height && r.bottom > nav.top + 1) say(e, 'under the bar');
  }
  return [...new Set(out)];
})()`;

if (argv[1] === import.meta.filename) {
  const [folder, looks = 'light,dark,large', only = ''] = argv.slice(2), box = boxPage(), b = await open({ camera: env.CAMERA, box });
  for (const look of looks.split(',')) for (const scene of [...SCENES, ...(box ? BOX_SCENES : [])].filter(([name]) => only.split(',').some((part) => name.includes(part)))) {
    await b.size(390, 844); await b.look({ dark: look === 'dark', percent: look === 'large' ? 144 : 100 }); await b.show(scene, 1000);
    const whole = await b.js("document.querySelector('dialog[open], .camera') ? 0 : document.documentElement.scrollHeight");
    if (whole > 844) { await b.size(390, Math.min(whole, 2400)); await wait(300); }
    fs.mkdirSync(path.join(folder, look), { recursive: true }); fs.writeFileSync(path.join(folder, look, `${scene[0]}.png`), await b.picture());
  }
  await b.close();
}
