// The budget: where the money of the month goes, against the months before. Totals by category only, as for the AI: never an operation nor a payee.
import { button, capital, day, el, fr, icon, money, text } from './ui.mjs';
import { nothing } from './house.mjs';
const T = fr ? {
  title: 'Budget', spent: 'dépensés', of: (m) => `dépensés sur ${m} reçus`, left: (m) => `Il reste ${m}.`, beyond: (m) => `${m} de plus que ce qui est entré.`, asof: (d) => `Relevé du ${d}.`, partial: 'Le mois n\'est pas fini.',
  months: 'Mois par mois', look: 'À regarder', goes: 'Où va l\'argent', over: (m) => `${m} de plus que prévu`, usual: (m) => `${m} de plus que d'habitude`, plan: (m) => `${m} prévus`, room: (m) => `Il reste ${m} sur le budget`,
  again: 'Budget : reliez de nouveau ce téléphone pour le voir', masked: 'Catégories gardées secrètes', none: 'Sans catégorie', empty: 'Aucune dépense ce mois-ci.', wait: 'Un instant…', down: 'Indisponible pour le moment.', open: 'Ouvrir le budget complet', bar: (m, v) => `${m} : ${v} dépensés`,
} : {
  title: 'Budget', spent: 'spent', of: (m) => `spent of ${m} received`, left: (m) => `${m} left.`, beyond: (m) => `${m} more than what came in.`, asof: (d) => `As of ${d}.`, partial: 'The month is not over.',
  months: 'Month by month', look: 'Worth a look', goes: 'Where the money goes', over: (m) => `${m} more than planned`, usual: (m) => `${m} more than usual`, plan: (m) => `${m} planned`, room: (m) => `${m} left in the budget`,
  again: 'Budget: connect this phone again to see it', masked: 'Categories kept secret', none: 'No category', empty: 'Nothing spent this month.', wait: 'One moment…', down: 'Not available for now.', open: 'Open the full budget', bar: (m, v) => `${m}: ${v} spent`,
};
export const title = T.title, again = T.again;
const nameOf = (l) => l.name ?? (l.masked ? T.masked : T.none);

/** What a category costs above its habit: the mean of the full months before, three at least. Said only when it is already passed, never guessed. */
export function unusual(months, at) {
  const before = months.slice(at + 1).filter((m) => !m.partial && m.spent > 0);
  if (before.length < 3) return [];
  return months[at].lines.filter((l) => l.name !== null && l.name !== undefined).flatMap((l) => {
    const mean = before.reduce((n, m) => n + Math.max(0, m.lines.find((x) => x.name === l.name)?.spent || 0), 0) / before.length, by = l.spent - mean;
    return mean > 0 && by >= 20 && by >= mean * 0.25 ? [{ line: l, by }] : [];
  });
}

function fill(box, x, link, at = 0) {
  const m = x.months[at], cash = (n) => money(n, x.currency), label = (k, o) => capital(day(`${k}-01`, o)), full = label(m.month, { month: 'long', year: 'numeric' });
  const bar = el('progress', { max: Math.max(m.received, m.spent, 1), value: Math.max(0, m.spent), className: m.received && m.spent > m.received ? 'over' : '' });
  bar.setAttribute('aria-label', T.title);
  const rest = m.received - m.spent, top = Math.max(1, ...x.months.map((k) => k.spent)), lines = m.lines.filter((l) => l.spent > 0), most = Math.max(1, ...lines.map((l) => l.spent));
  const over = lines.filter((l) => l.budgeted > 0 && l.left <= -1), odd = unusual(x.months, at).filter((o) => !over.includes(o.line));
  const alert = (l, why) => el('li', {}, el('div', { className: 'row' }, el('span', { className: 'face warn' }, icon('warn')), el('span', { className: 'what' }, text('span', 'name', nameOf(l)), text('span', 'why', why))));
  const months = x.months.map((k, i) => {
    const column = el('span', { className: 'column' }), b = button('month', () => { fill(box, x, link, i); box.querySelectorAll('.month')[x.months.length - 1 - i].focus(); }, column, text('span', '', day(`${k.month}-01`, { month: 'short' })));
    column.style.height = `${Math.max(2, Math.round(Math.max(0, k.spent) / top * 100))}%`;
    b.setAttribute('aria-label', T.bar(label(k.month, { month: 'long' }), cash(k.spent)));
    b.setAttribute('aria-pressed', String(i === at));
    b.title = cash(k.spent);
    return b;
  }).reverse();
  box.replaceChildren(...[
    el('section', { className: 'total' }, text('h2', '', full), text('p', 'sum', cash(m.spent)), text('p', 'why', m.received ? T.of(cash(m.received)) : T.spent), m.received ? bar : null,
      text('p', 'why', [m.received ? (rest >= 0 ? T.left(cash(rest)) : T.beyond(cash(-rest))) : '', m.partial ? T.partial : '', m.partial && x.as_of ? T.asof(day(x.as_of, { day: 'numeric', month: 'long' })) : ''].filter(Boolean).join(' '))),
    over.length || odd.length ? el('section', {}, text('h2', '', T.look), el('ul', { className: 'list' }, ...over.map((l) => alert(l, T.over(cash(-l.left)))), ...odd.map((o) => alert(o.line, T.usual(cash(o.by)))))) : null,
    x.months.length > 1 ? el('section', {}, text('h2', '', T.months), el('div', { className: 'panel chart' }, ...months)) : null,
    lines.length ? el('section', {}, text('h2', '', T.goes), el('ul', { className: 'list goes' }, ...lines.map((l) => {
      const size = el('span', { className: 'size' });
      size.style.width = `calc((100% - 2.3rem) * ${Math.max(0.01, l.spent / most).toFixed(3)})`;
      return el('li', {}, el('div', { className: 'row' }, el('span', { className: 'what' }, text('span', 'name', nameOf(l)), l.budgeted > 0 ? text('span', 'why', l.left > 0 ? T.room(cash(l.left)) : T.plan(cash(l.budgeted))) : null), text('span', 'cost', cash(l.spent))), size);
    }))) : nothing(T.empty),
    link ? el('a', { className: 'quiet', href: link, target: '_blank', rel: 'noopener noreferrer', textContent: T.open }) : null].filter(Boolean));
}
/** Asked each time the page opens: nothing is kept on the phone. */
export function budgetView(link) {
  const box = el('div', { className: 'months' }, text('p', 'empty', T.wait));
  fetch('budget').then(async (r) => { if (r.status === 401) return location.reload(); if (!r.ok) throw new Error(String(r.status)); fill(box, await r.json(), link); }).catch(() => box.replaceChildren(text('p', 'empty', T.down)));
  return [box];
}
