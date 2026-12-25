// Privacy, in plain words: what the AI was shown this week, where it runs, which phones open this house.
import { day, el, fr, icon, text } from './ui.mjs';
const T = fr ? {
  title: 'Vie privée', week: 'L\'IA, ces 7 derniers jours', since: (d) => `L'IA, depuis le ${d}`, none: 'Elle n\'a rien regardé.', papers: (n) => (n > 1 ? 'papiers montrés' : 'papier montré'), times: (n) => (n > 1 ? `En ${n} consultations.` : 'En une consultation.'),
  kept: (n) => (n > 1 ? `${n} papiers confidentiels ne lui ont pas été montrés.` : 'Un papier confidentiel ne lui a pas été montré.'), broken: 'Une partie du journal est illisible ou mal datée : ces nombres peuvent être faux.', empty: 'Le journal est encore vide : impossible de dire ce que l\'IA a vu avant.', photos: (n) => (n > 1 ? `${n} photos lui ont été décrites (date, lieu), jamais montrées.` : 'Une photo lui a été décrite (date, lieu), jamais montrée.'), off: 'Aucun journal n\'est tenu : impossible de dire ce que l\'IA a vu.',
  demo: 'Démonstration', demoWhy: 'Ici les réponses sont préparées : aucune IA ne tourne.', where: 'L\'IA de cette appli', home: 'Chez vous', homeWhy: 'Vos questions et vos papiers ne sortent pas de la maison.', away: (h) => `Chez ${h}`, awayWhy: 'Il reçoit vos questions et les papiers utiles à la réponse, jamais ceux que vos règles gardent confidentiels.', noAi: 'Aucune IA dans l\'appli', noAiWhy: 'Une autre IA reliée à la box est comptée ci-dessus.',
  phones: 'Appareils reliés', me: 'Cet appareil', used: (d) => `Utilisé le ${d}`, of: (m) => `Appareil de ${m}`, remove: 'Un appareil inconnu ? Sur la machine de la box : sudo box devices', wait: 'Chargement…', down: 'Indisponible pour le moment.',
} : {
  title: 'Privacy', week: 'The AI, these last 7 days', since: (d) => `The AI, since ${d}`, none: 'It looked at nothing.', papers: (n) => (n > 1 ? 'papers shown' : 'paper shown'), times: (n) => (n > 1 ? `Over ${n} lookups.` : 'In one lookup.'),
  kept: (n) => (n > 1 ? `${n} confidential papers were not shown to it.` : 'One confidential paper was not shown to it.'), broken: 'Part of the log cannot be read or has a wrong date: these numbers may be off.', empty: 'The log is still empty: what the AI saw before cannot be told.', photos: (n) => (n > 1 ? `${n} photos were described to it (date, place), never shown.` : 'One photo was described to it (date, place), never shown.'), off: 'No log is kept: what the AI saw cannot be told.',
  demo: 'Demonstration', demoWhy: 'Answers are prepared here: no AI is running.', where: 'The AI of this app', home: 'At your home', homeWhy: 'Your questions and papers do not leave the house.', away: (h) => `At ${h}`, awayWhy: 'It receives your questions and the papers needed to answer, never those your rules keep confidential.', noAi: 'No AI in this app', noAiWhy: 'Another AI connected to the box is counted above.',
  phones: 'Connected devices', me: 'This device', used: (d) => `Used on ${d}`, of: (m) => `Device of ${m}`, remove: 'A device you do not know? On the machine of the box: sudo box devices', wait: 'Loading…', down: 'Not available for now.',
};
export const title = T.title;
const date = (s) => day(s, { day: 'numeric', month: 'long' });
const panel = (name, why) => el('div', { className: 'panel' }, text('p', 'name', name), text('p', 'why', why));

function fill(box, d, x) {
  const a = x.ai, w = d.assistant;
  box.replaceChildren(
    el('section', { className: 'total' }, text('h2', '', a?.since ? T.since(date(a.since)) : T.week), ...(!a ? [text('p', 'why', T.off)] : a.empty ? [text('p', 'why', T.empty)] : !a.times ? [text('p', 'why', T.none)]
      : [el('p', { className: 'sum' }, String(a.papers), text('small', '', ` ${T.papers(a.papers)}`)), text('p', 'why', T.times(a.times)), a.photos ? text('p', 'why', T.photos(a.photos)) : null, a.kept ? el('p', { className: 'kept' }, icon('lock'), text('span', '', T.kept(a.kept))) : null]), a?.doubt ? text('p', 'why', T.broken) : null),
    el('section', {}, text('h2', '', T.where), d.demo ? panel(T.demo, T.demoWhy) : w ? (w.local ? panel(T.home, T.homeWhy) : panel(T.away(w.host || '?'), T.awayWhy)) : panel(T.noAi, T.noAiWhy)),
    el('section', {}, text('h2', '', T.phones), el('ul', { className: 'list' }, ...x.devices.map((p) => el('li', {}, el('div', { className: 'row' }, icon('phone'), el('span', { className: 'what' }, text('span', 'name', p.name), text('span', 'why', [p.me ? T.me : T.used(date(p.used)), p.member ? T.of(p.member) : ''].filter(Boolean).join(' · '))))))), text('p', 'soft small', T.remove)));
}
/** Asked each time the page opens: nothing is kept on the phone. */
export function privacyView(d) {
  const box = el('div', { className: 'months' }, text('p', 'empty', T.wait));
  fetch('privacy').then(async (r) => { if (r.status === 401) return location.reload(); if (!r.ok) throw new Error(String(r.status)); fill(box, d, await r.json()); }).catch(() => box.replaceChildren(text('p', 'empty', T.down)));
  return [box];
}
