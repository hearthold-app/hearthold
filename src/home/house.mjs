// The house of the first screen. It lives with the hour, the season and what waits: a lit window, a raised flag, a sleeping cat.
// It is also the way in: each thing leads to a screen. The drawing is ours and fixed: nothing from outside is ever written into it.
import { el, fr, text } from './ui.mjs';
const T = fr ? {
  hello: { morning: 'Bonjour', noon: 'Bonjour', evening: 'Bonsoir', night: 'Bonne nuit' }, calm: 'Tout est tranquille. Profitez !', unknown: 'Une partie de la maison ne répond pas',
  n: ['', 'Une chose à voir', 'Deux choses à voir', 'Trois choses à voir'], many: (n) => `${n} choses à voir`, house: 'La maison',
  attic: 'Le grenier : photos', kitchen: 'La cuisine : agenda', study: 'Le bureau : échéances', door: 'La porte : demander à la maison', post: 'La boîte aux lettres : papiers', car: 'La voiture : échéances', cat: 'Le chat',
  purr: 'Ronron…', sleeps: 'Chut, il dort. Plus rien n\'attend.', awake: 'Il s\'endort quand plus rien n\'attend.',
} : {
  hello: { morning: 'Good morning', noon: 'Hello', evening: 'Good evening', night: 'Good night' }, calm: 'All is quiet. Enjoy!', unknown: 'Part of the house does not answer',
  n: ['', 'One thing to look at', 'Two things to look at', 'Three things to look at'], many: (n) => `${n} things to look at`, house: 'The house',
  attic: 'The attic: photos', kitchen: 'The kitchen: calendar', study: 'The study: deadlines', door: 'The door: ask the house', post: 'The letter box: papers', car: 'The car: deadlines', cat: 'The cat',
  purr: 'Purr…', sleeps: 'Hush, it sleeps. Nothing is waiting.', awake: 'It falls asleep when nothing is waiting.',
};
const SCENE = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 390 432" preserveAspectRatio="xMidYMax slice"><defs><linearGradient id="sky" x2="0" y2="1"><stop class="c-s1"/><stop offset="1" class="c-s2"/></linearGradient></defs><rect width="390" height="432" fill="url(#sky)"/><g fill="#fff" class="stars"><circle cx="40" cy="120" r="2"/><circle cx="118" cy="98" r="1.500"/><circle cx="170" cy="130" r="2"/><circle cx="350" cy="30" r="2"/><circle cx="352" cy="164" r="1.500"/><circle cx="74" cy="176" r="1.500"/><circle cx="280" cy="112" r="2"/></g><g class="sun"><circle cx="322" cy="30" r="25" class="f-sun"/></g><path d="M0 262q90-66 190-22t200-28v220H0z" class="f-h1"/><path d="M0 306q130-52 230-18t160-14v158H0z" class="f-h2"/><g class="winter" fill="#fff"><path d="M0 262q90-66 190-22t200-28v18q-100 66-200 26T0 280z" opacity=".8"/><path d="M0 306q130-52 230-18t160-14v158H0z" opacity=".55"/></g><g class="f-tree"><path d="M48 322l24-92 24 92z"/><path d="M22 326l18-66 18 66z"/><path d="M336 316l20-80 20 80z"/></g><g class="winter" fill="#fff"><path d="M61 272l11-42 11 42q-11 8-22 0zM32 290l8-30 8 30q-8 6-16 0zM347 272l9-36 9 36q-9 7-18 0z"/></g><g class="smoke" fill="#fff"><path d="M240 150a7 7 0 1 1 12 0 7 7 0 1 1-12 0z"/><path d="M240 150a7 7 0 1 1 12 0 7 7 0 1 1-12 0z"/><path d="M240 150a7 7 0 1 1 12 0 7 7 0 1 1-12 0z"/></g><rect x="234" y="160" width="24" height="52" rx="3" class="f-roof"/><rect class="winter" x="230" y="155" width="32" height="10" rx="5" fill="#fff"/><rect x="122" y="226" width="160" height="126" rx="4" class="f-wall"/><path d="M238 226h44v126h-44z" class="f-wall2"/><path d="M104 238l98-82 98 82q4 8-6 8H110q-10 0-6-8z" class="f-roof"/><path class="winter" d="M118 226l84-70 84 70q-10 10-20 0-12 12-24 0-14 14-28 0-14 14-28 0-12 12-26 0-14 14-26 0-8 8-16 0z" fill="#fff"/><g class="feast"><path d="M112 247q22 18 44 0 23 18 46 0 23 18 46 0 22 18 44 0" fill="none" stroke="#2b1b2e" stroke-width="2"/><g><circle class="bulb" cx="134" cy="256" r="4.500" fill="#ff5d5d"/><circle class="bulb" cx="156" cy="248" r="4.500" fill="#ffd34d"/><circle class="bulb" cx="179" cy="256" r="4.500" fill="#5fd38a"/><circle class="bulb" cx="202" cy="248" r="4.500" fill="#6fc3ff"/><circle class="bulb" cx="225" cy="256" r="4.500" fill="#ff5d5d"/><circle class="bulb" cx="248" cy="248" r="4.500" fill="#ffd34d"/><circle class="bulb" cx="270" cy="256" r="4.500" fill="#5fd38a"/></g></g><a class="hit attic"><circle cx="202" cy="203" r="17" class="lit"/><path d="M202 186v34M185 203h34" stroke-width="3" class="s-roof"/></a><a class="hit kitchen"><rect x="138" y="272" width="42" height="40" rx="7" class="lit"/><path d="M159 272v40M138 291h42" stroke-width="4" class="s-wall2"/><path d="M134 312h50v7h-50z" class="f-roof"/><g fill="#e4572e"><circle cx="146" cy="309" r="5"/><circle cx="158" cy="308" r="5"/><circle cx="171" cy="309" r="5"/></g></a><a class="hit study"><rect x="247" y="272" width="25" height="40" rx="7" class="lit"/><path d="M259 272v40" stroke-width="3" class="s-wall2"/></a><a class="hit door"><path class="way" d="M194 352v-54q0-17 17-17t17 17v54z" fill="#ffd98a"/><g class="leaf"><path d="M194 352v-54q0-17 17-17t17 17v54z" fill="#c5442b"/><circle cx="221" cy="322" r="3" fill="#ffd34d"/><g class="feast"><circle cx="211" cy="304" r="9" fill="none" stroke="#3f9b63" stroke-width="5"/><circle cx="211" cy="313" r="3" fill="#ff5d5d"/></g></g></a><path class="beam f-win" d="M194 352h34l40 60H156z"/><path d="M0 352q190-16 390 0v80H0z" class="f-h3"/><path class="winter" d="M0 352q190-16 390 0v80H0z" fill="#fff" opacity=".88"/><path class="beam f-win" d="M196 348h32l46 60H150z"/><a class="hit car"><path d="M-2 384v-15q0-6 8-7l14-2 15-17q3-4 9-4h30q7 0 11 5l13 17 11 3q7 2 7 8v12z" transform="translate(6 8)" fill="#2aa7a0"/><path d="M34 368l11-13q2-3 6-3h10v16zM67 352h12q4 0 7 4l9 12H67z" fill="#d8f4f2"/><g fill="#2b1b2e"><circle cx="32" cy="392" r="12"/><circle cx="94" cy="392" r="12"/></g><g fill="#ddd"><circle cx="32" cy="392" r="5"/><circle cx="94" cy="392" r="5"/></g><circle cx="113" cy="378" r="4" fill="#ffe169"/></a><a class="hit post"><rect x="333" y="356" width="7" height="42" fill="#7a4a3a"/><path d="M314 360v-20q0-13 13-13h27q13 0 13 13v20z" fill="#e4572e"/><path d="M314 360v-20q0-13 13-13t13 13v20z" fill="#b63d1d"/><g transform="translate(289 0)"><g class="flag"><rect x="64" y="308" width="4" height="26" fill="#ffd34d"/><path d="M68 308h14v11H68z" fill="#ffd34d"/></g></g><path class="env" d="M318 333l12-9 13 5-3 12z" fill="#fff"/><path class="winter" d="M316 336q4-12 14-12h24q10 0 13 11-6 6-12 0-6 6-13 0-6 6-13 0-6 6-13 1z" fill="#fff"/></a><a class="hit cat"><g transform="translate(-24 14)"><path class="tail" d="M298 366q22 4 18-20" fill="none" stroke="#f29a3f" stroke-width="7" stroke-linecap="round"/><path d="M270 370q-2-30 14-34 18 2 18 34z" fill="#f29a3f"/><path d="M269 322l5 6h12l5-6 2 13q0 13-13 13t-13-13z" fill="#f29a3f"/><path d="M281 370q-1-14 5-17 7 3 6 17z" fill="#ffe3c0"/><g class="eyes" fill="#2b1b2e"><circle cx="275" cy="334" r="2"/><circle cx="285" cy="334" r="2"/></g><path d="M278 339l2 2 2-2z" fill="#b63d1d"/><g class="zz" fill="none" stroke="#fff" stroke-width="2.500" stroke-linecap="round" stroke-linejoin="round"><path d="M273 335h4M283 335h4" stroke="#2b1b2e"/><path d="M298 318h8l-8 9h8M312 302h6l-6 7h6"/></g></g></a><g class="winter" fill="#fff"><circle class="flake k0" cx="0" cy="-6" r="2"/><circle class="flake k1" cx="61" cy="-6" r="3"/><circle class="flake k2" cx="122" cy="-6" r="2"/><circle class="flake k3" cx="183" cy="-6" r="3"/><circle class="flake k0" cx="244" cy="-6" r="2"/><circle class="flake k1" cx="305" cy="-6" r="3"/><circle class="flake k2" cx="366" cy="-6" r="2"/><circle class="flake k3" cx="37" cy="-6" r="3"/><circle class="flake k0" cx="98" cy="-6" r="2"/><circle class="flake k1" cx="159" cy="-6" r="3"/><circle class="flake k2" cx="220" cy="-6" r="2"/><circle class="flake k3" cx="281" cy="-6" r="3"/><circle class="flake k0" cx="342" cy="-6" r="2"/><circle class="flake k1" cx="13" cy="-6" r="3"/></g></svg>';

const partOfDay = (h) => (h < 5 || h >= 22 ? 'night' : h < 11 ? 'morning' : h < 18 ? 'noon' : 'evening');
/** Snow where it is winter in Europe; lights from the first of December to Epiphany. */
function season(now, zone = Intl.DateTimeFormat().resolvedOptions().timeZone) {
  const m = now.getMonth() + 1;
  return [(m === 12 || m <= 2) && /^Europe\//.test(zone || '') ? 'snow' : '', m === 12 || (m === 1 && now.getDate() <= 6) ? 'feast' : ''].filter(Boolean);
}

const copy = () => document.importNode(new DOMParser().parseFromString(SCENE, 'image/svg+xml').documentElement, true);
/** The corner of the house one is in, above the page of a room. Only a picture: the title below says it. */
const CORNERS = { attic: '112 160 180 72', kitchen: '56 254 200 72', study: '152 254 210 75', door: '106 279 210 75', post: '180 319 210 75', cat: '165 319 210 75', house: '0 184 390 139', whole: '20 118 350 305', wide: '0 165 390 228', mail: '195 303 195 90', move: '0 250 290 160' };
export function corner(place, now = new Date(), how = 'cooking working letters') {
  const svg = copy(), box = el('div', { className: 'house corner' }, svg);
  svg.setAttribute('viewBox', CORNERS[place]);
  svg.setAttribute('preserveAspectRatio', 'xMidYMid slice');
  svg.setAttribute('class', ['scene', how, ...season(now)].join(' '));
  svg.setAttribute('aria-hidden', 'true');
  box.dataset.part = partOfDay(now.getHours());
  return box;
}
/** Nothing here: the cat sleeps, and one sentence. */
export function nothing(words) {
  const svg = copy();
  svg.replaceChildren(svg.querySelector('.cat'));
  svg.setAttribute('viewBox', '238 308 64 80');
  svg.setAttribute('class', 'scene asleep');
  svg.setAttribute('aria-hidden', 'true');
  return el('div', { className: 'empty calm' }, svg, text('p', '', words));
}

let drawn = null;
/** `s`: { waiting, unknown, letters, events, soon, car, ill }. `to`: where each thing leads ({ attic: '#/photos' … }); without an address, it is only drawn. */
export function house(s, to, now = new Date()) {
  drawn ??= copy();
  const part = partOfDay(now.getHours()), calm = !s.waiting && !s.unknown, asleep = calm || part === 'night';
  drawn.setAttribute('class', ['scene', ...season(now), s.letters && 'letters', s.car && 'parked', s.events && 'cooking', s.soon && 'working', asleep && 'asleep', s.ill && 'cold'].filter(Boolean).join(' '));
  drawn.setAttribute('role', 'group');
  drawn.setAttribute('aria-label', T.house);
  const say = text('p', 'bubble', '');
  say.setAttribute('role', 'status');
  const speak = () => { say.textContent = say.textContent ? '' : calm ? T.sleeps : asleep ? T.purr : T.awake; };
  for (const k of ['attic', 'kitchen', 'study', 'door', 'post', 'car', 'cat']) {
    const a = drawn.querySelector(`.${k}`);
    a.setAttribute('aria-label', T[k]);
    if (k === 'cat') {
      a.setAttribute('role', 'button');
      a.setAttribute('tabindex', '0');
      a.onclick = speak;
      a.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); speak(); } };
    } else if (to[k] && (k !== 'car' || s.car)) { a.setAttribute('href', to[k]); a.removeAttribute('aria-hidden'); } else { a.removeAttribute('href'); a.setAttribute('aria-hidden', 'true'); }
  }
  const box = el('div', { className: 'house' }, drawn, el('header', {}, text('h1', '', T.hello[part]), text('p', '', s.unknown ? T.unknown : calm ? T.calm : T.n[s.waiting] || T.many(s.waiting))), say);
  box.dataset.part = part;
  return box;
}
