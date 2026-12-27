// The tour of the house: one light on one thing at a time, and a few words. It only opens when asked for, and stops at any moment.
import { el, fr, icon, text } from './ui.mjs';
const T = fr ? {
  title: 'Visite de la maison', offer: 'Faire le tour de la maison', offerWhy: 'Une minute, et on peut passer', next: 'Suivant', back: 'Précédent', skip: 'Passer', end: 'C\'est parti', at: (i, n) => `Étape ${i} sur ${n}`,
  stops: { hello: ['Voici votre maison', 'Elle vit avec vous : l\'heure, la saison, et ce qui vous attend. Touchez une chose pour y entrer.'], post: ['La boîte aux lettres', 'Vos papiers sont là. Le drapeau se lève quand l\'un d\'eux demande quelque chose.'],
    kitchen: ['La cuisine', 'L\'agenda de la famille. La lumière est allumée quand il y a quelque chose aujourd\'hui.'], study: ['Le bureau', 'Ce qui a une date limite. Allumé : une échéance arrive dans la semaine.'], attic: ['Le grenier', 'Vos photos, gardées chez vous.'],
    door: ['La porte', 'Posez une question avec vos mots : la maison cherche dans vos papiers et montre où elle a trouvé.'], cat: ['Le chat', 'S\'il dort, plus rien n\'attend. Vous pouvez en faire autant.'], add: ['Ajouter un papier', 'Une photo suffit : la page est redressée, puis rangée.'],
    more: ['Tout le reste', 'Le budget, les réglages, la santé de la box. Cette visite aussi, pour la refaire.'] },
} : {
  title: 'Tour of the house', offer: 'Look around the house', offerWhy: 'One minute, and you can skip it', next: 'Next', back: 'Back', skip: 'Skip', end: 'Let\'s go', at: (i, n) => `Step ${i} of ${n}`,
  stops: { hello: ['Here is your house', 'It lives with you: the hour, the season, and what is waiting. Touch a thing to go in.'], post: ['The letter box', 'Your papers are here. The flag goes up when one of them asks for something.'],
    kitchen: ['The kitchen', 'The calendar of the family. The light is on when there is something today.'], study: ['The study', 'What has a deadline. Lit: one of them falls within the week.'], attic: ['The attic', 'Your photos, kept at home.'],
    door: ['The door', 'Ask a question in your own words: the house looks in your papers and shows where it found the answer.'], cat: ['The cat', 'Asleep, nothing is waiting any more. You can rest too.'], add: ['Add a paper', 'One photo is enough: the page is straightened, then filed.'],
    more: ['All the rest', 'The budget, the settings, the health of the box. This tour too, to take it again.'] },
};
export const title = T.title;
const inside = () => [el('span', { className: 'face spark' }, icon('spark')), el('span', { className: 'what' }, text('span', 'name', T.offer), text('span', 'why', T.offerWhy)), icon('go')];
export function offer(start) {
  const b = el('button', { type: 'button', className: 'thing' }, ...inside());
  b.addEventListener('click', start);
  return b;
}

const PLACE = { hello: '.scene', add: '#nav .add', more: '#nav a[href="#/more"]' };
/** What this house really has: a thing only drawn, or missing, is not a stop. */
const place = (k) => { const e = document.querySelector(PLACE[k] || `.scene .${k}`); return e && e.getAttribute('aria-hidden') !== 'true' && e.getBoundingClientRect().width ? e : null; };

/** On the first screen only. `door`: is there an assistant behind it? `done`: called when the tour is followed to its end. */
export function visit({ door, done }) {
  if (document.querySelector('.tour')) return;
  scrollTo(0, 0);
  const stops = Object.keys(T.stops).filter((k) => place(k) && (k !== 'door' || door));
  if (!stops.length) return;
  let i = 0;
  const light = el('div', { className: 'light' }), step = text('p', 'step', ''), name = text('h2', '', ''), why = text('p', '', ''), said = el('div', {}, name, why);
  const make = (className, f) => { const b = el('button', { type: 'button', className }); b.addEventListener('click', f); return b; };
  const back = make('quiet', () => go(-1)), next = make('primary', () => go(1)), skip = make('quiet skip', () => tour.close());
  const card = el('div', { className: 'card' }, el('div', { className: 'head' }, step, skip), said, el('div', { className: 'ways' }, back, next)), tour = el('dialog', { className: 'tour' }, light, card);
  tour.setAttribute('aria-label', T.title);
  said.setAttribute('aria-live', 'polite');
  back.textContent = T.back; skip.textContent = T.skip;
  const settle = () => {
    const e = place(stops[i]);
    if (!e) return;
    const r = e.getBoundingClientRect(), all = stops[i] === 'hello', m = all ? 0 : 8, gap = 16, edge = 12, sheet = document.querySelector('.under')?.getBoundingClientRect().top;
    const bottom = all && sheet > r.top + r.height / 2 ? Math.min(r.bottom, sheet) : r.bottom; // the list below covers the foot of the picture
    Object.assign(light.style, { left: `${r.left - m}px`, top: `${r.top - m}px`, width: `${r.width + 2 * m}px`, height: `${bottom - r.top + 2 * m}px` });
    // On the side where there is more room, and always whole on the screen: rather over the light than cut.
    const w = card.offsetWidth, h = card.offsetHeight, fit = (v, max) => Math.max(edge, Math.min(v, max - edge));
    card.style.left = `${fit(r.left + r.width / 2 - w / 2, innerWidth - w)}px`;
    card.style.top = `${fit(r.top > innerHeight - bottom ? r.top - gap - h : bottom + gap, innerHeight - h)}px`;
  };
  const show = () => {
    const last = i === stops.length - 1;
    [name.textContent, why.textContent] = T.stops[stops[i]];
    step.textContent = T.at(i + 1, stops.length);
    next.textContent = last ? T.end : T.next; back.hidden = !i; skip.hidden = last;
    settle();
  };
  function go(n) { if (i + n >= stops.length) { tour.close(); done?.(); return; } i = Math.max(0, i + n); show(); card.scrollTop = 0; next.focus({ preventScroll: true }); }
  // The thing in the light can be touched too: it goes on, as the button does.
  tour.addEventListener('click', (e) => { const r = light.getBoundingClientRect(); if ((e.target === tour || e.target === light) && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) go(1); });
  tour.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') go(1); else if (e.key === 'ArrowLeft' && i) go(-1); });
  const leave = () => tour.close();
  addEventListener('resize', settle); addEventListener('hashchange', leave);
  tour.addEventListener('close', () => { removeEventListener('resize', settle); removeEventListener('hashchange', leave); tour.remove(); });
  document.body.append(tour);
  tour.showModal(); show(); next.focus({ preventScroll: true });
}
