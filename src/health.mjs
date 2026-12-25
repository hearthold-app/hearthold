// « Is my box well? » for the screen of the household. The box checks itself (box/lib/alerts.sh) and leaves the facts in a small file,
// read-only here: Hearthold has no access to Docker nor to the machine. Neither a path, an address nor a command goes to the phones.
import fs from 'node:fs';

/** Services as people know them. One that is not listed is « other », never its technical name. */
const APPS = { paperless: 'papers', radicale: 'calendars', actual: 'budget', wallos: 'subscriptions', vaultwarden: 'passwords', immich: 'photos', adguard: 'filter', tailscale: 'away', caddy: 'door', hearthold: 'hearthold' };
const appOf = (service) => APPS[service.split('-')[0]] || 'other';
const count = (n) => (Number.isSafeInteger(n) && n >= 0 ? n : null);
const OLD = 3600; // as on the home page of the box: it checks itself every 15 minutes

/** Null when the box has not checked itself yet, or left something unreadable: never « all is well ». */
export function boxHealth(file, now = Date.now()) {
  let h;
  try { h = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
  const checked = count(h?.checked);
  if (!checked || !Array.isArray(h.problems)) return null;
  const keys = new Set(h.problems.map(String)), has = (k) => keys.has(k), last = count(h.backup?.last), age = Math.floor(now / 1000) - checked;
  const known = /^(data|disk|system|docker|config|address|backup|backup_check|update|app-.+)$/;
  const down = [...new Set([...keys].filter((k) => k.startsWith('app-')).map((k) => appOf(k.slice(4))))];
  const free = count(h.disk?.free_mb), total = count(h.disk?.total_mb);
  const out = {
    checked, old_hours: age > OLD ? Math.round(age / 3600) : undefined,
    backup: { state: h.backup?.set !== true ? 'none' : h.backup.waiting === true ? 'waiting' : has('backup') ? (h.backup.unplugged === true ? 'unplugged' : 'late') : has('backup_check') ? 'unchecked' : last ? 'ok' : 'first', last: last || undefined },
    update: { state: has('update') ? (h.update?.offline === true ? 'offline' : 'failed') : h.update?.auto === true ? 'auto' : 'manual', last: count(h.update?.last) || undefined },
    disk: { state: has('data') ? 'gone' : has('disk') || has('system') ? 'full' : total ? 'ok' : 'unknown', free_gb: total ? Math.floor(free / 1024) : undefined, total_gb: total ? Math.round(total / 1024) : undefined },
    apps: { state: has('docker') || has('config') ? 'unknown' : down.length ? 'down' : 'ok', down },
    moved: has('address') || undefined, other: [...keys].some((k) => !known.test(k)) || undefined };
  const fine = ['ok', 'first'].includes(out.backup.state) && ['auto', 'manual'].includes(out.update.state) && out.disk.state === 'ok' && out.apps.state === 'ok';
  return { ok: fine && !out.moved && !out.other && !out.old_hours, ...out };
}

/** The box of the invented household. */
export function demoHealth(now = Date.now()) {
  const s = Math.floor(now / 1000);
  return { ok: true, checked: s - 300, backup: { state: 'ok', last: s - 6 * 3600 }, update: { state: 'auto', last: s - 9 * 3600 }, disk: { state: 'ok', free_gb: 412, total_gb: 500 }, apps: { state: 'ok', down: [] } };
}
