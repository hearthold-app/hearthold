// « Is my box well? »: one line when all is well, the rest on a tap. Otherwise what to do, said only when the box is sure of it.
import { day, el, fr, icon, text } from './ui.mjs';
const T = fr ? {
  title: 'Ma box', ok: (d) => (d ? `Tout va bien, sauvegardé ${d}` : 'Tout va bien, première sauvegarde à venir'), bad: 'À regarder', never: 'Pas encore vérifiée', neverWhy: 'La box fait le point tous les quarts d\'heure.',
  old: (h) => (h < 48 ? `La box n'a pas fait le point depuis ${h} heure${h > 1 ? 's' : ''}.` : `La box n'a pas fait le point depuis ${Math.round(h / 24)} jours.`), restart: 'Redémarrez-la.', moved: 'La box a changé d\'adresse chez vous : certains appareils ne la trouvent plus. Dans les réglages de votre box Internet, réservez-lui l\'ancienne.', other: 'La box signale un problème.',
  today: 'aujourd\'hui', yesterday: 'hier', on: (d) => `le ${d}`, see: 'À voir',
  backup: 'Sauvegarde', none: 'Aucune : une panne du disque effacerait tout. Branchez un second disque sur la box, puis réglez la sauvegarde.', waiting: 'En pause : terminez la restauration commencée sur la box.', unplugged: (d) => `${d ? `Dernière faite ${d}. ` : ''}Rebranchez le disque de sauvegarde.`, late: (d) => (d ? `Arrêtée. La dernière a été faite ${d}.` : 'Aucune n\'a encore réussi.'), unchecked: (d) => `La dernière a été faite ${d}, mais elle n'a pas pu être vérifiée.`, saved: (d) => `Dernière faite ${d}.`, first: 'Prête. La première n\'est pas encore faite.',
  update: 'Mises à jour', auto: (d) => (d ? `Automatiques. Dernière recherche ${d}.` : 'Automatiques.'), manual: 'À lancer soi-même.', failed: 'La dernière n\'a pas marché.', offline: 'La box n\'atteint plus Internet pour les chercher. Vérifiez votre connexion.',
  disk: 'Place libre', room: (f, t) => `${f} Go sur ${t} Go.`, full: (f) => (f === undefined ? 'Presque plus de place. Supprimez ce qui ne sert plus.' : `Presque plus de place : ${f} Go. Supprimez ce qui ne sert plus.`), gone: 'Le disque de vos données ne répond pas. Rebranchez-le, puis redémarrez la box.', unknown: 'Impossible à vérifier.',
  apps: 'Applications', running: 'Toutes marchent.', down: (l) => `En panne : ${l}.`,
  names: { papers: 'papiers', calendars: 'agendas', budget: 'budget', subscriptions: 'abonnements', passwords: 'mots de passe', photos: 'photos', filter: 'filtre à publicités', away: 'accès hors de la maison', door: 'accès aux applications', hearthold: 'Hearthold', other: 'une autre application' },
} : {
  title: 'My box', ok: (d) => (d ? `All is well, backed up ${d}` : 'All is well, first backup to come'), bad: 'Needs a look', never: 'Not checked yet', neverWhy: 'The box checks itself every 15 minutes.',
  old: (h) => (h < 48 ? `The box has not checked itself for ${h} hour${h > 1 ? 's' : ''}.` : `The box has not checked itself for ${Math.round(h / 24)} days.`), restart: 'Restart it.', moved: 'The box has a new address at home: some devices no longer find it. In the settings of your router, reserve the former one for it.', other: 'The box reports a problem.',
  today: 'today', yesterday: 'yesterday', on: (d) => `on ${d}`, see: 'Look',
  backup: 'Backup', none: 'None: if the disk fails, all is lost. Plug a second disk into the box, then set up the backup.', waiting: 'Paused: finish the restoration begun on the box.', unplugged: (d) => `${d ? `Last one made ${d}. ` : ''}Plug the backup disk back in.`, late: (d) => (d ? `Stopped. The last one was made ${d}.` : 'None has worked yet.'), unchecked: (d) => `The last one was made ${d}, but it could not be checked.`, saved: (d) => `Last one made ${d}.`, first: 'Ready. The first one is still to come.',
  update: 'Updates', auto: (d) => (d ? `Automatic. Last looked for ${d}.` : 'Automatic.'), manual: 'To be started by hand.', failed: 'The last one did not work.', offline: 'The box no longer reaches the Internet to look for them. Check your connection.',
  disk: 'Free space', room: (f, t) => `${f} GB of ${t} GB.`, full: (f) => (f === undefined ? 'Almost no space left. Delete what is no longer needed.' : `Almost no space left: ${f} GB. Delete what is no longer needed.`), gone: 'The disk of your data does not answer. Plug it back in, then restart the box.', unknown: 'Could not be checked.',
  apps: 'Applications', running: 'All are working.', down: (l) => `Not working: ${l}.`,
  names: { papers: 'papers', calendars: 'calendars', budget: 'budget', subscriptions: 'subscriptions', passwords: 'passwords', photos: 'photos', filter: 'ad filter', away: 'access from outside', door: 'access to the applications', hearthold: 'Hearthold', other: 'another application' },
};
const local = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function when(seconds) {
  if (!seconds) return '';
  const k = local(new Date(seconds * 1000)), now = new Date(), before = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  return k === local(now) ? T.today : k === local(before) ? T.yesterday : T.on(day(k, { day: 'numeric', month: 'long' }));
}

export function healthSection(h) {
  const mark = (good) => el('span', { className: 'mark' }, icon(good ? 'check' : 'warn'));
  const bad = (title, why) => el('div', { className: 'state late' }, mark(false), el('div', {}, text('p', 'name', title), ...why.filter(Boolean).map((w) => text('p', 'why', w))));
  if (!h) return el('section', {}, text('h2', '', T.title), el('div', { className: 'panel' }, bad(T.never, [T.neverWhy])));
  const b = h.backup, u = h.update, d = h.disk, a = h.apps, last = when(b.last);
  const row = (good, name, why) => el('li', { className: good ? '' : 'late' }, el('div', { className: 'row' }, el('span', { className: 'what' }, text('span', 'name', name), text('span', 'why', why)), good ? null : text('span', 'tag', T.see)));
  const rows = el('ul', { className: 'list' },
    row(['ok', 'first'].includes(b.state), T.backup, { none: T.none, waiting: T.waiting, unplugged: T.unplugged(last), late: T.late(last), unchecked: T.unchecked(last), ok: T.saved(last), first: T.first }[b.state]),
    row(['auto', 'manual'].includes(u.state), T.update, { auto: T.auto(when(u.last)), manual: T.manual, failed: T.failed, offline: T.offline }[u.state]),
    row(d.state === 'ok', T.disk, { ok: T.room(d.free_gb, d.total_gb), full: T.full(d.free_gb), gone: T.gone, unknown: T.unknown }[d.state]),
    row(a.state === 'ok', T.apps, { ok: T.running, down: T.down(a.down.map((k) => T.names[k] || T.names.other).join(', ')), unknown: T.unknown }[a.state]));
  if (h.ok) return el('details', { className: 'panel box' }, el('summary', { className: 'state' }, mark(true), text('span', 'name', T.ok(last))), rows);
  return el('section', {}, text('h2', '', T.title), el('div', { className: 'panel box' }, bad(T.bad, [h.old_hours && `${T.old(h.old_hours)} ${T.restart}`, h.moved && T.moved, h.other && T.other]), rows));
}
