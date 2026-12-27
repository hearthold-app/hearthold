// Papers: the latest ones, a search, and one paper with its file. Nothing is kept on the phone.
import { day, el, fr, icon, text } from './ui.mjs';
const T = fr ? {
  title: 'Papiers', field: 'Chercher un papier', go: 'Chercher', last: 'Derniers papiers', found: (n) => `${n} papier${n > 1 ? 's' : ''} trouvé${n > 1 ? 's' : ''}`, none: 'Aucun papier trouvé. Essayez un seul mot, par exemple « assurance ».', empty: 'Aucun papier pour le moment.',
  hidden: (n) => `${n} papier${n > 1 ? 's' : ''} confidentiel${n > 1 ? 's' : ''} : à ouvrir dans l'application Papiers, avec son mot de passe.`, wait: 'Un instant…', down: 'Les papiers sont indisponibles pour le moment.', gone: 'Ce papier n\'est pas visible ici.',
  open: 'Ouvrir le papier', from: 'De', date: 'Date', type: 'Type', deadline: 'Échéance', back: 'Tous les papiers', page: 'Première page',
} : {
  title: 'Papers', field: 'Find a paper', go: 'Search', last: 'Latest papers', found: (n) => `${n} paper${n > 1 ? 's' : ''} found`, none: 'No paper found. Try a single word, such as "insurance".', empty: 'No paper yet.',
  hidden: (n) => `${n} confidential paper${n > 1 ? 's' : ''}: to open in the Papers application, with its password.`, wait: 'One moment…', down: 'Papers are not available for now.', gone: 'This paper is not visible here.',
  open: 'Open the paper', from: 'From', date: 'Date', type: 'Type', deadline: 'Deadline', back: 'All papers', page: 'First page',
};
export const title = T.title;
let view = null, words = '', turn = 0;
export const forget = () => { view = null; words = ''; turn++; };
const full = (d) => day(d, { day: 'numeric', month: 'long', year: 'numeric' });
const note = (t) => el('p', { className: 'empty' }, t);
async function get(url, lost) { const r = await fetch(url); if (r.status === 401) { lost(); return null; } if (r.status === 404) return null; if (!r.ok) throw new Error(String(r.status)); return r.json(); }
/** The first page, on a sheet that keeps its place while it loads; an icon when there is none. */
function sheet(id, className, alt) {
  const box = el('span', { className }, icon('paper')), img = el('img', { src: `paper-thumb?id=${id}`, alt, loading: 'lazy', decoding: 'async' });
  img.addEventListener('load', () => box.replaceChildren(img)); img.addEventListener('error', () => img.remove());
  box.append(img); return box;
}
const row = (p, thumbs) => el('li', {}, el('a', { href: `#/paper/${p.id}`, className: 'row paper' }, thumbs ? sheet(p.id, 'mini', '') : el('span', { className: 'mini' }, icon('paper')),
  el('span', { className: 'what' }, text('span', 'name', p.title), text('span', 'why', [p.from, p.date && day(p.date, { month: 'short', year: 'numeric' })].filter(Boolean).join(' · '))), icon('go')));

/** Made once: the words typed and the answers survive a refresh of the page's data. `lost`: this phone is not connected any more. */
export function papersView(d, lost) {
  if (view) return [view];
  const input = el('input', { type: 'search', maxLength: 200, value: words, placeholder: T.field, enterKeyHint: 'search', autocomplete: 'off' }), out = el('div', {});
  input.setAttribute('aria-label', T.field); out.setAttribute('aria-live', 'polite');
  const form = el('form', { className: 'search' }, icon('search'), input);
  async function find() {
    const mine = ++turn; words = input.value.trim();
    if (!out.childElementCount) out.replaceChildren(note(T.wait));
    let r;
    try { r = await get(`papers?q=${encodeURIComponent(words)}`, lost); } catch { r = undefined; }
    if (mine !== turn || r === null) return; // a newer search, or a phone disconnected
    if (!r) return out.replaceChildren(note(T.down));
    out.replaceChildren(...[r.papers.length ? el('section', {}, text('h2', '', words ? T.found(r.papers.length) : T.last), el('ul', { className: 'list' }, ...r.papers.map((p) => row(p, !d.demo)))) : note(words ? T.none : T.empty),
      r.hidden ? el('p', { className: 'where' }, T.hidden(r.hidden)) : null].filter(Boolean));
  }
  let later;
  input.addEventListener('input', () => { clearTimeout(later); later = setTimeout(find, 450); });
  form.addEventListener('submit', (e) => { e.preventDefault(); clearTimeout(later); input.blur(); find(); });
  view = el('div', {}, form, out);
  find();
  return [view];
}

export function paperView(d, id, lost) {
  const box = el('div', {}, note(T.wait));
  get(`paper?id=${id}`, lost).then((p) => {
    if (!p) return box.replaceChildren(note(T.gone));
    const facts = [[T.from, p.from], [T.type, p.type], [T.date, p.date && full(p.date)], [T.deadline, p.deadline && [full(p.deadline), p.label].filter(Boolean).join(' · ')]].filter(([, v]) => v);
    box.replaceChildren(...[p.file ? sheet(p.id, 'page', T.page) : null, text('h2', 'title', p.title), el('dl', { className: 'facts' }, ...facts.flatMap(([k, v]) => [text('dt', '', k), text('dd', '', v)])),
      p.file ? el('a', { href: `paper-file?id=${p.id}`, target: '_blank', rel: 'noopener', className: 'primary wide' }, T.open) : null].filter(Boolean));
  }).catch(() => box.replaceChildren(note(T.down)));
  return [el('a', { href: '#/papers', className: 'back' }, icon('back'), T.back), box];
}
