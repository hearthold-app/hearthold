// The household's screen: four tabs drawn from one answer of the box (« data »). Nothing is kept on the phone.
import { capital, day, daysTo, el, fr, icon, inApp, money, picture, plus, text } from './ui.mjs';
document.documentElement.lang = fr ? 'fr' : 'en';
const ua = navigator.userAgent, apple = /iPhone|iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
document.documentElement.dataset.os = apple ? 'apple' : /Android/.test(ua) ? 'android' : 'other';
const T = fr ? {
  tabs: { home: 'Accueil', week: 'Agenda', due: 'Échéances', more: 'Maison' }, nav: 'Écrans', add: 'Ajouter un papier', today: "Aujourd'hui", tomorrow: 'Demain',
  next: 'Prochaine échéance', inDays: (n) => ['jour', 'jours'][+(n > 1)], calm: 'Rien à l\'horizon', calmWhy: 'Aucune échéance dans les 30 jours.', month: 'Les 30 jours à venir', lateN: (n) => `${n} en retard`, see: 'Voir', at: { kitchen: 'Dans la cuisine', study: 'Au bureau', attic: 'Au grenier', door: 'À la porte', post: 'Dans la boîte aux lettres', cat: 'Le chat veille' }, quiet: 'La maison est tranquille', saved: 'Rien n\'attend, et tout est sauvegardé.', rest: 'Rien n\'attend aujourd\'hui.',
  free: 'Rien de prévu aujourd\'hui.', nothing: 'Rien de prévu ces 7 prochains jours.', tasks: 'À faire', late: 'En retard', soon: 'Dans les 7 jours', later: 'Plus tard', none: 'Aucune échéance dans les 30 jours.', pay: 'À payer d\'ici 30 jours', payments: (n) => `${n} paiement${n > 1 ? 's' : ''} d'abonnement`,
  when: (n, d) => (n < -1 ? `En retard de ${-n} jours` : n === -1 ? 'En retard d\'un jour' : n === 0 ? 'Aujourd\'hui' : n === 1 ? 'Demain' : n <= 7 ? `Dans ${n} jours` : `Le ${day(d, { day: 'numeric', month: 'long' })}`), others: (n) => (n > 1 ? `Et ${n} autres` : 'Et une autre'), boxIll: 'La box a besoin d\'un coup d\'œil',
  papers: 'Papiers', photos: 'Photos', ask: 'Demander', roomPapers: 'Tout est rangé ici', roomPhotos: 'Vos souvenirs', roomSubs: 'Ce qui revient chaque mois', roomPays: (m) => `${m} d'ici 30 jours`, roomBudget: 'Vos comptes', roomKeys: 'Le coffre du foyer', roomAsk: 'Une question ? La maison répond', roomMoving: 'Apporter agendas et contacts', roomPrivacy: 'Ce que l\'IA a vu',
  secret: 'Papier confidentiel', busy: 'Occupé', all: 'Journée', end: 'Fin d\'abonnement', payment: 'Abonnement', budget: 'Budget du mois', spent: 'dépensés', received: (m) => `sur ${m} reçus`, over: 'Budgets dépassés', asof: 'Chiffres au', links: 'Applications', device: 'Cet appareil',
  down: 'Indisponible pour le moment.', away: 'La box est injoignable', offline: 'Rien n\'est perdu : tout est resté sur la box.', checks: ['Cet appareil est-il sur le Wi-Fi de la maison ?', 'La box est-elle allumée ? Après une coupure, laissez-lui quelques minutes.'], retry: 'Réessayer',
  pair: 'Bienvenue à la maison', how: 'Tapez le code affiché par la box pour relier cet appareil.', keep: 'Pour garder Hearthold comme une appli, ajoutez d\'abord cette page à votre écran d\'accueil (menu du navigateur), puis ouvrez-la.', code: 'Code', go: 'Relier cet appareil', other: 'Scanner le QR code d\'une box',
  bad: 'Code refusé : il ne sert qu\'une fois et pendant 5 minutes. Demandez-en un nouveau sur la box.', leave: 'Ne plus relier cet appareil', sure: 'Toucher encore pour confirmer', demo: 'Démonstration : ce foyer est inventé.', close: 'Fermer',
} : {
  tabs: { home: 'Home', week: 'Calendar', due: 'Deadlines', more: 'House' }, nav: 'Screens', add: 'Add a paper', today: 'Today', tomorrow: 'Tomorrow',
  next: 'Next deadline', inDays: (n) => ['day', 'days'][+(n > 1)], calm: 'Nothing ahead', calmWhy: 'No deadline in the next 30 days.', month: 'The next 30 days', lateN: (n) => `${n} late`, see: 'See', at: { kitchen: 'In the kitchen', study: 'In the study', attic: 'In the attic', door: 'At the door', post: 'In the letter box', cat: 'The cat keeps watch' }, quiet: 'The house is quiet', saved: 'Nothing is waiting, and all is backed up.', rest: 'Nothing is waiting today.',
  free: 'Nothing planned today.', nothing: 'Nothing planned in the next 7 days.', tasks: 'To do', late: 'Late', soon: 'Within 7 days', later: 'Later', none: 'No deadline in the next 30 days.', pay: 'To pay within 30 days', payments: (n) => `${n} subscription payment${n > 1 ? 's' : ''}`,
  when: (n, d) => (n < -1 ? `${-n} days late` : n === -1 ? 'One day late' : n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n <= 7 ? `In ${n} days` : `On ${day(d, { day: 'numeric', month: 'long' })}`), others: (n) => `And ${n} more`, boxIll: 'The box needs a look',
  papers: 'Papers', photos: 'Photos', ask: 'Ask', roomPapers: 'Everything is filed here', roomPhotos: 'Your memories', roomSubs: 'What comes back each month', roomPays: (m) => `${m} within 30 days`, roomBudget: 'Your accounts', roomKeys: 'The vault of the household', roomAsk: 'A question? The house answers', roomMoving: 'Bring calendars and contacts', roomPrivacy: 'What the AI saw',
  secret: 'Confidential paper', busy: 'Busy', all: 'All day', end: 'Subscription ends', payment: 'Subscription', budget: 'Budget this month', spent: 'spent', received: (m) => `of ${m} received`, over: 'Budgets exceeded', asof: 'Figures as of', links: 'Applications', device: 'This device',
  down: 'Not available for now.', away: 'The box cannot be reached', offline: 'Nothing is lost: everything stayed on the box.', checks: ['Is this device on the home Wi-Fi?', 'Is the box switched on? After a power cut, give it a few minutes.'], retry: 'Try again',
  pair: 'Welcome home', how: 'Type the code shown by the box to connect this device.', keep: 'To keep Hearthold as an app, first add this page to your home screen (browser menu), then open it.', code: 'Code', go: 'Connect this device', other: 'Scan the QR code of a box',
  bad: 'Code refused: it works once, for 5 minutes. Ask the box for a new one.', leave: 'Disconnect this device', sure: 'Tap again to confirm', demo: 'Demonstration: this household is invented.', close: 'Close',
};
const { askBar, askView, forget, title: askTitle } = await import('./ask.mjs');
const { pushSection } = await import('./push.mjs');
const { papersView, paperView, forget: forgetPapers, title: papersTitle } = await import('./papers.mjs');
const { corner, house, nothing } = await import('./house.mjs');
const { forget: forgetMoving, movingView, title: movingTitle } = await import('./moving.mjs');
const { privacyView, title: privacyTitle } = await import('./privacy.mjs');
const { startHome, startView, title: startTitle } = await import('./start.mjs');
const { offer, title: visitTitle, visit } = await import('./visit.mjs');
const { healthSection } = await import('./health.mjs');
const { forget: forgetPhotos, photosAgain, photosHome, photosView, title: photosTitle } = await import('./photos.mjs');
const { depositSection, dropShared } = await import('./deposit.mjs'); // after the language is known
const main = document.getElementById('main'), nav = document.getElementById('nav');
const post = (name, body = {}) => fetch(name, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const button = (className, onclick, ...kids) => { const b = el('button', { type: 'button', className }, ...kids); b.addEventListener('click', onclick); return b; };
const web = (href) => /^https?:\/\//.test(href || '');
const open = (href, className, ...kids) => (/^#\//.test(href || '') ? el('a', { href, className }, ...kids) : web(href) ? el('a', { href, className, target: '_blank', rel: 'noopener noreferrer' }, ...kids) : el('div', { className }, ...kids));
const section = (title, ...kids) => el('section', {}, title ? text('h2', '', title) : null, ...kids);
const empty = (t) => el('p', { className: 'empty' }, t);
let data = null, sheet = null, arrived = false, touring = false; // just connected; the tour was asked for
const tour = () => { touring = true; if (tab() === 'home') draw(); else location.hash = '#/home'; };

// ---------------------------------------------------------------- pieces
/** Deadlines as the screen tells them. An automatic payment of the past days is not « late »: it is left out. */
function dues(d) {
  return (d.deadlines || []).filter((e) => e.date >= d.today || e.kind === 'paper' || !e.kind)
    .map((e) => ({ ...e, days: daysTo(d.today, e.date), name: e.title === null ? T.secret : e.name || e.title, why: e.title === null ? '' : e.kind === 'payment' ? T.payment : e.kind === 'end' ? T.end : e.label === 'Deadline' ? '' : e.label || '' }));
}
const isLate = (e) => e.days < 0;
const cost = (e) => (e.amount > 0 && e.currency ? money(e.amount, e.currency, 2) : '');
function dueRow(e) {
  const when = el('span', { className: 'date' }, text('b', '', String(+e.date.slice(8, 10))), text('span', '', day(e.date, { month: 'short' }).replace('.', '')));
  return el('li', { className: isLate(e) ? 'late' : e.days <= 7 ? 'soon' : '' }, open(e.paper ? `#/paper/${e.paper}` : e.link, 'row', when, el('span', { className: 'what' }, text('span', 'name', e.name), e.why ? text('span', 'why', e.why) : null),
    cost(e) ? text('span', 'cost', cost(e)) : e.title === null ? icon('lock') : e.paper || web(e.link) ? icon('go') : null));
}
const eventRow = (e, k) => el('li', { className: e.busy ? 'busy' : '' }, el('div', { className: 'row' }, text('span', 'time', e.time && e.date === k ? e.time : T.all), text('span', 'name', e.busy ? T.busy : e.title)));
const taskRow = (t, today) => el('li', { className: t.overdue ? 'late' : '' }, el('div', { className: 'row' }, text('span', 'dot', ''), text('span', 'name', t.busy ? T.busy : t.title), t.overdue ? text('span', 'tag', T.late) : t.due ? text('span', 'cost', t.due.slice(0, 10) === today ? T.today : day(t.due, { day: 'numeric', month: 'short' })) : null));
const list = (rows) => el('ul', { className: 'list' }, ...rows);
/** One thing to see on the first screen: its picture, its name, when. */
const thing = (face, name, why, href, late) => open(href, `thing${late ? ' late' : ''}`, el('span', { className: `face ${face}` }, picture(face)), el('span', { className: 'what' }, text('span', 'name', name), why ? text('span', 'why', why) : null), href ? icon('go') : null);
const birthday = (e) => !e.busy && /anniversaire|birthday/i.test(e.title);
const vehicle = (e) => e.title !== null && /contr[oô]le technique|voiture|auto(mobile)?\b|\bcar\b|vehicle/i.test(`${e.label || ""} ${e.name}`);
const dayName = (k, today) => (k === today ? T.today : k === plus(today, 1) ? T.tomorrow : capital(day(k, { weekday: 'long', day: 'numeric', month: 'long' })));

/** The 30 days ahead, one bar a day, taller when several things fall together. The list says the same in words. */
function ribbon(d, all) {
  const bars = Array.from({ length: 31 }, (_, i) => { const n = all.filter((e) => e.days === i).length; return text('i', n ? `n${Math.min(n, 3)}` : '', ''); });
  const box = el('div', { className: 'ribbon' }, el('div', { className: 'bars' }, ...bars), el('div', { className: 'ends' }, text('span', '', T.today), text('span', '', day(plus(d.today, 30), { day: 'numeric', month: 'short' }))));
  box.setAttribute('aria-hidden', 'true');
  return box;
}

// ---------------------------------------------------------------- the four screens
const SCREENS = {
  home(d) {
    const all = dues(d), near = all.filter((e) => e.days <= 7), paper = (e) => e.kind !== 'payment' && e.kind !== 'end', now = (d.events && days(d).get(d.today)) || [], tasks = (d.tasks || []).filter((t) => t.overdue || (t.due && t.due.slice(0, 10) <= d.today));
    const things = [...near.filter(paper).map((e) => [e.days, thing(vehicle(e) ? 'car' : e.title === null ? 'lock' : 'paper', e.name, [T.when(e.days, e.date), e.why].filter(Boolean).join(' · '), e.paper ? `#/paper/${e.paper}` : e.link || '#/due', isLate(e))]),
      ...tasks.map((t) => [t.overdue ? -1 : 0, thing('check', t.busy ? T.busy : t.title, t.overdue ? T.late : T.today, '#/week', t.overdue)])].sort(([a], [b]) => a - b).map(([, x]) => x);
    const next = all.find((e) => e.days > 7 || !paper(e)), pays = near.filter((e) => !paper(e));
    const scene = house({ waiting: things.length + (d.box && !d.box.ok ? 1 : 0), unknown: d.deadlines === null || d.events === null, letters: near.some(paper), events: now.length, soon: near.length, car: near.some(vehicle), ill: d.box && !d.box.ok },
      { attic: d.photos ? '#/photos' : '', kitchen: '#/week', study: '#/due', car: '#/due', door: d.assistant ? '#/ask' : '#/more', post: d.papers ? '#/papers' : '#/due' });
    const under = el('div', { className: 'under' }, d.box && !d.box.ok ? thing('due', T.boxIll, T.see, '#/more', true) : null, d.fresh ? startHome(d) : null, !d.fresh && !things.length && !now.length && (!d.box || d.box.ok) && d.deadlines !== null && d.events !== null ? thing('check', T.quiet, d.box?.backup?.state === 'ok' ? T.saved : T.rest) : null, d.fresh || arrived ? offer(tour) : null, ...things.slice(0, 4), things.length > 4 ? el('a', { href: '#/due', className: 'more' }, T.others(things.length - 4)) : null,
      ...now.slice(0, 3).map((e) => thing(birthday(e) ? 'cake' : 'calendar', e.busy ? T.busy : e.title, [T.today, e.time && e.date === d.today ? e.time : ''].filter(Boolean).join(' · '), '#/week')),
      ...pays.slice(0, 2).map((e) => thing('wallet', e.name, [T.when(e.days, e.date), cost(e)].filter(Boolean).join(' · '), '#/due')),
      !things.length && !pays.length && next ? thing(paper(next) ? 'paper' : 'wallet', next.name, [T.when(next.days, next.date), cost(next)].filter(Boolean).join(' · '), next.paper ? `#/paper/${next.paper}` : '#/due') : null,
      d.deadlines === null || d.events === null ? empty(T.down) : null, d.assistant ? askBar() : null, d.photos === true ? photosHome(d) : null);
    return [scene, under];
  },
  ask: (d) => (d.assistant ? askView(d) : []),
  papers: (d) => papersView(d, load),
  paper: (d) => paperView(d, /^#\/paper\/(\d{1,10})$/.exec(location.hash)?.[1] || 0, load),
  photos: (d) => (d.photos === true ? photosView(d) : d.photos ? [photosAgain()] : []),
  privacy: (d) => (d.privacy ? privacyView(d) : []),
  start: (d) => startView(d, { kindOf: linkIcon, add: () => sheet?.showModal() }),
  moving: (d) => (d.moving ? movingView() : []),
  week(d) {
    if (!d.events) return [d.events === null ? empty(T.down) : nothing(T.nothing)];
    const map = days(d);
    const strip = el('div', { className: 'strip7' }, ...Array.from({ length: 7 }, (_, i) => { const k = plus(d.today, i); return el('div', { className: `${i ? '' : 'now '}${map.has(k) ? 'has' : ''}` }, text('span', '', day(k, { weekday: 'narrow' })), text('b', '', String(+k.slice(8)))); }));
    strip.setAttribute('aria-hidden', 'true');
    const tasks = d.tasks?.length ? section(T.tasks, list(d.tasks.map((t) => taskRow(t, d.today)))) : null;
    return [strip, ...(map.size ? [...map].sort(([a], [b]) => a.localeCompare(b)).map(([k, l]) => section(dayName(k, d.today), list(l.map((e) => eventRow(e, k))))) : [nothing(T.nothing)]), tasks];
  },
  due(d) {
    if (!d.deadlines) return [d.deadlines === null ? empty(T.down) : nothing(T.none)];
    const next = dues(d).find((e) => !isLate(e)), big = next && (next.days <= 1 ? text('span', 'word', next.days ? T.tomorrow : T.today) : el('span', { className: 'count' }, text('b', '', String(next.days)), text('span', '', T.inDays(next.days))));
    const all = dues(d), paid = all.filter((e) => e.kind === 'payment' && e.amount > 0 && e.days <= 30), sums = new Map();
    for (const e of paid) sums.set(e.currency, (sums.get(e.currency) || 0) + e.amount);
    const part = (title, f) => { const l = all.filter(f); return l.length ? section(title, list(l.map(dueRow))) : null; };
    const hero = next && el('section', { className: 'hero' }, text('h2', '', T.next), el('div', { className: 'lead' }, big, el('div', { className: 'what' }, text('p', 'name', next.name), text('p', 'why', [next.why, cost(next)].filter(Boolean).join(' · ') || day(next.date, { day: 'numeric', month: 'long' })))), ribbon(d, all));
    return [hero, paid.length ? el('section', { className: 'total' }, text('h2', '', T.pay), text('p', 'sum', [...sums].map(([c, n]) => money(n, c, 2)).join(' + ')), text('p', 'why', T.payments(paid.length))) : null,
      part(T.late, isLate), part(T.soon, (e) => e.days >= 0 && e.days <= 7), part(T.later, (e) => e.days > 7), all.length ? null : nothing(T.none)];
  },
  more(d) {
    const out = [], b = d.budget, box = d.box === undefined ? null : healthSection(d.box);
    if (box && !d.box?.ok) out.push(box); // first when something is wrong
    if (b === null) out.push(section(T.budget, empty(T.down)));
    else if (b) {
      const bar = el('progress', { max: Math.max(b.received, b.spent, 1), value: b.spent, className: b.spent > b.received && b.received ? 'over' : '' });
      bar.setAttribute('aria-label', T.budget);
      out.push(el('section', { className: 'total' }, text('h2', '', T.budget), text('p', 'sum', money(b.spent, b.currency)), text('p', 'why', b.received ? `${T.spent} ${T.received(money(b.received, b.currency))}` : T.spent), b.received ? bar : null,
        b.as_of && b.as_of < d.today ? text('p', 'why', `${T.asof} ${day(b.as_of, { day: 'numeric', month: 'long' })}`) : null));
      if (b.over.length) out.push(section(T.over, list(b.over.map((c) => el('li', { className: 'late' }, el('div', { className: 'row' }, text('span', 'name', c.name), text('span', 'cost', `+${money(c.by, b.currency)}`)))))));
    }
    out.push(el('section', { className: 'rooms' }, ...rooms(d)));
    if (box && d.box?.ok) out.push(box);
    if (d.demo) return [...out, section('', button('quiet again', tour, visitTitle)), empty(T.demo)];
    if (d.push) out.push(pushSection(d.push, load));
    let armed = false;
    const leave = button('quiet', async () => { if (!armed) { armed = true; leave.textContent = T.sure; return; } try { await post('leave'); load(); } catch { offline(); } }, T.leave);
    return [...out, section('', button('quiet again', tour, visitTitle)), el('details', { className: 'device' }, text('summary', '', T.device), leave)];
  },
};
function days(d) {
  const map = new Map();
  for (const e of d.events || []) { const k = e.date < d.today ? d.today : e.date; map.set(k, [...(map.get(k) || []), e]); } // already begun: today
  return map;
}
const linkIcon = (n) => [[/papier|paper|document/i, 'paper'], [/photo|image/i, 'photo'], [/budget|compte|bank|banque/i, 'wallet'], [/abonn|subscr/i, 'repeat'], [/coffre|vault|passe|pass/i, 'key'], [/agenda|calend/i, 'calendar']].find(([r]) => r.test(n))?.[1] || 'link';
/** One room for each thing the house keeps: what is inside is said on the door. An application apart opens with an arrow. */
function rooms(d) {
  const room = (face, name, why, href) => open(href, 'room', el('span', { className: `face ${face}` }, icon(face)), el('span', { className: 'what' }, text('span', 'name', name), why ? text('span', 'why', why) : null), web(href) ? icon('link') : null);
  const all = dues(d), pays = all.filter((e) => e.kind === 'payment' && e.amount > 0 && e.days <= 30), one = new Set(pays.map((e) => e.currency)).size === 1, late = all.filter(isLate).length, b = d.budget;
  const inside = {
    paper: [d.papers && '#/papers', late ? T.lateN(late) : T.roomPapers], photo: [d.photos && '#/photos', T.roomPhotos],
    repeat: [null, one ? T.roomPays(money(pays.reduce((n, e) => n + e.amount, 0), pays[0].currency, 2)) : T.roomSubs],
    wallet: [null, b ? `${money(b.spent, b.currency)} ${T.spent}` : T.roomBudget], key: [null, T.roomKeys],
  };
  const linked = d.links.map((l) => { const k = linkIcon(l.name), [own, why] = inside[k] || []; return room(k, l.name, why, own || l.url); }), has = (k) => d.links.some((l) => linkIcon(l.name) === k);
  return [d.papers && !has('paper') ? room('paper', T.papers, inside.paper[1], '#/papers') : null, d.photos && !has('photo') ? room('photo', T.photos, T.roomPhotos, '#/photos') : null, ...linked,
    d.assistant ? room('spark', T.ask, T.roomAsk, '#/ask') : null, d.moving ? room('home', movingTitle, T.roomMoving, '#/moving') : null, d.privacy ? room('shield', privacyTitle, T.roomPrivacy, '#/privacy') : null].filter(Boolean);
}

// ---------------------------------------------------------------- the frame
// Where one is in the house: [corner, words above the title].
const PLACE = { week: 'kitchen', due: 'study', photos: 'attic', ask: 'door', papers: 'post', privacy: 'cat', more: 'house', start: 'house', moving: 'house' };
const tab = () => { const t = /^#\/([a-z]+)(\/\d+)?$/.exec(location.hash)?.[1]; return t && Object.hasOwn(SCREENS, t) ? t : 'home'; };
const ICON = { home: 'home', week: 'calendar', due: 'due', more: 'more' };
function draw(moved) {
  if (!data) return;
  const t = (tab() === 'ask' && !data.assistant) || (/^paper/.test(tab()) && !data.papers) || (tab() === 'privacy' && !data.privacy) ? 'home' : tab(), d = data, late = dues(d).filter(isLate).length;
  const paint = () => {
    main.className = `on-${t}`;
    main.replaceChildren(...(t === 'home' ? [] : [PLACE[t] ? corner(PLACE[t]) : null, el('header', {}, T.at[PLACE[t]] ? text('p', 'eyebrow', T.at[PLACE[t]]) : null, text('h1', '', T.tabs[t] || ({ ask: askTitle, photos: photosTitle, privacy: privacyTitle, moving: movingTitle, start: startTitle }[t] || papersTitle)))]).filter(Boolean), ...SCREENS[t](d).filter(Boolean));
    const tabs = Object.keys(ICON).map((k) => { const a = el('a', { href: `#/${k}`, className: 'tab' }, el('span', { className: 'pill' }, icon(ICON[k]), k === 'due' && late ? text('i', 'badge', String(late)) : null), text('span', '', T.tabs[k])); if (k === t || (k === 'more' && /^(paper|photos|privacy|moving|start)/.test(t))) a.setAttribute('aria-current', 'page'); return a; });
    if (d.deposit) { const add = button('add', () => sheet.showModal(), icon('add')); add.setAttribute('aria-label', T.add); tabs.splice(2, 0, add); }
    nav.replaceChildren(...tabs); nav.hidden = false; nav.setAttribute('aria-label', T.nav);
    if (touring && t === 'home') { touring = false; requestAnimationFrame(() => visit({ door: d.assistant, done: () => { arrived = false; if (d.fresh) location.hash = '#/start'; else draw(); } })); }
  };
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (moved && document.startViewTransition && !still) document.startViewTransition(paint); else paint();
  if (moved) scrollTo(0, 0);
}
/** The sheet stays in the page from one refresh to the next: files being sent keep their line. */
function deposit(d) {
  if (!d.deposit) { dropShared(); sheet?.remove(); sheet = null; return; }
  if (sheet) return;
  sheet = el('dialog', { className: 'sheet' });
  const parts = depositSection(d.deposit, { icon, shared: () => { if (!sheet.open) sheet.showModal(); } });
  sheet.append(...parts, button('quiet', () => sheet.close(), T.close));
  sheet.addEventListener('click', (e) => { if (e.target === sheet) sheet.close(); });
  document.body.append(sheet);
}
/** A page without tabs: the connection, with the door open, or a box out of reach, with the lights off. */
function alone(how, ...kids) { data = null; forget(); forgetMoving(); forgetPapers(); forgetPhotos(); sheet?.close(); nav.hidden = true; main.className = 'alone'; const view = corner('whole', new Date(), how); view.classList.remove('corner'); main.replaceChildren(view, el('div', { className: 'under' }, ...kids.filter(Boolean))); }
const offline = () => alone('cold unlit', text('h1', '', T.away), text('p', 'soft', T.offline), el('ul', { className: 'checks' }, ...T.checks.map((c) => text('li', '', c))), button('primary', (e) => { e.currentTarget.disabled = true; load(); }, T.retry));
function pair(message) {
  // After the #, the code of the link reaches no server and no log; it is used only when the button is pressed.
  const input = el('input', { id: 'code', value: /^#([0-9A-Za-z-]{10,12})(\.[\w-]{43})?$/.exec(location.hash)?.[1] || '', placeholder: '·····-·····', autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, maxLength: 12 });
  const go = el('button', { type: 'submit', className: 'primary', textContent: T.go });
  const problem = message ? text('p', 'bad', message) : null;
  problem?.setAttribute('role', 'alert');
  const form = el('form', {}, el('label', { htmlFor: 'code', textContent: T.code }), input, problem, go);
  form.addEventListener('submit', async (e) => {
    e.preventDefault(); go.disabled = true;
    try { const r = await post('pair', { code: input.value }); history.replaceState(null, '', location.pathname); if (r.ok) { arrived = true; load(); } else pair(T.bad); } catch { offline(); }
  });
  alone('ajar cooking working', text('h1', '', T.pair), text('p', 'soft', T.how), form,
    // In the Hearthold application there is nothing to add to a home screen; it catches this address to connect to another box.
    inApp ? el('a', { className: 'quiet', href: 'app/pair', textContent: T.other }) : matchMedia('(display-mode: standalone)').matches ? null : text('p', 'soft small', T.keep));
}
async function load() {
  if (document.querySelector('.camera')) return; // pages being photographed
  let r;
  try { r = await fetch('data'); } catch { return offline(); }
  if (r.status === 401) return pair();
  if (!r.ok) return offline();
  try { data = await r.json(); deposit(data); draw(); } catch { offline(); }
}
addEventListener('hashchange', () => draw(true));
document.addEventListener('visibilitychange', () => { if (!document.hidden && !document.getElementById('code')) load(); });
load();
navigator.serviceWorker?.register('sw.mjs').catch(() => {}); // refused without a trusted certificate: the page works all the same
