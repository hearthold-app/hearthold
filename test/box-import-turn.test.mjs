// box import photos and the backup of the night: the real functions of the scripts, a pretended docker. With a real Immich: tried by hand.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const lib = path.resolve('box/lib'), part = (f, name) => { const s = fs.readFileSync(path.join(lib, f), 'utf8'), m = new RegExp(`^${name}\\(\\) \\{[^]*?^\\}$`, 'm').exec(s) || new RegExp(`^${name}\\(\\) \\{.*\\}$`, 'm').exec(s); assert.ok(m, name); return m[0]; };
const can = process.platform === 'linux' && spawnSync('flock', ['--version']).status === 0;

test('photos import: the backup gets its turn, the photos stop meanwhile, the others are refused', { skip: !can && 'needs Linux and flock' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hh-turn-')), sh = (s) => s.replaceAll('/run/hearthold-box.', `${dir}/`), says = path.join(dir, 'said');
  const common = sh(fs.readFileSync(path.join(lib, 'i18n.sh'), 'utf8')) + `\nBOX_DIR=${dir}; WORK=${dir}\nnote() { printf '%s\\n' "$1" >> ${says}; }\n`;
  fs.writeFileSync(path.join(dir, 'backup.sh'), common + sh(part('backup.sh', 'take_lock')) + '\ntake_lock ${1:-}; note "lock $1"; sleep 1; note "end $1"\n');
  // The work: a process that lasts until « docker stop » when it comes first, a short one the second time.
  fs.writeFileSync(path.join(dir, 'import.sh'), `set -euo pipefail\n${common}${['attend', 'make_way', 'not_updating'].map((n) => sh(part('import.sh', n))).join('\n')}
docker() { note "$1"; kill "$(cat "$WORK/pid")"; }
exec 9> ${dir}/lock; flock 9; exec 8> "$IMPORTING"; flock -n 8; : > "$WORK/out"
sleep 60 8>&- 9>&- & echo $! > "$WORK/pid"; note began
attend $! stop && note never || note "go on"
flock -n ${dir}/lock true && note "lock lost" || note "lock kept"\n`);
  fs.writeFileSync(path.join(dir, 'all.sh'), `bash ${dir}/import.sh & until grep -q began ${says} 2>/dev/null; do sleep 0.1; done
bash ${dir}/backup.sh "" 2>/dev/null || echo refused >> ${says}\nbash ${dir}/backup.sh turn; wait\n`);
  const r = spawnSync('bash', [path.join(dir, 'all.sh')], { encoding: 'utf8', timeout: 60_000, env: { PATH: process.env.PATH, BOX_MESSAGES: 'en' } });
  assert.deepEqual(fs.readFileSync(says, 'utf8').trim().split('\n'), ['began', 'refused', 'stop', 'lock turn', 'end turn', 'go on', 'lock kept'], r.stdout + r.stderr);
  assert.ok(!fs.existsSync(path.join(dir, 'turn')));
});
