// « Moving in »: bring what is at Google or Apple. Where to ask for the export, the file, a look, « Add », then what really arrived.
import { day, el, fr, icon, text } from './ui.mjs';
const G = 'https://takeout.google.com', A = 'https://privacy.apple.com';
const T = fr ? {
  title: 'Emménager', open: 'Emménager : apporter ses agendas et ses contacts', soon: 'Plus tard : photos, papiers, mots de passe, abonnements.', what: 'Agendas et contacts', from: 'D\'où venez-vous ?', back: 'Revenir au choix',
  only: 'La box ne se connecte pas à votre compte : vous téléchargez votre export, elle le range. Elle ajoute seulement, et ne supprime rien, ni ici ni là-bas.',
  who: { google: 'Google', apple: 'Apple', other: 'Un autre service' },
  steps: {
    google: ['Ouvrez Google Takeout et connectez-vous.', 'Touchez « Tout désélectionner », puis cochez seulement Agenda et Contacts (format vCard).', 'Choisissez .zip, pas .tgz, puis créez l\'export.', 'Google vous écrit quand il est prêt, parfois plusieurs heures après. Téléchargez-le : le lien expire au bout d\'environ 7 jours.', 'Revenez ici et choisissez le fichier, sans l\'ouvrir.'],
    apple: ['Ouvrez le site d\'Apple sur la confidentialité et connectez-vous.', 'Demandez une copie de vos données : seulement les contacts et les calendriers.', 'Apple vous écrit quand elle est prête, parfois plusieurs jours après. Téléchargez-la.', 'Revenez ici et choisissez le fichier.', 'Plus rapide avec un ordinateur : sur iCloud.com, exportez les contacts en vCard ; sur un Mac, l\'application Calendrier exporte chaque agenda.'],
    other: ['Dans les réglages de votre agenda ou de vos contacts, cherchez « Exporter ».', 'Il faut un fichier .ics pour un agenda, .vcf pour des contacts, ou un .zip qui les contient.', 'Revenez ici et choisissez le fichier.'],
  },
  go: { google: 'Ouvrir Google Takeout', apple: 'Ouvrir le site d\'Apple' }, choose: 'Choisir le fichier', sending: (p) => `Envoi à la box… ${p} %`, reading: 'La box lit le fichier…', keep: 'Gardez cette page ouverte pendant l\'envoi.',
  found: 'Ce que contient votre fichier', cal: (n) => `Agenda « ${n} »`, contacts: 'Contacts', fresh: (n) => `${n} à ajouter`, there: (n) => `${n} déjà là`, span: (a, b) => `de ${a} à ${b}`, where: 'Chaque agenda arrive à part, sous son nom. Tout le foyer verra ces agendas et ces contacts.',
  add: (n) => `Ajouter (${n})`, all: 'Tout est déjà sur la box : rien à ajouter.', another: 'Choisir un autre fichier', adding: 'Ajout en cours', of: (a, b) => `${a} sur ${b}`, leave: 'Vous pouvez fermer cette page : la box continue. Revenez voir le bilan.',
  stopped: 'L\'ajout s\'est arrêté en route', stoppedWhy: 'Ce qui est arrivé est gardé. Reprendre continue là où il s\'est arrêté, sans doublon.', resume: 'Reprendre',
  done: 'Tout est arrivé', some: (n) => (n > 1 ? `${n} éléments ne sont pas arrivés` : 'Un élément n\'est pas arrivé'), arrived: (a, b) => `${a} sur ${b} sur la box`, more: (n) => `et ${n} de plus`, unnamed: 'Sans titre', keepThere: (n) => (n > 1 ? 'Gardez-les chez l\'ancien service.' : 'Gardez-le chez l\'ancien service.'), unreadable: 'Cet agenda ne peut pas être lu : un événement ajouté avant l\'en empêche.',
  next: 'Et maintenant', after: ['Vérifiez sur un téléphone : la semaine prochaine, un anniversaire, un contact.', 'Coupez la synchronisation de l\'ancien compte sur les téléphones, sinon tout s\'affiche en double.', 'Gardez le fichier d\'export. Attendez quelques semaines avant de supprimer quoi que ce soit là-bas.'],
  busy: 'Un autre appareil du foyer est en train d\'emménager. Réessayez dans quelques minutes.', gone: 'La box a oublié ce fichier. Choisissez-le de nouveau : rien n\'arrivera en double.', cut: 'L\'envoi a été coupé. Réessayez, près du Wi-Fi.', down: 'La box n\'a pas pu le lire pour le moment. Réessayez dans quelques minutes.', large: 'Ce fichier est trop gros (60 Mo au plus). Demandez un export avec seulement les agendas et les contacts.', nothing: 'Aucun événement ni contact dans ce fichier.',
  notes: { 'archive-too-large': 'large', 'content-too-large': 'large', nothing: 'nothing', tgz: 'Les fichiers .tgz ne sont pas lus : redemandez l\'export en .zip.', 'archive-unreadable': 'Ce fichier .zip est abîmé. Téléchargez-le de nouveau.', 'too-many': (v) => `Plus de ${v} événements et contacts : rien n'a été lu.`,
    'damaged-file': (v) => `Pas lu, abîmé : ${v}`, 'inner-archives': (v) => `${v} archive(s) dans celle-ci, pas ouvertes : sortez-les, puis donnez-les une par une.`, 'left-aside': (v) => `Laissé de côté, ni agenda ni contacts : ${v}`, 'not-an-export': (v) => `Pas lu, ni agenda ni contacts : ${v}`, 'empty-file': (v) => `Vide : ${v}`, twice: (v) => `En plusieurs exemplaires, gardés une fois : ${v}`,
    broken: (v) => `Pas lus, abîmés ou trop gros : ${v}`, busy: (v) => `Laissés de côté, plages « occupé » sans événement : ${v}`, 'photo-links': (v) => `${v} contact(s) dont la photo reste chez l'ancien service : elle peut disparaître avec le compte.` },
} : {
  title: 'Moving in', open: 'Moving in: bring your calendars and contacts', soon: 'Later: photos, papers, passwords, subscriptions.', what: 'Calendars and contacts', from: 'Where do you come from?', back: 'Back to the choice',
  only: 'The box does not connect to your account: you download your export, it puts it away. It only adds, and deletes nothing, here or there.',
  who: { google: 'Google', apple: 'Apple', other: 'Another service' },
  steps: {
    google: ['Open Google Takeout and sign in.', 'Tap "Deselect all", then tick only Calendar and Contacts (vCard format).', 'Choose .zip, not .tgz, then create the export.', 'Google writes to you when it is ready, sometimes hours later. Download it: the link expires after about 7 days.', 'Come back here and choose the file, without opening it.'],
    apple: ['Open the privacy site of Apple and sign in.', 'Ask for a copy of your data: only contacts and calendars.', 'Apple writes to you when it is ready, sometimes days later. Download it.', 'Come back here and choose the file.', 'Faster with a computer: on iCloud.com, export the contacts as vCard; on a Mac, the Calendar application exports each calendar.'],
    other: ['In the settings of your calendar or contacts, look for "Export".', 'It takes an .ics file for a calendar, .vcf for contacts, or a .zip that holds them.', 'Come back here and choose the file.'],
  },
  go: { google: 'Open Google Takeout', apple: 'Open the site of Apple' }, choose: 'Choose the file', sending: (p) => `Sending to the box… ${p}%`, reading: 'The box is reading the file…', keep: 'Keep this page open while it is sent.',
  found: 'What your file holds', cal: (n) => `Calendar "${n}"`, contacts: 'Contacts', fresh: (n) => `${n} to add`, there: (n) => `${n} already there`, span: (a, b) => `from ${a} to ${b}`, where: 'Each calendar arrives apart, under its name. The whole household will see these calendars and contacts.',
  add: (n) => `Add (${n})`, all: 'All of it is already on the box: nothing to add.', another: 'Choose another file', adding: 'Adding', of: (a, b) => `${a} of ${b}`, leave: 'You can close this page: the box goes on. Come back for the result.',
  stopped: 'It stopped on the way', stoppedWhy: 'What arrived is kept. Going on starts from there, and nothing arrives twice.', resume: 'Go on',
  done: 'All of it arrived', some: (n) => (n > 1 ? `${n} items did not arrive` : 'One item did not arrive'), arrived: (a, b) => `${a} of ${b} on the box`, more: (n) => `and ${n} more`, unnamed: 'Without a title', keepThere: (n) => (n > 1 ? 'Keep them at the former service.' : 'Keep it at the former service.'), unreadable: 'This calendar cannot be read: an event added earlier prevents it.',
  next: 'And now', after: ['Check on a phone: next week, a birthday, a contact.', 'Turn off the synchronisation of the former account on the phones, otherwise everything shows twice.', 'Keep the export file. Wait a few weeks before you delete anything there.'],
  busy: 'Another device of the household is moving in. Try again in a few minutes.', gone: 'The box has forgotten this file. Choose it again: nothing will arrive twice.', cut: 'The sending was cut. Try again, close to the Wi-Fi.', down: 'The box could not read it for now. Try again in a few minutes.', large: 'This file is too large (60 MB at most). Ask for an export with only calendars and contacts.', nothing: 'No event and no contact in this file.',
  notes: { 'archive-too-large': 'large', 'content-too-large': 'large', nothing: 'nothing', tgz: '.tgz files are not read: ask for the export again as .zip.', 'archive-unreadable': 'This .zip file is damaged. Download it again.', 'too-many': (v) => `More than ${v} events and contacts: nothing was read.`,
    'damaged-file': (v) => `Not read, damaged: ${v}`, 'inner-archives': (v) => `${v} archive(s) inside this one, not opened: extract them, then give them one by one.`, 'left-aside': (v) => `Left aside, neither calendar nor contacts: ${v}`, 'not-an-export': (v) => `Not read, neither calendar nor contacts: ${v}`, 'empty-file': (v) => `Empty: ${v}`, twice: (v) => `Several times in the file, kept once: ${v}`,
    broken: (v) => `Not read, damaged or too large: ${v}`, busy: (v) => `Left aside, busy times without an event: ${v}`, 'photo-links': (v) => `${v} contact(s) whose photo stays at the former service: it may disappear with that account.` },
};
export const title = T.title;
const LINKS = { google: G, apple: A };
const inWords = ({ code, value }) => { const n = T.notes[code]; return typeof n === 'function' ? n(value) : T[n] || n || T.down; };
const date = (d) => day(`${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`, { month: 'long', year: 'numeric' });
const label = (p) => (p.kind === 'contacts' ? T.contacts : T.cal(p.name));
const press = (className, words, run) => { const b = el('button', { type: 'button', className, textContent: words }); b.addEventListener('click', run); return b; };
const post = async (name, id) => { const r = await fetch(`moving/${name}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) }); if (r.status === 401) location.reload(); return r; };

/** In the House tab. */
export const movingLink = () => el('section', {}, el('div', { className: 'panel link' }, el('a', { className: 'row', href: '#/moving' }, icon('home'), text('span', 'name', T.open), icon('go'))));

let box = null, from = null, timer = null, sending = false;
export function movingView() {
  box ||= el('div', { className: 'moving' });
  if (!sending) look();
  return [box];
}
export function forget() { clearTimeout(timer); box = from = null; sending = false; }

const show = (...kids) => { if (!box) return; const said = box.contains(document.activeElement); box.replaceChildren(...kids.flat().filter(Boolean)); if (said) { const h = box.querySelector('h2'); if (h) { h.tabIndex = -1; h.focus(); } } }; // the button that was pressed is gone: a screen reader goes on from the title
const problem = (words) => { const p = words ? text('p', 'bad', words) : null; p?.setAttribute('role', 'alert'); return p; };

/** Asks the box where it stands: it may have worked on without this page. */
async function look(words = null) {
  clearTimeout(timer);
  let j;
  try { const r = await fetch('moving'); if (r.status === 401) return location.reload(); j = await r.json(); } catch { timer = setTimeout(look, 5000); return; }
  if (sending) return;
  if (j.state === 'look') found(j);
  else if (j.state === 'adding') { adding(j); if (location.hash === '#/moving') timer = setTimeout(look, 1000); }
  else if (j.state === 'stopped') show(section(T.stopped, text('p', 'why', T.stoppedWhy), press('primary', T.resume, () => add(j.id)), another(j.id)));
  else if (j.state === 'done') report(j);
  else if (j.state === 'busy' || j.state === 'reading') { show(section(T.what, text('p', 'why', j.state === 'busy' ? T.busy : T.reading))); if (location.hash === '#/moving') timer = setTimeout(look, 5000); }
  else start(words);
}
const section = (name, ...kids) => el('section', {}, text('h2', '', name), ...kids);
const another = (id) => press('quiet', T.another, async () => { try { await post('drop', id); } catch { /* the next file takes its place */ } look(); });

function start(words = null) {
  if (!from) return show(problem(words), text('p', 'why', T.only), section(T.from, el('div', { className: 'choices' }, ...Object.entries(T.who).map(([k, name]) => press('second', name, () => { from = k; start(); })))), text('p', 'soft small', T.soon));
  const input = el('input', { type: 'file', id: 'export', hidden: true }); // no « accept »: some phones then hide .ics and .vcf
  input.addEventListener('change', () => { if (input.files[0]) send(input.files[0]); });
  show(section(`${T.who[from]} : ${T.what.toLowerCase()}`.replace(' : ', fr ? ' : ' : ': '), el('ol', { className: 'steps' }, ...T.steps[from].map((s) => text('li', '', s))),
    LINKS[from] ? el('a', { className: 'second', href: LINKS[from], target: '_blank', rel: 'noopener noreferrer', textContent: T.go[from] }) : null, problem(words), input, press('primary', T.choose, () => input.click()), press('quiet', T.back, () => { from = null; start(); })));
}

function send(file) {
  if (file.size > 60 * (1 << 20)) return start(T.large);
  sending = true;
  const bar = el('progress', { max: 100, value: 0 }), said = text('p', 'why', T.sending(0));
  bar.setAttribute('aria-label', T.what); said.setAttribute('role', 'status');
  show(section(file.name, bar, said, text('p', 'soft small', T.keep)));
  const x = new XMLHttpRequest(); // « fetch » does not say how much has left
  x.open('POST', 'moving?subject=calendars'); x.setRequestHeader('Content-Type', 'application/octet-stream'); x.setRequestHeader('X-File-Name', encodeURIComponent(file.name));
  x.upload.onprogress = (e) => { if (e.lengthComputable) { const p = Math.floor((e.loaded / e.total) * 100); bar.value = p; if (p < 100) said.textContent = T.sending(p); } };
  x.upload.onload = () => { bar.removeAttribute('value'); said.textContent = T.reading; };
  x.onerror = () => { sending = false; look(T.cut); };
  x.onload = () => {
    sending = false;
    if (x.status === 401) return location.reload();
    let j = {}; try { j = JSON.parse(x.responseText); } catch { /* said below */ }
    if (x.status === 200) return found(j);
    if (x.status === 422) return start([inWords(j), ...(j.notes || []).map(inWords)].join(' '));
    start({ 413: T.large, 409: T.busy, 400: T.cut }[x.status] || T.down);
  };
  x.send(file);
}

const notes = (r) => (r.notes?.length ? el('ul', { className: 'notes' }, ...r.notes.map((n) => text('li', '', inWords(n)))) : null);
function found(j) {
  const l = j.look, rows = l.parts.map((p) => el('li', {}, el('div', { className: 'row' }, el('span', { className: 'what' }, text('span', 'name', label(p)), text('span', 'why', [p.fresh ? T.fresh(p.fresh) : '', p.total > p.fresh ? T.there(p.total - p.fresh) : '', p.from ? T.span(date(p.from), date(p.to)) : ''].filter(Boolean).join(', '))))));
  show(section(T.found, el('ul', { className: 'list' }, ...rows), notes(l), text('p', 'why', l.fresh ? T.where : T.all), l.fresh ? press('primary', T.add(l.fresh), (e) => { e.target.disabled = true; add(j.id); }) : null, another(j.id)));
}
async function add(id) {
  let r;
  try { r = await post('add', id); } catch { return look(); }
  if (r.status === 410) return start(T.gone);
  look();
}
function adding(j) {
  const { done, of } = j.progress, bar = box?.querySelector('progress.adding');
  if (bar) { bar.value = done; box.querySelector('.count').textContent = T.of(done, of); return; } // the same page, not read again from the top each second
  const p = el('progress', { className: 'adding', max: Math.max(of, 1), value: done }); p.setAttribute('aria-label', T.adding);
  show(section(T.adding, p, text('p', 'count', T.of(done, of)), text('p', 'soft small', T.leave)));
}
function report(j) {
  const r = j.report, ok = !r.missing;
  const rows = r.parts.map((p) => el('li', { className: p.lost || p.unreadable ? 'late' : '' }, el('div', { className: 'row' }, el('span', { className: 'what' }, text('span', 'name', label(p)), text('span', 'why', T.arrived(p.arrived, p.total)),
    p.unreadable ? text('span', 'why', T.unreadable) : null, ...(p.missing || []).map((m) => text('span', 'why', [m.title || T.unnamed, m.date && date(m.date)].filter(Boolean).join(', '))), p.lost > (p.missing || []).length ? text('span', 'why', T.more(p.lost - p.missing.length)) : null))));
  show(section(ok ? T.done : T.some(r.missing), el('ul', { className: 'list' }, ...rows), ok ? null : text('p', 'why', T.keepThere(r.missing)), notes(r)), section(T.next, el('ol', { className: 'steps' }, ...T.after.map((t) => text('li', '', t))), another(j.id)));
}
