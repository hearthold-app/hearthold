// Who may come through the tunnel (away from home, without a VPN): the devices that still exist, and nobody else.
// The key is a part of the device: removed on the box, disconnected on the phone, out of the household or unused for too long, the device
// goes and its key with it. This file is all that the network side reads (box/lib/tunnel-keep.sh): « key address », one phone per line.
import dns from 'node:dns/promises';
import fs from 'node:fs';
import net from 'node:net';

export const NET = '10.77.0.', KEY = /^[A-Za-z0-9+/]{42}[AEIMQUYcgkosw048]=$/;

/** Away from home, a phone that was not opened there for this long loses its key; it is warned some days before. */
export const AWAY_DAYS = 30, WARN_DAYS = 5;

const LOCAL = new net.BlockList();
for (const [a, n] of [['10.0.0.0', 8], ['172.16.0.0', 12], ['192.168.0.0', 16], ['127.0.0.0', 8]]) LOCAL.addSubnet(a, n);
for (const [a, n] of [['fc00::', 7], ['fe80::', 10], ['::1', 128]]) LOCAL.addSubnet(a, n, 'ipv6');
const plain = (a) => String(a ?? '').trim().replace(/^::ffff:(?=\d+\.)/i, '');

/**
 * Does this request come by the entrance of the home? `entrance`: its name on the network of the box. The address of the connection
 * is compared, which the door of the tunnel cannot borrow: it is on another network. What a phone writes in a header is worth nothing;
 * the client address is the last one, written by the entrance itself. In doubt, no.
 */
export function homeEntrance(entrance, lookup = (name) => dns.lookup(name, { all: true })) {
  return async (req) => {
    const from = plain(req.socket.remoteAddress), client = plain(String(req.headers['x-forwarded-for'] ?? '').split(',').at(-1));
    if (!entrance || !net.isIP(from) || !net.isIP(client) || !LOCAL.check(client, net.isIPv6(client) ? 'ipv6' : 'ipv4')) return false;
    try { return (await lookup(entrance)).some((x) => plain(x.address) === from); } catch { return false; }
  };
}

/** The first address nobody has, or null when all are taken. */
export function freeAddress(used) {
  for (let i = 2; i < 255; i++) if (!used.includes(NET + i)) return NET + i;
  return null;
}

/**
 * Writes the list, or only says that it is up to date: too old, it opens to nobody. The server and « home remove » both write it. Read again
 * once written: a device removed meanwhile, between the reading and the writing, would come back otherwise.
 */
export function writePeers(file, read) {
  const lines = () => read().map((p) => `${p.key} ${p.address}\n`).join('');
  for (let i = 0; i < 20; i++) {
    const text = lines(), tmp = `${file}.${process.pid}.tmp`;
    let old = null;
    try { old = fs.readFileSync(file, 'utf8'); } catch { /* the first time */ }
    if (old === text) fs.utimesSync(file, new Date(), new Date());
    else { fs.writeFileSync(tmp, text, { mode: 0o600 }); fs.renameSync(tmp, file); }
    if (lines() === text) return;
  }
  fs.rmSync(file, { force: true }); // never settled: nobody
}
