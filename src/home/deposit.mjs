// Add papers: photos of the pages, made clean and put into one PDF on the phone, or files already there. Shown to the phones allowed to.
import { corner } from './house.mjs';
import { convex, locate, straighten, whiten } from './scan.mjs';
const T = document.documentElement.lang === 'fr' ? {
  title: 'Ajouter un papier', scan: 'Photographier un papier', pick: 'Choisir un fichier', frame: 'Cadrez la page', focus: 'Mise au point…', page: (n) => `${n} page${n > 1 ? 's' : ''}`, undo: 'Retirer', cancel: 'Annuler', shared: 'Envoyer ces fichiers à Paperless ?', send: 'Envoyer', shoot: 'Prendre la page', clean: 'Mise au propre…', keep: 'Garder', again: 'Reprendre', edges: 'Ajuster les bords', next: 'Valider', drag: 'Placez les quatre coins sur ceux de la feuille.', lost: 'Feuille non trouvée : placez les quatre coins.', check: 'Un bord se voit mal : vérifiez les quatre coins.', looks: { colour: 'Couleur', grey: 'Noir et blanc', photo: 'Photo' }, look: 'Aspect de la page',
  sending: 'Envoi à la box…', pending: 'Arrivé. La box le lit…', added: 'C\'est reçu. Il reste à le classer.', received: 'C\'est reçu.', duplicate: 'Déjà sur la box : rien à faire.', failed: 'La box ne peut pas le lire. Reprenez la photo, ou choisissez un PDF.', later: 'Bien envoyé. La box le lit encore : regardez dans Papiers plus tard.', big: 'Trop gros : 30 Mo au plus. Envoyez-le en plusieurs fois.', type: 'Ce genre de fichier n\'est pas pris. Choisissez un PDF ou une photo.', off: 'Pas envoyé. Cet appareil est-il sur le Wi-Fi de la maison ?', many: 'Trop d\'envois d\'un coup. Attendez une minute.', retry: 'Réessayer', glad: 'Bien arrivé', at: (h) => `Papier de ${h}`, denied: 'L\'appareil photo est refusé ou absent : autorisez-le pour cette page, ou choisissez un fichier.', scanned: 'Papier', kb: 'Ko', mb: 'Mo', member: 'Un papier envoyé n\'apparaît pas tout de suite ici : une personne du foyer doit d\'abord le classer. Inutile de le renvoyer.',
} : {
  title: 'Add a paper', scan: 'Photograph a paper', pick: 'Choose a file', frame: 'Frame the page', focus: 'Focusing…', page: (n) => `${n} page${n > 1 ? 's' : ''}`, undo: 'Remove', cancel: 'Cancel', shared: 'Send these files to Paperless?', send: 'Send', shoot: 'Take the page', clean: 'Cleaning…', keep: 'Keep', again: 'Take again', edges: 'Adjust the edges', next: 'Confirm', drag: 'Put the four corners on those of the sheet.', lost: 'Sheet not found: place the four corners.', check: 'An edge is hard to see: check the four corners.', looks: { colour: 'Colour', grey: 'Black and white', photo: 'Photo' }, look: 'Look of the page',
  sending: 'Sending to the box…', pending: 'Arrived. The box is reading it…', added: 'Received. It is still to be filed.', received: 'Received.', duplicate: 'Already on the box: nothing to do.', failed: 'The box cannot read it. Take the photo again, or choose a PDF.', later: 'Sent. The box is still reading it: look in Papers later.', big: 'Too large: 30 MB at most. Send it in several parts.', type: 'This kind of file is not taken. Choose a PDF or a photo.', off: 'Not sent. Is this device on the home Wi-Fi?', many: 'Too many files at once. Wait a minute.', retry: 'Try again', glad: 'It has arrived', at: (h) => `Paper of ${h}`, denied: 'The camera is refused or missing: allow it for this page, or choose a file.', scanned: 'Paper', kb: 'KB', mb: 'MB', member: 'A paper you send does not show here at once: someone of the household files it first. No need to send it again.',
};
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const button = (text, onclick, className = '') => { const b = el('button', { type: 'button', textContent: text, className }); b.addEventListener('click', onclick); return b; };
const size = (n) => (n < 1048576 ? `${Math.max(1, Math.round(n / 1024))} ${T.kb}` : `${(n / 1048576).toFixed(1)} ${T.mb}`);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const asked = el('div', { className: 'shared', hidden: true });
const arrived = el('div', { className: 'arrived', hidden: true }), list = el('ul', { className: 'sent', hidden: true }), problem = el('p', { className: 'soft', hidden: true, textContent: T.denied });
const lines = [];
let queue = Promise.resolve();

const GOOD = ['added', 'received', 'duplicate'], AGAIN = ['off', 'many'];
/** Sent one after the other; each line then says what became of the file, and what to do when it did not work. `shown`: a name for people. */
export function send(files, shown) {
  for (const f of files) {
    const said = el('span', { className: 'why', role: 'status' }), line = el('li', {}, el('span', { className: 'mark' }), el('span', { className: 'what' }, el('span', { className: 'name', textContent: shown || f.name || T.scanned }), said));
    const say = (state) => {
      line.className = GOOD.includes(state) ? 'good' : ['sending', 'pending', 'later'].includes(state) ? 'busy' : 'wrong';
      said.textContent = T[state] || T.off;
      if (AGAIN.includes(state) || !T[state]) { const again = button(T.retry, () => { again.remove(); go(); }, 'second'); line.append(again); }
      arrived.hidden = lines.some((l) => l.className !== 'good');
      if (!arrived.hidden) arrived.replaceChildren(corner('mail', new Date(), 'letters cooking'), el('p', { textContent: T.glad }));
    };
    const go = () => { say('sending'); queue = queue.then(() => one(f, say)).catch(() => say('off')); };
    list.hidden = false; list.prepend(line); lines.push(line);
    if (f.size > 30 * 1048576) say('big'); else go();
  }
}
async function one(f, say) {
  const r = await fetch('deposit', { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', 'X-File-Name': encodeURIComponent((f.name || '').slice(0, 150)) }, body: f });
  if (!r.ok) return say({ 413: 'big', 415: 'type', 429: 'many' }[r.status] || 'off');
  say('pending');
  follow((await r.json()).task, say); // without holding the next file back
}
async function follow(task, say) {
  for (let i = 0; i < 60; i++) {
    await wait(i < 10 ? 2000 : 6000);
    const s = await fetch('deposit?task=' + task).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (s && s.state !== 'pending') return say(s.state);
  }
  say('later');
}

/** What « Share » of Android gave to the service worker: taken once and deleted at once. Another
 * site can post a form to the same place, without anyone knowing: nothing is sent before a tap on « Send ». Left from long ago: only deleted. */
async function shared(found) {
  const names = globalThis.caches ? await caches.keys() : [];
  if (!names.includes('hearthold-shared')) return;
  const box = await caches.open('hearthold-shared'), files = [];
  for (const k of await box.keys()) { const r = await box.match(k); if (Date.now() - Number(r.headers.get('X-Shared-At')) < 600e3) files.push(new File([await r.blob()], decodeURIComponent(r.headers.get('X-File-Name') || ''))); }
  await caches.delete('hearthold-shared');
  if (!files.length) return;
  const done = (then) => () => { asked.hidden = true; asked.replaceChildren(); then?.(); };
  asked.replaceChildren(el('p', { textContent: T.shared }), el('ul', {}, ...files.map((f) => el('li', {}, el('span', { className: 'when', textContent: size(f.size) }), el('span', { textContent: f.name || T.scanned })))),
    button(T.send, done(() => send(files))), button(T.cancel, done(), 'quiet'));
  asked.hidden = false; found?.();
}

/** This phone may not add papers: what was shared to it does not stay. */
export function dropShared() { globalThis.caches?.delete('hearthold-shared').catch(() => {}); return []; }

/** A minimal PDF, one JPEG per page, as wide as an A4 sheet, upright or on its side. */
export function toPdf(pages) {
  const enc = new TextEncoder(), parts = [], at = [], total = 3 + pages.length * 3;
  let len = 0;
  const push = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; };
  const obj = (n, ...body) => { at[n] = len; push(`${n} 0 obj\n`); body.forEach(push); push('\nendobj\n'); };
  push('%PDF-1.4\n');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Kids [${pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] /Count ${pages.length} >>`);
  pages.forEach(({ jpeg, w, h }, i) => {
    const n = 3 + i * 3, W = w > h ? 841.89 : 595.28, H = +(W * h / w).toFixed(2), draw = `q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q`;
    obj(n, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 ${n + 1} 0 R >> >> /Contents ${n + 2} 0 R >>`);
    obj(n + 1, `<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`, jpeg, '\nendstream');
    obj(n + 2, `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
  });
  const xref = len;
  push(`xref\n0 ${total}\n0000000000 65535 f \n${at.slice(1).map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}

/** The picture with its four corners, to be moved with a finger: the nearest one follows it, without being hidden under it. → the corners */
const chooseEdges = (body, photo, corners, text) => new Promise((done) => {
  const q = corners.map((c) => [...c]), k = Math.min(1, 1400 / Math.max(photo.width, photo.height)), c = el('canvas', { width: Math.round(photo.width * k), height: Math.round(photo.height * k) }), g = c.getContext('2d');
  const small = el('canvas', { width: c.width, height: c.height }); small.getContext('2d').drawImage(photo, 0, 0, c.width, c.height);
  const next = button(T.next, () => done(q));
  const draw = () => {
    g.drawImage(small, 0, 0); g.lineWidth = c.width / 160; g.strokeStyle = '#ffb787'; g.fillStyle = 'rgba(255,183,135,.35)';
    g.beginPath(); q.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x * k, y * k)); g.closePath(); g.stroke();
    for (const [x, y] of q) { g.beginPath(); g.arc(x * k, y * k, c.width / 28, 0, 7); g.fill(); g.stroke(); }
    next.disabled = !convex(q);
  };
  let held = null;
  const at = (e) => { const b = c.getBoundingClientRect(); return [(e.clientX - b.left) * photo.width / b.width, (e.clientY - b.top) * photo.height / b.height]; };
  c.addEventListener('pointerdown', (e) => { const p = at(e), far = ([x, y]) => Math.hypot(x - p[0], y - p[1]); held = { i: q.map(far).reduce((m, d, i, l) => (d < l[m] ? i : m), 0), p }; c.setPointerCapture(e.pointerId); });
  c.addEventListener('pointermove', (e) => { if (!held) return; const p = at(e), t = q[held.i]; [t[0], t[1]] = [Math.max(0, Math.min(photo.width - 1, t[0] + p[0] - held.p[0])), Math.max(0, Math.min(photo.height - 1, t[1] + p[1] - held.p[1]))]; held.p = p; draw(); });
  for (const n of ['pointerup', 'pointercancel']) c.addEventListener(n, () => { held = null; });
  draw(); body.replaceChildren(el('p', { textContent: text }), el('div', { className: 'edges' }, c), el('div', { className: 'bar' }, button(T.again, () => done(null), 'quiet'), next));
});
/** From the photo to the page: the sheet is found, made straight and white; the person sees it, changes it or keeps it. → a canvas, or null to take it again */
async function clean(body, photo) {
  const busy = async () => { body.replaceChildren(el('p', { textContent: T.clean })); await wait(50); }; // the phone shows it before it works
  await busy();
  const pixels = photo.getContext('2d').getImageData(0, 0, photo.width, photo.height), all = [[0, 0], [photo.width - 1, 0], [photo.width - 1, photo.height - 1], [0, photo.height - 1]];
  const found = locate(pixels); let corners = found?.corners, look = 'colour';
  if (!found?.sure && !(corners = await chooseEdges(body, photo, corners || all, corners ? T.check : T.lost))) return null; // rather asked than wrong
  for (;;) {
    await busy();
    const flat = straighten(pixels, corners), c = el('canvas', { width: flat.width, height: flat.height });
    const show = () => { const page = new ImageData(new Uint8ClampedArray(flat.data), flat.width, flat.height); if (look !== 'photo') whiten(page, { grey: look === 'grey' }); c.getContext('2d').putImageData(page, 0, 0); };
    show();
    const choice = await new Promise((done) => {
      const looks = Object.entries(T.looks).map(([name, label]) => { const b = button(label, () => { look = name; for (const x of looks) x.setAttribute('aria-pressed', x === b); show(); }); b.setAttribute('aria-pressed', name === look); return b; }), group = el('div', { className: 'looks' }, ...looks);
      group.setAttribute('role', 'group'); group.setAttribute('aria-label', T.look);
      body.replaceChildren(el('div', { className: 'edges' }, c), group, el('div', { className: 'bar' }, button(T.again, () => done('again'), 'quiet'), button(T.edges, () => done('edges'), 'quiet'), button(T.keep, () => done('keep'))));
    });
    if (choice === 'keep') return c; if (choice === 'again') return null;
    corners = await chooseEdges(body, photo, corners, T.drag); if (!corners) return null;
  }
}

async function camera() {
  problem.hidden = true;
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 4096 }, height: { ideal: 4096 } } }); } catch { problem.hidden = false; return; }
  const video = el('video', { playsInline: true, muted: true, autoplay: true, srcObject: stream }), label = el('p', { textContent: T.focus }), strip = el('div', { className: 'strip' }), pages = [], track = stream.getVideoTracks()[0];
  const view = el('div', { className: 'camera' });
  const close = () => { stream.getTracks().forEach((t) => t.stop()); view.remove(); removeEventListener('pagehide', close); };
  const refresh = () => { label.textContent = pages.length ? T.page(pages.length) : T.frame; undo.disabled = go.disabled = !pages.length; };
  const undo = button(T.undo, () => { pages.pop(); strip.lastElementChild?.remove(); refresh(); }, 'quiet');
  const shoot = button('', async () => {
    const c = el('canvas', { width: video.videoWidth, height: video.videoHeight });
    c.getContext('2d', { willReadFrequently: true }).drawImage(video, 0, 0);
    shoot.disabled = true; navigator.vibrate?.(30);
    const body = el('div', { className: 'clean' }); view.append(body);
    try {
      const page = await clean(body, c); if (!page) return;
      const blob = await new Promise((r) => page.toBlob(r, 'image/jpeg', 0.82));
      pages.push({ jpeg: new Uint8Array(await blob.arrayBuffer()), w: page.width, h: page.height });
      const small = el('canvas', { width: 60, height: Math.round(60 * page.height / page.width) });
      small.getContext('2d').drawImage(page, 0, 0, small.width, small.height); strip.append(small);
    } finally { body.remove(); shoot.disabled = false; refresh(); }
  }, 'shoot');
  shoot.setAttribute('aria-label', T.shoot);
  const go = button(T.send, () => {
    const now = new Date(), z = (n) => String(n).padStart(2, '0');
    const file = new File([toPdf(pages)], `${T.scanned} ${now.getFullYear()}-${z(now.getMonth() + 1)}-${z(now.getDate())} ${z(now.getHours())}h${z(now.getMinutes())}.pdf`);
    close(); send([file], T.at(now.toLocaleTimeString(document.documentElement.lang, { hour: '2-digit', minute: '2-digit' })));
  });
  refresh(); label.textContent = T.focus; shoot.disabled = true;
  view.append(button(T.cancel, close, 'quiet'), video, label, strip, el('div', { className: 'bar' }, undo, shoot, go));
  (document.querySelector('dialog[open]') || document.body).append(view); addEventListener('pagehide', close);
  // Some phones start with a small picture: ask for the largest one, and wait for it six seconds at most.
  const can = track.getCapabilities?.() || {};
  try { await track.applyConstraints({ width: can.width?.max, height: can.height?.max, advanced: [{ focusMode: 'continuous' }] }); } catch { /* as it is */ }
  for (const end = Date.now() + 6000; Date.now() < end && Math.max(video.videoWidth, video.videoHeight) < 1280;) await wait(200);
  shoot.disabled = !video.videoWidth; refresh();
}

/** The section of the page; made again at each refresh, with the same list of files. */
export function depositSection(who, { icon, shared: found } = {}) {
  const input = el('input', { type: 'file', multiple: true, hidden: true, accept: 'application/pdf,image/jpeg,image/png,image/webp,image/tiff' });
  input.addEventListener('change', () => { send([...input.files]); input.value = ''; });
  shared(found).catch(() => {});
  const big = (name, label, onclick) => { const b = button('', onclick, 'choice'); b.append(...(icon ? [icon(name)] : []), el('span', { textContent: label })); return b; };
  return [el('h2', { textContent: T.title }), asked, el('div', { className: 'choices' }, big('camera', T.scan, camera), big('paper', T.pick, () => input.click())), input, problem, arrived, list, ...(who === 'member' ? [el('p', { className: 'soft', textContent: T.member })] : [])];
}
