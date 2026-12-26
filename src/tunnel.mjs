// Who may come through the tunnel (away from home, without a VPN): the devices that still exist, and nobody else.
// The key is a part of the device: removed on the box, disconnected on the phone, out of the household or unused for too long, the device
// goes and its key with it. This file is all that the network side reads (box/lib/tunnel-keep.sh): « key address », one phone per line.
import fs from 'node:fs';

export const NET = '10.77.0.', KEY = /^[A-Za-z0-9+/]{42}[AEIMQUYcgkosw048]=$/;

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
