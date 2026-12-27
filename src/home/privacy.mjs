// The watch: is the house well kept, what is there to do, what the AI was shown this week, where it runs, which devices open this house.
import { healthGood, healthTodo } from './health.mjs';
import { button, day, daysTo, el, fr, icon, maker, picture, post, text } from './ui.mjs';
const T = fr ? {
  title: 'Vigie', fine: 'La maison est bien gardée', fineWhy: 'Rien à faire.', todo: (n) => (n > 1 ? `${n} choses à faire` : 'Une chose à faire'), well: 'Ce qui va bien', sleeping: (m) => `${m} ne sert plus`, sleepingWhy: (n) => `Pas ouvert depuis ${n} jours. S'il est perdu ou donné, coupez-lui l'accès.`, cut: 'Couper l\'accès', sure: 'Toucher encore pour couper', failed: 'Raté, réessayez', fresh: 'Relié depuis peu', check: 'Pas à vous ? Coupez-lui l\'accès.', week: 'L\'IA, ces 7 derniers jours', since: (d) => `L'IA, depuis le ${d}`, none: 'Elle n\'a rien regardé.', papers: (n) => (n > 1 ? 'papiers montrés' : 'papier montré'), times: (n) => (n > 1 ? `En ${n} consultations.` : 'En une consultation.'),
  kept: (n) => (n > 1 ? `${n} papiers confidentiels ne lui ont pas été montrés.` : 'Un papier confidentiel ne lui a pas été montré.'), broken: 'Une partie du journal est illisible ou mal datée : ces nombres peuvent être faux.', empty: 'Le journal est encore vide : impossible de dire ce que l\'IA a vu avant.', photos: (n) => (n > 1 ? `${n} photos lui ont été décrites (date, lieu), jamais montrées.` : 'Une photo lui a été décrite (date, lieu), jamais montrée.'), off: 'Aucun journal n\'est tenu : impossible de dire ce que l\'IA a vu.',
  address: (h) => `Adresse : ${h}`, demo: 'Démonstration', demoWhy: 'Ici les réponses sont préparées : aucune IA ne tourne.', where: 'L\'IA de cette appli', home: 'Chez vous', homeWhy: 'Vos questions et vos papiers ne sortent pas de la maison.', away: (h) => `Chez ${h}`, awayWhy: 'Il reçoit vos questions et les papiers utiles à la réponse, jamais ceux que vos règles gardent confidentiels.', noAi: 'Aucune IA dans l\'appli', noAiWhy: 'Une autre IA reliée à la box est comptée ci-dessus.',
  phones: 'Appareils reliés', me: 'Cet appareil', used: (d) => `Utilisé le ${d}`, of: (m) => `Appareil de ${m}`, wait: 'Chargement…', down: 'Indisponible pour le moment.',
} : {
  title: 'Watch', fine: 'The house is well kept', fineWhy: 'Nothing to do.', todo: (n) => (n > 1 ? `${n} things to do` : 'One thing to do'), well: 'What is well', sleeping: (m) => `${m} is no longer used`, sleepingWhy: (n) => `Not opened for ${n} days. If it is lost or given away, cut its access.`, cut: 'Cut its access', sure: 'Tap again to cut it', failed: 'That failed, try again', fresh: 'Connected lately', check: 'Not yours? Cut its access.', week: 'The AI, these last 7 days', since: (d) => `The AI, since ${d}`, none: 'It looked at nothing.', papers: (n) => (n > 1 ? 'papers shown' : 'paper shown'), times: (n) => (n > 1 ? `Over ${n} lookups.` : 'In one lookup.'),
  kept: (n) => (n > 1 ? `${n} confidential papers were not shown to it.` : 'One confidential paper was not shown to it.'), broken: 'Part of the log cannot be read or has a wrong date: these numbers may be off.', empty: 'The log is still empty: what the AI saw before cannot be told.', photos: (n) => (n > 1 ? `${n} photos were described to it (date, place), never shown.` : 'One photo was described to it (date, place), never shown.'), off: 'No log is kept: what the AI saw cannot be told.',
  address: (h) => `Address: ${h}`, demo: 'Demonstration', demoWhy: 'Answers are prepared here: no AI is running.', where: 'The AI of this app', home: 'At your home', homeWhy: 'Your questions and papers do not leave the house.', away: (h) => `At ${h}`, awayWhy: 'It receives your questions and the papers needed to answer, never those your rules keep confidential.', noAi: 'No AI in this app', noAiWhy: 'Another AI connected to the box is counted above.',
  phones: 'Connected devices', me: 'This device', used: (d) => `Used on ${d}`, of: (m) => `Device of ${m}`, wait: 'Loading…', down: 'Not available for now.',
};
export const title = T.title;
const date = (s) => day(s, { day: 'numeric', month: 'long' });
const panel = (name, why) => el('div', { className: 'panel' }, text('p', 'name', name), text('p', 'why', why));

/** Two taps, then the device opens nothing any more. */
function cut(p, again) {
  let armed = false;
  const b = button('second', async () => {
    if (!armed) { armed = true; say(T.sure); return; }
    b.disabled = true;
    try { if (!(await post('unpair', { id: p.id })).ok) throw new Error('refused'); again(); } catch { armed = false; b.disabled = false; say(T.failed); }
  }, T.cut);
  const say = (words) => { b.textContent = words; b.setAttribute('aria-label', `${words} : ${p.name}`); }; // what is read aloud follows what is shown
  say(T.cut);
  return b;
}
const SLEEP = 60; // days without being opened
function fill(box, d, x, again) {
  const a = x.ai, w = d.assistant, old = x.devices.filter((p) => p.id && -daysTo(d.today, p.used) >= SLEEP), good = healthGood(d.box);
  const todo = [...healthTodo(d.box).map((t) => el('div', { className: 'panel todo' }, text('p', 'name', t.name), text('p', 'why', t.why))),
    ...old.map((p) => el('div', { className: 'panel todo' }, text('p', 'name', T.sleeping(p.name)), text('p', 'why', T.sleepingWhy(-daysTo(d.today, p.used))), cut(p, again)))];
  const device = (p) => el('li', {}, el('div', { className: 'row' }, icon('phone'), el('span', { className: 'what' }, text('span', 'name', p.name), text('span', 'why', [p.me ? T.me : T.used(date(p.used)), p.member ? T.of(p.member) : ''].filter(Boolean).join(' · ')), !p.me && p.since && -daysTo(d.today, p.since) <= 2 ? text('span', 'why new', `${T.fresh}. ${T.check}`) : null)), p.id && !old.includes(p) ? el('details', {}, el('summary', {}, text('span', '', T.cut), icon('go')), cut(p, again)) : null);
  box.replaceChildren(
    el('section', { className: 'guard' }, el('div', { className: 'thing' }, el('span', { className: `face ${todo.length ? 'warn' : 'check'}` }, todo.length ? icon('warn') : picture('check')), el('span', { className: 'what' }, text('span', 'name', todo.length ? T.todo(todo.length) : T.fine), todo.length ? null : text('span', 'why', T.fineWhy))), ...todo,
      good.length ? el('details', { className: 'panel box' }, el('summary', { className: 'state' }, text('span', 'name', T.well), icon('go')), el('ul', { className: 'list' }, ...good.map((g) => el('li', {}, el('div', { className: 'row' }, icon('check'), el('span', { className: 'what' }, text('span', 'name', g.name), text('span', 'why', g.why))))))) : null),
    el('section', { className: 'total' }, text('h2', '', a?.since ? T.since(date(a.since)) : T.week), ...(!a ? [text('p', 'why', T.off)] : a.empty ? [text('p', 'why', T.empty)] : !a.times ? [text('p', 'why', T.none)]
      : [el('p', { className: 'sum' }, String(a.papers), text('small', '', ` ${T.papers(a.papers)}`)), text('p', 'why', T.times(a.times)), a.photos ? text('p', 'why', T.photos(a.photos)) : null, a.kept ? el('p', { className: 'kept' }, icon('lock'), text('span', '', T.kept(a.kept))) : null]), a?.doubt ? text('p', 'why', T.broken) : null),
    el('section', {}, text('h2', '', T.where), d.demo ? panel(T.demo, T.demoWhy) : w ? (w.local ? panel(T.home, T.homeWhy) : el('div', { className: 'panel' }, text('p', 'name', T.away(maker(w.host))), text('p', 'why', T.awayWhy), maker(w.host) !== w.host && w.host ? text('p', 'why address', T.address(w.host)) : null)) : panel(T.noAi, T.noAiWhy)),
    el('section', {}, text('h2', '', T.phones), el('ul', { className: 'list devices' }, ...x.devices.map(device))));
}
/** Asked each time the page opens: nothing is kept on the phone. */
export function privacyView(d) {
  const box = el('div', { className: 'months' }, text('p', 'empty', T.wait));
  const look = () => fetch('privacy').then(async (r) => { if (r.status === 401) return location.reload(); if (!r.ok) throw new Error(String(r.status)); fill(box, d, await r.json(), look); }).catch(() => box.replaceChildren(text('p', 'empty', T.down)));
  look();
  return [box];
}
