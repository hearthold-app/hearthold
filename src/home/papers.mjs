// Papers: the latest ones, a search, and one paper with its file. Nothing is kept on the phone.
import { nothing } from './house.mjs';
import { day, el, fr, icon, maker, text } from './ui.mjs';
const T = fr ? {
  title: 'Papiers', field: 'Chercher un papier', go: 'Chercher', last: 'Derniers papiers', found: (n) => `${n} papier${n > 1 ? 's' : ''} trouvé${n > 1 ? 's' : ''}`, none: 'Aucun papier trouvé. Essayez un seul mot, par exemple « assurance ».', blank: 'Aucun papier pour le moment.',
  hidden: (n) => `${n} papier${n > 1 ? 's' : ''} confidentiel${n > 1 ? 's' : ''} : à ouvrir dans l'application Papiers, avec son mot de passe.`, wait: 'Un instant…', down: 'Les papiers sont indisponibles pour le moment.', gone: 'Ce papier n\'est pas visible ici.',
  explain: 'Expliquer ce courrier', fraud: 'Ce papier a des signes d\'arnaque', fraudDo: ['Ne payez pas.', 'Ne donnez aucun code.', 'N\'appelez pas le numéro écrit dessus.'], fraudThen: 'En cas de doute, contactez l\'organisme par un moyen que vous connaissez déjà.', plain: 'En clair', bankTitle: 'Nouveau compte bancaire', reading: 'Je lis le courrier…', todo: 'Ce qu\'on vous demande', nothing: 'L\'IA n\'a rien trouvé à faire dans ce courrier.', bank: 'Avant de payer, vérifiez auprès de l\'organisme, par un numéro que vous connaissez déjà : c\'est aussi une arnaque fréquente.', unsure: 'Une partie n\'a pas pu être vérifiée et n\'est pas montrée : lisez le papier.', before: (d) => `Avant le ${d}`, check: 'Expliqué par l\'IA, qui peut se tromper : vérifiez sur le papier avant de payer ou de répondre.', partial: 'Le courrier est long : seul le début a été lu.',
  busy: 'Une question est déjà en cours.', limit: 'La limite d\'aujourd\'hui est atteinte. Elle évite une facture surprise.', model: 'Je n\'ai pas réussi à l\'expliquer. Réessayez dans un moment.', private: 'Vos règles gardent ce papier confidentiel : il n\'est pas montré à l\'IA.', empty: 'Le texte de ce papier n\'a pas pu être lu.',
  atHome: 'L\'IA tourne chez vous : rien ne sort de la maison.', away: (h) => `Le texte de ce courrier sera envoyé à l'IA de ${h}.`, demo: 'Démonstration : aucune IA.',
  open: 'Ouvrir le papier', from: 'De', date: 'Date', type: 'Type', deadline: 'Échéance', back: 'Tous les papiers', page: 'Première page',
} : {
  title: 'Papers', field: 'Find a paper', go: 'Search', last: 'Latest papers', found: (n) => `${n} paper${n > 1 ? 's' : ''} found`, none: 'No paper found. Try a single word, such as "insurance".', blank: 'No paper yet.',
  hidden: (n) => `${n} confidential paper${n > 1 ? 's' : ''}: to open in the Papers application, with its password.`, wait: 'One moment…', down: 'Papers are not available for now.', gone: 'This paper is not visible here.',
  explain: 'Explain this letter', fraud: 'This paper has signs of a fraud', fraudDo: ['Do not pay.', 'Give no code.', 'Do not call the number written on it.'], fraudThen: 'If in doubt, contact the organisation in a way you already know.', plain: 'In plain words', bankTitle: 'New bank account', reading: 'Reading the letter…', todo: 'What you are asked to do', nothing: 'The AI found nothing to do in this letter.', bank: 'Before paying, check with the organisation, by a number you already know: it is also a common fraud.', unsure: 'A part could not be verified and is not shown: read the paper.', before: (d) => `Before ${d}`, check: 'Explained by the AI, which can be wrong: check on the paper before paying or replying.', partial: 'The letter is long: only its beginning was read.',
  busy: 'A question is already being answered.', limit: 'Today\'s limit is reached. It prevents a surprise bill.', model: 'I could not explain it. Try again in a moment.', private: 'Your rules keep this paper confidential: it is not shown to the AI.', empty: 'The text of this paper could not be read.',
  atHome: 'The AI runs at home: nothing leaves the house.', away: (h) => `The text of this letter will be sent to the AI of ${h}.`, demo: 'Demonstration: no AI.',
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
    out.replaceChildren(...[r.papers.length ? el('section', {}, text('h2', '', words ? T.found(r.papers.length) : T.last), el('ul', { className: 'list' }, ...r.papers.map((p) => row(p, !d.demo)))) : nothing(words ? T.none : T.blank),
      r.hidden ? el('p', { className: 'where' }, T.hidden(r.hidden)) : null].filter(Boolean));
  }
  let later;
  input.addEventListener('input', () => { clearTimeout(later); later = setTimeout(find, 450); });
  form.addEventListener('submit', (e) => { e.preventDefault(); clearTimeout(later); input.blur(); find(); });
  view = el('div', {}, form, out);
  find();
  return [view];
}

/** The button, then the letter in plain words. Nothing is sent before a tap, and nothing is kept once the page is left. */
function explained(d, id, lost) {
  const out = el('div', {}), go = el('button', { type: 'button', className: 'second wide' }, icon('spark'), T.explain), sent = text('p', 'where', d.demo ? T.demo : d.assistant.local ? T.atHome : T.away(maker(d.assistant.host)));
  out.setAttribute('aria-live', 'polite');
  go.addEventListener('click', async () => {
    go.disabled = true; out.replaceChildren(note(T.reading));
    let r = null;
    try {
      const a = await fetch('explain', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, lang: fr ? 'fr' : 'en' }) });
      if (a.status === 401) return lost();
      r = await a.json();
    } catch { /* said below */ }
    if (!r?.what && !r?.warn) { go.disabled = false; return out.replaceChildren(note(T[r?.error] || T.model)); }
    go.remove();
    out.replaceChildren(el('div', { className: 'letter' },
      r.warn ? el('section', { className: 'panel fraud' }, el('span', { className: 'face warn' }, icon('warn')), text('h2', '', T.fraud), el('ul', {}, ...T.fraudDo.map((t) => text('li', '', t))), text('p', '', T.fraudThen)) : null,
      r.what ? el('section', { className: 'panel' }, text('h2', '', T.plain), text('p', 'what', r.what), r.asks.length || r.warn || r.unsure || r.partial ? null : text('p', 'why', T.nothing)) : null,
      r.asks.length ? el('section', {}, text('h2', '', T.todo), el('ul', { className: 'asks' }, ...r.asks.map((a) => el('li', {}, a.by ? text('strong', '', T.before(full(a.by))) : null, text('span', '', a.do))))) : null,
      r.bank ? el('section', { className: 'panel care' }, text('p', 'name', T.bankTitle), text('p', 'why', T.bank)) : null,
      r.unsure ? text('p', 'known', T.unsure) : null, r.partial ? text('p', 'known', T.partial) : null, r.warn ? null : text('p', 'why small', T.check)));
    sent.remove(); out.scrollIntoView({ block: 'start', behavior: 'smooth' });
  });
  return el('div', { className: 'explain' }, out, go, sent);
}

export function paperView(d, id, lost) {
  const box = el('div', {}, note(T.wait));
  get(`paper?id=${id}`, lost).then((p) => {
    if (!p) return box.replaceChildren(note(T.gone));
    const facts = [[T.from, p.from], [T.type, p.type], [T.date, p.date && full(p.date)], [T.deadline, p.deadline && [full(p.deadline), p.label].filter(Boolean).join(' · ')]].filter(([, v]) => v);
    box.replaceChildren(...[p.file ? sheet(p.id, 'page', T.page) : null, text('h2', 'title', p.title), el('dl', { className: 'facts' }, ...facts.flatMap(([k, v]) => [text('dt', '', k), text('dd', '', v)])),
      d.assistant ? explained(d, p.id, lost) : null, p.file ? el('a', { href: `paper-file?id=${p.id}`, target: '_blank', rel: 'noopener', className: 'primary wide' }, T.open) : null].filter(Boolean));
  }).catch(() => box.replaceChildren(note(T.down)));
  return [el('a', { href: '#/papers', className: 'back' }, icon('back'), T.back), box];
}
