// The first steps, as long as the house is empty: start from nothing, or bring what one has. Both are worth the same, and the second can wait.
import { el, fr, icon, text } from './ui.mjs';
const T = fr ? {
  title: 'Premiers pas', hello: 'La maison est prête. Par où commencer ?', zero: 'Commencer de zéro', zeroWhy: 'Rien à importer', bring: 'Emmener mes données', bringWhy: 'Depuis Google, Apple ou ailleurs',
  lead: 'Choisissez une chose, une seule. Le reste viendra quand vous en aurez besoin.', later: 'Des données ailleurs ? Vous pourrez les emmener n\'importe quand, dans Maison.', ready: 'Tout est branché. Ce que vous ajouterez dans vos applications apparaîtra ici.',
  first: { paper: ['Photographier un premier papier', 'Une facture ou un contrat : il est rangé, et vous le retrouvez en cherchant un mot.'], calendar: ['Noter un premier rendez-vous', 'Il s\'affiche sur l\'accueil le moment venu.'], repeat: ['Ajouter un abonnement', 'Vous voyez ce qui part chaque mois, et vous êtes prévenu avant.'],
    key: ['Mettre un premier mot de passe au coffre', 'Un seul à retenir, le coffre garde les autres.'], photo: ['Garder vos photos ici', 'Elles restent chez vous.'] },
} : {
  title: 'First steps', hello: 'The house is ready. Where to begin?', zero: 'Start from nothing', zeroWhy: 'Nothing to import', bring: 'Bring my data', bringWhy: 'From Google, Apple or elsewhere',
  lead: 'Choose one thing, only one. The rest will come when you need it.', later: 'Data elsewhere? You can bring it at any time, from House.', ready: 'All is connected. What you add in your applications will show here.',
  first: { paper: ['Photograph a first paper', 'A bill or a contract: it is filed, and you find it again by searching a word.'], calendar: ['Write down a first appointment', 'It shows on the first screen when its time comes.'], repeat: ['Add a subscription', 'You see what leaves each month, and you are told before.'],
    key: ['Put a first password in the vault', 'One to remember, the vault keeps the others.'], photo: ['Keep your photos here', 'They stay at home.'] },
};
export const title = T.title;

/** On the first screen: two ways in, side by side. Without anything to bring from this phone, only the first. */
export function startHome(d) {
  const way = (name, label, why, href) => el('a', { href, className: 'choice' }, icon(name), el('span', { className: 'what' }, text('span', 'name', label), text('span', 'why', why)));
  return el('section', { className: 'start' }, text('h2', '', T.hello), el('div', { className: 'choices' }, way('spark', T.zero, T.zeroWhy, '#/start'), d.moving ? way('home', T.bring, T.bringWhy, '#/moving') : null));
}

/** What can be done first, among what this house has. `kindOf` names the kind of an application from its link; `add` opens the camera and the files. */
export function startView(d, { kindOf, add }) {
  const inside = (kind, out) => [el('span', { className: `face ${kind}` }, icon(kind)), el('span', { className: 'what' }, text('span', 'name', T.first[kind][0]), text('span', 'why', T.first[kind][1])), icon(out ? 'link' : 'go')], steps = [];
  if (d.deposit) { const b = el('button', { type: 'button', className: 'thing' }, ...inside('paper')); b.addEventListener('click', add); steps.push(b); }
  for (const kind of ['calendar', 'repeat', 'key', 'photo']) { const l = d.links.find((x) => kindOf(x.name) === kind && /^https?:\/\//.test(x.url || '')); if (l) steps.push(el('a', { href: l.url, target: '_blank', rel: 'noopener noreferrer', className: 'thing' }, ...inside(kind, true))); }
  return [text('p', 'soft', steps.length ? T.lead : T.ready), el('div', { className: 'start' }, ...steps), d.moving ? el('a', { href: '#/moving', className: 'quiet wide' }, T.later) : null];
}
