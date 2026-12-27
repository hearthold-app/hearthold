// The photos of the household: « N years ago » on the first screen, then a page by month and a full screen. Nothing is kept on the phone:
// each image is asked again, and the view goes away with the connection of the phone.
import { nothing } from './house.mjs';
import { capital, day, el, fr, icon, text } from './ui.mjs';
const T = fr ? {
  title: 'Photos', count: (n) => `${n} photos`, ago: (n) => (n === 1 ? 'Il y a un an' : `Il y a ${n} ans`), all: 'Toutes les photos', again: 'Photos : reliez de nouveau ce téléphone pour les voir', tech: 'La commande, pour les technos', command: 'Sur la machine de la box : sudo box devices add', how: ['Demandez un nouveau code à la personne qui s\'occupe de la box.', 'Ici, onglet Maison, touchez « Ne plus relier cet appareil ».', 'Scannez le code affiché par la box, ou tapez-le.'], none: 'Aucune photo pour le moment.', down: 'Les photos ne répondent pas pour le moment.', wait: 'Chargement…', close: 'Fermer', before: 'Photo précédente', after: 'Photo suivante', lost: 'Cette image n\'est pas disponible.',
  photo: (d) => `Photo du ${d}`, video: (d) => `Vidéo du ${d}`, still: 'Vidéo : seule son image s\'affiche ici.',
} : {
  title: 'Photos', count: (n) => `${n} photos`, ago: (n) => (n === 1 ? 'One year ago' : `${n} years ago`), all: 'All photos', again: 'Photos: connect this phone again to see them', tech: 'The command, for the technical ones', command: 'On the machine of the box: sudo box devices add', how: ['Ask whoever looks after the box for a new code.', 'Here, in the House tab, tap "Disconnect this device".', 'Scan the code shown by the box, or type it.'], none: 'No photo yet.', down: 'The photos do not answer for now.', wait: 'Loading…', close: 'Close', before: 'Previous photo', after: 'Next photo', lost: 'This image is not available.',
  photo: (d) => `Photo of ${d}`, video: (d) => `Video of ${d}`, still: 'Video: only its image shows here.',
};
export const title = T.title;
const src = (p, size) => `photo?size=${size}&k=${encodeURIComponent(p.k)}`;
const name = (p) => (p.video ? T.video : T.photo)(day(p.day, { day: 'numeric', month: 'long', year: 'numeric' }));
const get = async (path) => { const r = await fetch(path); if (r.status === 401) location.reload(); if (!r.ok) throw new Error(String(r.status)); return r.json(); };
let first = null, page = null, seen = null, viewer = null;

/** One answer for the first screen and the page, asked again when the day changes or after ten minutes. */
function start(today) {
  if (!first || first.today !== today || Date.now() - first.at > 6e5) { const made = first = { today, at: Date.now(), answer: get('photos') }; made.answer.catch(() => { if (first === made) first = null; }); }
  return first;
}
function thumb(p, list, big) {
  const img = el('img', { alt: name(p), loading: 'lazy', decoding: 'async', src: src(p, big ? 'preview' : 'thumbnail') });
  img.addEventListener('error', () => img.classList.add('lost'));
  const b = el('button', { type: 'button', className: 'shot' }, img, p.video ? el('span', { className: 'film' }, icon('play')) : null);
  b.addEventListener('click', () => show(list, list.indexOf(p)));
  return b;
}

/** The first screen: the photos of this day in the past years, or only the way to all of them. */
export function photosHome(d) {
  const s = start(d.today);
  if (s.home) return s.home;
  const all = () => el('a', { className: 'row', href: '#/photos' }, icon('photo'), text('span', 'name', T.all), icon('go'));
  const box = s.home = el('section', { className: 'photos' }, el('div', { className: 'panel link' }, all()));
  s.answer.then(({ memories }) => {
    if (!memories.length) return;
    const m = memories[0], card = thumb(m.items[0], m.items, true); // one memory, not a wall: the others are a swipe away, the rest in the attic
    card.classList.add('memory');
    card.append(text('span', 'when', T.ago(m.years) + (m.items.length > 1 ? ` · ${T.count(m.items.length)}` : '')));
    box.replaceChildren(card, el('div', { className: 'panel link' }, all()));
  }, () => {});
  return box;
}

/** A phone connected before the photos came was not told that it would show them: what to do, not a silence. */
export const photosAgain = (title = T.again) => el('section', { className: 'photos' }, el('div', { className: 'panel' }, text('h2', '', title), el('ol', { className: 'plain' }, ...T.how.map((t) => text('li', '', t))), el('details', { className: 'tech' }, el('summary', {}, T.tech), text('p', 'why', T.command))));

/** The page: the latest month at once, the next ones as they come near the screen. */
export function photosView(d) {
  const s = start(d.today);
  if (page?.of === s) return page.nodes;
  seen?.disconnect();
  const status = text('p', 'empty', T.wait), list = el('div', { className: 'months' });
  status.setAttribute('role', 'status');
  page = { of: s, nodes: [list, status] };
  seen = new IntersectionObserver((entries, o) => entries.filter((e) => e.isIntersecting).forEach((e) => { o.unobserve(e.target); e.target.fill(); }), { rootMargin: '800px' });
  const watch = seen;
  s.answer.then(({ months }) => {
    if (months.length) status.hidden = true; else status.replaceWith(page.nodes[1] = nothing(T.none));
    list.append(...months.map((m) => {
      const grid = el('div', { className: 'grid' }), head = text('h2', '', capital(day(`${m.month}-01`, { month: 'long', year: 'numeric' }))), sec = el('section', {}, head, grid);
      // Its height is known before its photos: the page does not jump, and only what is near is asked.
      const holes = Array.from({ length: Math.min(m.count, 60) }, () => el('span', { className: 'shot' })); grid.append(...holes);
      sec.fill = async () => {
        try { const { items } = await get(`photos?month=${m.month}`); if (items.length) grid.replaceChildren(...items.map((p) => thumb(p, items))); else sec.remove(); } catch { grid.replaceChildren(text('p', 'empty', T.down)); }
      };
      watch.observe(sec);
      return sec;
    }));
  }, () => { status.textContent = T.down; page = null; });
  return page.nodes;
}

/** Full screen. The « back » of the phone closes it. */
function show(list, at) {
  const img = el('img', {}), when = text('p', 'when', ''), note = text('p', 'note', ''), box = viewer = el('dialog', { className: 'viewer' });
  const go = (n) => {
    if (!list[at + n]) return;
    at += n; const p = list[at];
    note.textContent = p.video ? T.still : ''; when.textContent = capital(day(p.day, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));
    img.alt = name(p); img.src = src(p, 'preview'); back.disabled = !at; next.disabled = at === list.length - 1;
  };
  const act = (className, label, sign, run) => { const b = el('button', { type: 'button', className }, icon(sign)); b.setAttribute('aria-label', label); b.addEventListener('click', run); return b; };
  const shut = () => history.back(), back = act('turn back', T.before, 'go', () => go(-1)), next = act('turn next', T.after, 'go', () => go(1));
  img.addEventListener('error', () => { note.textContent = T.lost; });
  box.append(img, el('div', { className: 'about' }, when, note), back, next, act('shut', T.close, 'close', shut));
  let from = null;
  box.addEventListener('pointerdown', (e) => { from = e.isPrimary ? e.clientX : null; });
  box.addEventListener('pointerup', (e) => { const way = from === null ? 0 : e.clientX - from; from = null; if (Math.abs(way) > 60) go(way < 0 ? 1 : -1); });
  box.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') go(-1); if (e.key === 'ArrowRight') go(1); });
  box.addEventListener('cancel', (e) => { e.preventDefault(); shut(); });
  addEventListener('popstate', () => { box.remove(); if (viewer === box) viewer = null; }, { once: true });
  history.pushState({ photo: true }, '');
  document.body.append(box); go(0); box.showModal();
}
export function forget() { first = page = null; seen?.disconnect(); viewer?.remove(); viewer = null; }
