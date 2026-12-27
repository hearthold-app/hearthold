// Building blocks of the screen: elements, icons (drawn here, no font and no file to fetch), dates.
// Titles of papers and events come from outside: textContent only, never HTML.
export const fr = (navigator.language || 'fr').toLowerCase().startsWith('fr');
/** Shown by the Hearthold application, which catches a few addresses (app/…). */
export const inApp = / HeartholdApp\//.test(navigator.userAgent);
export const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.flat().filter((k) => k != null)); return e; };
export const post = (name, body = {}) => fetch(name, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
export const button = (className, onclick, ...kids) => { const b = el('button', { type: 'button', className }, ...kids); b.addEventListener('click', onclick); return b; };
export const text = (tag, className, textContent) => el(tag, { className, textContent });

const ICONS = {
  home: 'M4 11.2 12 4.5l8 6.7V19a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19zM9.5 20.5V15a2.5 2.5 0 0 1 5 0v5.5',
  calendar: 'M5.5 5.5h13A1.5 1.5 0 0 1 20 7v11.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5V7a1.5 1.5 0 0 1 1.5-1.5zM4 10h16M8.5 3.5v4M15.5 3.5v4',
  due: 'M12 4a8 8 0 1 1 0 16 8 8 0 0 1 0-16zM12 8v4.3l2.8 1.9',
  more: 'M5 5h5v5H5zM14 5h5v5h-5zM5 14h5v5H5zM14 14h5v5h-5z',
  car: 'M4 16.500v-4.200l2.200-5.300A1.500 1.500 0 0 1 7.600 6h8.800a1.500 1.500 0 0 1 1.400 1l2.200 5.300v4.200zM4 12.300h16M7.500 16.500v2M16.500 16.500v2',
  shield: 'M12 3.8l7 2.7v5c0 4.2-2.9 7.3-7 8.7-4.1-1.4-7-4.5-7-8.7v-5zM9 11.8l2.2 2.2 4-4.2',
  phone: 'M8.5 3.5h7A1.5 1.5 0 0 1 17 5v14a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 7 19V5a1.5 1.5 0 0 1 1.5-1.5zM11 17.7h2',
  add: 'M12 5.5v13M5.5 12h13',
  camera: 'M4 8.5A1.5 1.5 0 0 1 5.5 7H8l1.3-2h5.4L16 7h2.5A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5zM12 9.7a3.3 3.3 0 1 1 0 6.6 3.3 3.3 0 0 1 0-6.6z',
  paper: 'M7 3.5h7l4 4V19a1.5 1.5 0 0 1-1.5 1.5h-9.5A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5zM13.5 3.5V8H18M8.5 12.5h7M8.5 16h4.5',
  card: 'M4.5 6h15A1.5 1.5 0 0 1 21 7.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 16.5v-9A1.5 1.5 0 0 1 4.5 6zM3 10h18M6.5 14.5h3',
  wallet: 'M5.5 6.5H18A1.5 1.5 0 0 1 19.5 8v10a1.5 1.5 0 0 1-1.5 1.5H5.5A1.5 1.5 0 0 1 4 18V6a1.5 1.5 0 0 1 1.5-1.5H16M15 13h1.5',
  play: 'M8.5 6v12l9.5-6z', close: 'M6.5 6.5l11 11M17.5 6.5l-11 11',
  photo: 'M5.5 5h13A1.5 1.5 0 0 1 20 6.5v11a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5v-11A1.5 1.5 0 0 1 5.5 5zM4 15.5l4.5-4 4 3.7 2.5-2.2 5 4M15.5 8.7v.1',
  key: 'M8.5 11.5a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM11.5 12.7 19 5.2M16 8.2l2.5 2.5',
  repeat: 'M5 11V9.5A2.5 2.5 0 0 1 7.5 7H19M16 4l3 3-3 3M19 13v1.5a2.5 2.5 0 0 1-2.5 2.5H5M8 20l-3-3 3-3',
  lock: 'M7 10.5h10a1.5 1.5 0 0 1 1.5 1.5v6.5A1.5 1.5 0 0 1 17 20H7a1.5 1.5 0 0 1-1.5-1.5V12A1.5 1.5 0 0 1 7 10.5zM8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5',
  link: 'M10 6.5H6.5A1.5 1.5 0 0 0 5 8v9.5A1.5 1.5 0 0 0 6.5 19H16a1.5 1.5 0 0 0 1.5-1.5V14M13.5 5H19v5.5M19 5l-8 8',
  spark: 'M12 4l1.7 4.8L18.5 10.5l-4.8 1.7L12 17l-1.7-4.8L5.5 10.5l4.8-1.7zM18.5 16v4M16.5 18h4', up: 'M12 19V6M6.5 11.5 12 6l5.5 5.5',
  search: 'M10.8 4.5a6.3 6.3 0 1 1 0 12.6 6.3 6.3 0 0 1 0-12.6zM15.5 15.5l4.3 4.3', back: 'M14.5 6l-6 6 6 6',
  check: 'M5 12.5l4.5 4.5L19 7.5', warn: 'M12 5.5v8M12 18v.1', go: 'M9.5 6l6 6-6 6',
};
export function icon(name) {
  const NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'icon'); s.setAttribute('aria-hidden', 'true');
  p.setAttribute('d', ICONS[name] || ICONS.link); s.append(p);
  return s;
}

// Small coloured pictures of the first screen: [colour, path] one over the other. Decorative: the name beside says it all.
const PICTURES = {
  paper: [['#d8492b', 'M3 7.5A1.500 1.500 0 0 1 4.500 6h15A1.500 1.500 0 0 1 21 7.500v9a1.500 1.500 0 0 1-1.500 1.500h-15A1.500 1.500 0 0 1 3 16.500z'], ['#fff3ea', 'M4.500 7.500h15V9L12 13.700 4.500 9z'], ['#f6b79c', 'M4.500 10.600 12 15.300l7.500-4.700v5.900h-15z']],
  car: [['#12857f', 'M4.200 11.500 6.400 7.400A1.800 1.800 0 0 1 8 6.500h7.200a1.800 1.800 0 0 1 1.500.8l2.700 4.200 1.600.6a1 1 0 0 1 .7 1V16H2.300v-3.500a1 1 0 0 1 1-1z'], ['#dff7f5', 'M6.600 11.300 8 8.300h3.200v3zM12.500 11.300v-3h2.700l2 3z'], ['#2b2233', 'M7 13.800a2.200 2.200 0 1 1 0 4.400 2.200 2.200 0 0 1 0-4.400zM17 13.800a2.200 2.200 0 1 1 0 4.400 2.200 2.200 0 0 1 0-4.400z'], ['#fff', 'M7 15.200a.8.8 0 1 1 0 1.600.8.8 0 0 1 0-1.600zM17 15.200a.8.8 0 1 1 0 1.600.8.8 0 0 1 0-1.600z']],
  cake: [['#ffb02e', 'M12 2.600c1.200 1.400 1.500 2.200 1.500 2.900a1.500 1.500 0 0 1-3 0c0-.7.300-1.500 1.500-2.900z'], ['#7a5200', 'M11.500 6.500h1V10h-1z'], ['#e2577a', 'M5 12a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v2.500H5z'], ['#fff3ea', 'M5 13.500c1.200 0 1.200 1.300 2.300 1.300s1.200-1.300 2.400-1.300 1.200 1.300 2.300 1.300 1.200-1.300 2.300-1.300 1.200 1.300 2.400 1.300 1.100-1.300 2.300-1.300V20H5z'], ['#c98a5a', 'M4 19h16v1.700H4z']],
  calendar: [['#fff', 'M4 8h16v10.500a1.500 1.500 0 0 1-1.500 1.500h-13A1.500 1.500 0 0 1 4 18.500z'], ['#e39a12', 'M5.500 5h13A1.500 1.500 0 0 1 20 6.500V10H4V6.500A1.500 1.500 0 0 1 5.500 5z'], ['#7a5200', 'M7.500 3.300h1.700v3.400H7.500zM14.800 3.300h1.700v3.400h-1.700z'], ['#d8492b', 'M13.500 13.500H17V17h-3.500z']],
  wallet: [['#1f8a50', 'M12 4a8 8 0 1 1 0 16 8 8 0 0 1 0-16z'], ['#ffd257', 'M12 5.800a6.200 6.200 0 1 1 0 12.400 6.200 6.200 0 0 1 0-12.400z'], ['#7a5200', 'M15 9.600A3.800 3.800 0 0 0 9.300 11H8.200v1h.9v.700h-.9v1h1.200A3.800 3.800 0 0 0 15 14.900l-.9-1a2.400 2.400 0 0 1-3.300-.2h2.200v-1h-2.500V12h2.500v-1h-2.200a2.400 2.400 0 0 1 3.300-.4z']],
  check: [['#1f8a50', 'M12 3.500a8.500 8.500 0 1 1 0 17 8.500 8.500 0 0 1 0-17z'], ['#fff', 'M7.300 12.300 8.800 10.800l2.300 2.300 4.300-4.500 1.500 1.500-5.800 6z']],
};
export function picture(name) {
  if (!PICTURES[name]) return icon(name);
  const s = icon(name); s.setAttribute('class', 'icon drawn');
  s.replaceChildren(...PICTURES[name].map(([fill, d]) => { const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('fill', fill); p.setAttribute('d', d); return p; }));
  return s;
}

/** Who runs an AI, by its usual name; an address that says nothing to us is shown as it is. */
const MAKERS = { 'microsoft.com': 'Microsoft', 'azure.com': 'Microsoft', 'openai.com': 'OpenAI', 'anthropic.com': 'Anthropic', 'mistral.ai': 'Mistral', 'googleapis.com': 'Google', 'scaleway.ai': 'Scaleway', 'openrouter.ai': 'OpenRouter' };
export const maker = (host) => { const h = String(host || '').toLowerCase(); return Object.entries(MAKERS).find(([d]) => h === d || h.endsWith(`.${d}`))?.[1] || host || '?'; };

// Days are plain dates (YYYY-MM-DD), without a time zone: counted and written in UTC.
const at = (s) => Date.parse(s.slice(0, 10) + 'T00:00:00Z');
export const daysTo = (from, to) => Math.round((at(to) - at(from)) / 864e5);
export const plus = (s, n) => new Date(at(s) + n * 864e5).toISOString().slice(0, 10);
export const day = (s, opt) => new Intl.DateTimeFormat(fr ? 'fr-FR' : 'en-GB', { timeZone: 'UTC', ...opt }).format(new Date(at(s)));
export const capital = (t) => t[0].toUpperCase() + t.slice(1);
export const money = (n, currency, digits = 0) => new Intl.NumberFormat(fr ? 'fr-FR' : 'en-GB', { style: 'currency', currency, minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n);
