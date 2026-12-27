// Archive of the box attached to a release (box/scripts/bundle.sh), read by « box update ».
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';

const SCRIPT = new URL('../box/scripts/bundle.sh', import.meta.url).pathname;
const skip = process.platform !== 'linux' && 'GNU tar needed';
const IMAGE = `ghcr.io/hearthold-app/hearthold:9.9.9-alpha.1@sha256:${'a'.repeat(64)}`;
const run = (...a) => spawnSync('bash', [SCRIPT, ...a], { encoding: 'utf8' });

test('bundle: pins the image of its own version, holds what install.sh needs, and is reproducible', { skip }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bundle-'));
  for (const d of ['a', 'b']) { const r = run('9.9.9-alpha.1', IMAGE, path.join(dir, d)); assert.equal(r.status, 0, r.stderr); }
  const file = 'hearthold-box-9.9.9-alpha.1.tar.gz';
  assert.ok(fs.readFileSync(path.join(dir, 'a', file)).equals(fs.readFileSync(path.join(dir, 'b', file))), 'same input, same archive');
  assert.equal(spawnSync('tar', ['-xzf', path.join(dir, 'a', file), '-C', dir]).status, 0);
  const box = path.join(dir, 'hearthold-box-9.9.9-alpha.1');
  assert.equal(fs.readFileSync(path.join(box, 'VERSION'), 'utf8'), '9.9.9-alpha.1\n');
  const pins = (f) => fs.readFileSync(f, 'utf8').split('\n').filter((l) => /^[A-Z]/.test(l)).map((l) => l.split(/\s+/).slice(0, 2));
  const source = pins(new URL('../box/versions.lock', import.meta.url));
  assert.deepEqual(pins(path.join(box, 'versions.lock')), source.map(([n, i]) => [n, n === 'HEARTHOLD' ? IMAGE : i]), 'only the Hearthold line changes');
  const r = spawnSync('bash', [path.join(box, 'install.sh'), '--dry-run', '--install-dir', path.join(dir, 'installed'), '--ip', '192.168.1.10'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(fs.readFileSync(path.join(dir, 'installed/.env'), 'utf8').includes(`IMG_HEARTHOLD=${IMAGE}\n`), 'installs its own version');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('get.sh: checks the signature with the same cosign as « box update »', () => {
  const read = (f) => fs.readFileSync(new URL(`../box/${f}`, import.meta.url), 'utf8');
  assert.equal(read('get.sh').match(/^COSIGN=(.*)$/m)[1], read('versions.lock').match(/^COSIGN\s+\S+:(v[\d.]+)@/m)[1]);
});

// get.sh with a GitHub of its own: releases/ holds what can be downloaded, « curl » says what was asked for.
const OFF = ['api.github.com', 'releases.atom'];
function installer({ have, published = [], bad = [], cut = '', tags = [] }) {
  const T = fs.mkdtempSync(path.join(os.tmpdir(), 'get-')), opt = path.join(T, 'opt'), command = path.join(T, 'box'), data = path.join(T, 'data');
  const exe = (f, text) => fs.writeFileSync(path.join(T, 'bin', f), `#!/bin/bash\n${text}\n`, { mode: 0o755 });
  const lock = (pg) => `POSTGRES docker.io/library/postgres:${pg}-alpine@sha256:00\n`;
  for (const d of ['bin', 'releases', 'data']) fs.mkdirSync(path.join(T, d));
  if (have !== undefined) {
    fs.mkdirSync(path.join(opt, 'src'), { recursive: true });
    fs.writeFileSync(path.join(opt, 'state.env'), `DATA_DIR=${data}\n`);
    fs.writeFileSync(path.join(opt, 'src/install.sh'), 'echo "COPY $*"\n'); fs.writeFileSync(path.join(opt, 'src/VERSION'), `${have}\n`); fs.writeFileSync(path.join(opt, 'src/versions.lock'), lock(17));
  }
  for (const [v, pg = 17] of published) {
    const name = `hearthold-box-${v}`, from = path.join(T, 'pack', name); fs.mkdirSync(from, { recursive: true });
    fs.writeFileSync(path.join(from, 'install.sh'), `echo "RELEASE ${v} $*"\n`); fs.writeFileSync(path.join(from, 'versions.lock'), lock(pg));
    assert.equal(spawnSync('tar', ['-czf', path.join(T, 'releases', `${name}.tar.gz`), '-C', path.join(T, 'pack'), name]).status, 0);
    fs.writeFileSync(path.join(T, 'releases', `${name}.tar.gz.sigstore.json`), bad.includes(v) ? 'BAD' : 'GOOD');
  }
  const cosign = '#!/bin/bash\nwhile [ $# -gt 0 ]; do [ "$1" != --bundle ] || grep -qx GOOD "$2" || exit 1; shift; done\n';
  fs.writeFileSync(path.join(T, 'releases/cosign'), cosign);
  exe('id', 'echo 0');
  exe('curl', `out=; for a; do url=$a; done; while [ $# -gt 0 ]; do [ "$1" != -o ] || out=$2; shift; done
echo "ASKED $url" >&2; case "$url" in ${[cut || 'nothing is cut'].flat().map((c) => `*"${c}"*`).join('|')}) exit 6 ;; */releases\\?*) cat "${T}/list"; exit ;; */releases.atom) cat "${T}/atom"; exit ;; */cosign-linux-*) cat "${T}/releases/cosign" > "$out"; exit ;; esac
cat "${T}/releases/\${url##*/}" > "$out"`);
  fs.writeFileSync(path.join(T, 'list'), published.flatMap(([v]) => ['', '.sigstore.json'].map((e) => `"browser_download_url": "https://github.com/hearthold-app/hearthold/releases/download/v${v}/hearthold-box-${v}.tar.gz${e}"`)).join('\n'));
  fs.writeFileSync(path.join(T, 'atom'), [...published.map(([v]) => v), ...tags].map((v) => `<link rel="alternate" type="text/html" href="https://github.com/hearthold-app/hearthold/releases/tag/v${v}"/>\n<content>&lt;a href=&quot;https://github.com/hearthold-app/hearthold/releases/tag/v99.0.0&quot;</content>`).join('\n'));
  let src = fs.readFileSync(new URL('../box/get.sh', import.meta.url), 'utf8');
  const places = 'HAVE=/opt/hearthold-box BOX_COMMAND=/usr/local/bin/box'; assert.ok(src.includes(places));
  src = src.replace(places, `HAVE=${opt} BOX_COMMAND=${command}`).replace(/^(COSIGN_(?:AMD|ARM)64)=.*$/gm, `$1=${createHash('sha256').update(cosign).digest('hex')}`);
  fs.writeFileSync(path.join(T, 'get.sh'), src);
  const get = (env = {}) => {
    const r = spawnSync('bash', [path.join(T, 'get.sh'), '--apps', 'wallos'], { encoding: 'utf8', input: '', env: { ...process.env, HEARTHOLD_VERSION: '', BOX_MESSAGES: 'en', TMPDIR: T, PATH: `${T}/bin:${process.env.PATH}`, ...env } });
    assert.deepEqual(fs.readdirSync(T).filter((f) => f.startsWith('tmp.')), [], 'nothing left in the temporary folder');
    const said = r.stdout + r.stderr; return { code: r.status, said, ran: (/^(COPY|RELEASE \S+) --apps wallos$/m.exec(said) || [])[1], asked: said.includes('ASKED') };
  };
  return { get, command, opt, data, end: () => fs.rmSync(T, { recursive: true, force: true }) };
}
const A = '0.12.0-alpha.1', B = '0.12.1-alpha.1', C = '0.12.10-alpha.1';

test('get.sh: a new machine gets the highest version, or the one asked for; a finished box is left alone', { skip }, () => {
  const t = installer({ published: [[C], [A], [B]] });
  assert.equal(t.get().ran, `RELEASE ${C}`); assert.equal(t.get({ HEARTHOLD_VERSION: A }).ran, `RELEASE ${A}`);
  let r = t.get({ HEARTHOLD_VERSION: '../x' }); assert.equal(r.code, 1); assert.equal(r.asked, false);
  fs.writeFileSync(t.command, ''); r = t.get(); assert.equal(r.code, 1); assert.match(r.said, /already has a box/); assert.equal(r.asked, false);
  t.end();
  const none = installer({ cut: OFF }); r = none.get(); assert.equal(r.code, 1); assert.match(r.said, /cannot be reached/); assert.equal(r.ran, undefined); none.end();
});

test('get.sh: an installation stopped half-way goes on with a newer version, never with an older one by itself', { skip }, () => {
  for (const [have, published, ran] of [[A, [[A], [B]], `RELEASE ${B}`], [B, [[A], [B]], 'COPY'], [C, [[A], [B]], 'COPY'], ['0.12.1', [[B]], 'COPY'], ['', [[B]], 'COPY'], [A, [], 'COPY']]) {
    const t = installer({ have, published }), r = t.get(); assert.equal(r.code, 0, r.said); assert.equal(r.ran, ran, `${have}: ${r.said}`); assert.match(r.said, /already begun/); t.end();
  }
  const t = installer({ have: B, published: [[A], [B]] });
  assert.equal(t.get({ HEARTHOLD_VERSION: A }).ran, `RELEASE ${A}`, 'asked for: an older one too');
  const same = t.get({ HEARTHOLD_VERSION: B }); assert.equal(same.ran, 'COPY'); assert.equal(same.asked, false);
  fs.rmSync(path.join(t.opt, 'src'), { recursive: true }); assert.equal(t.get().ran, `RELEASE ${B}`, 'no copy left: from the beginning'); t.end();
});

test('get.sh: without GitHub the copy goes on, and says so; not when a version is asked for', { skip }, () => {
  for (const cut of [OFF, `${B}.tar.gz`, '.sigstore.json', 'cosign-linux']) {
    const t = installer({ have: A, published: [[A], [B]], cut }), r = t.get(); assert.equal(r.code, 0, r.said); assert.equal(r.ran, 'COPY', r.said); assert.match(r.said, /version already here/);
    if (cut !== OFF) { const one = t.get({ HEARTHOLD_VERSION: B }); assert.equal(one.code, 1); assert.equal(one.ran, undefined); }
    t.end();
  }
});

test('get.sh: when GitHub limits its API, the public feed gives the version, never one without its files', { skip }, () => {
  const t = installer({ published: [[A], [C], [B]], tags: ['0.13.0'], cut: 'api.github.com' }), r = t.get(); assert.equal(r.code, 0, r.said); assert.equal(r.ran, `RELEASE ${C}`, r.said); t.end();
  const no = installer({ published: [[B]], bad: [B], cut: 'api.github.com' }), s = no.get(); assert.equal(s.code, 1); assert.match(s.said, /signature of this archive is not valid/); no.end();
  const bare = installer({ tags: ['0.13.0'], cut: 'api.github.com' }), q = bare.get(); assert.equal(q.code, 1); assert.equal(q.ran, undefined); bare.end();
});

test('get.sh: a signature that is not valid stops everything, copy or not', { skip }, () => {
  for (const have of [undefined, A]) { const t = installer({ have, published: [[B]], bad: [B] }), r = t.get(); assert.equal(r.code, 1); assert.match(r.said, /signature of this archive is not valid/); assert.equal(r.ran, undefined); t.end(); }
});

test('get.sh: data kept from another PostgreSQL stays with the version that reads it', { skip }, () => {
  const t = installer({ have: A, published: [[B, 18]] });
  assert.equal(t.get().ran, `RELEASE ${B}`, 'no database yet');
  fs.mkdirSync(path.join(t.data, 'paperless/db'), { recursive: true });
  let r = t.get(); assert.equal(r.ran, 'COPY'); assert.match(r.said, /cannot read the databases/);
  r = t.get({ HEARTHOLD_VERSION: B }); assert.equal(r.code, 1); assert.equal(r.ran, undefined); t.end();
});

test('Ctrl+C stops the installation, although « docker compose » ends by itself on it', { skip }, async () => {
  for (const [file, stop] of [['get.sh', 'stopped'], ['install.sh', "'exit 130'"]]) assert.ok(fs.readFileSync(new URL(`../box/${file}`, import.meta.url), 'utf8').includes(`trap ${stop} INT`), file);
  const src = fs.readFileSync(new URL('../box/install.sh', import.meta.url), 'utf8');
  const pull = /^pull_images\(\) \{\n[\s\S]*?^\}$/m.exec(src)[0], line = /^ *trap 'exit 130' INT.*$/m.exec(src)[0];
  const child = spawn('bash', ['-c', `set -euo pipefail\nsay() { echo "$@"; }; die() { exit 1; }\ncompose() { bash -c 'trap "exit 130" INT; echo READY; for i in {1..100}; do sleep 0.1; done'; }\n${pull}\n${line}\npull_images`], { detached: true });
  let said = ''; child.stdout.on('data', (d) => { said += d; if (String(d).includes('READY')) process.kill(-child.pid, 'SIGINT'); });
  const code = await new Promise((done) => child.on('close', done));
  assert.equal(code, 130); assert.doesNotMatch(said, /trying again/);
});

test('bundle: refuses an image without digest and a malformed version', { skip }, () => {
  const out = path.join(os.tmpdir(), 'bundle-refused');
  assert.notEqual(run('9.9.9', 'ghcr.io/hearthold-app/hearthold:9.9.9', out).status, 0);
  assert.notEqual(run('../9.9.9', IMAGE, out).status, 0);
  assert.ok(!fs.existsSync(out), 'nothing written');
});

// The functions that look for a release, taken out of update.sh, with a « curl » that answers what the test says.
test('box update: when GitHub limits its API, the public feed gives the newer versions; unsure, it says so and forgets none', { skip }, () => {
  const src = fs.readFileSync(new URL('../box/lib/update.sh', import.meta.url), 'utf8'), find = (re) => { const m = src.match(re); assert.ok(m, String(re)); return m[0]; };
  const code = [/^newer\(\) .*$/m, /^offline\(\) .*$/m, /^releases\(\) \{[\s\S]*?^\}$/m, /^followed\(\) \{[\s\S]*?^\}$/m, /^latest\(\) \{[\s\S]*?^\}$/m].map(find).join('\n');
  const look = (from, tags, files, { api = 403, feed } = {}) => {
    const T = fs.mkdtempSync(path.join(os.tmpdir(), 'update-'));
    fs.writeFileSync(path.join(T, 'atom'), feed ?? tags.map((v) => `<link rel="alternate" type="text/html" href="https://github.com/hearthold-app/hearthold/releases/tag/v${v}"/>\n<content>&lt;a href=&quot;https://github.com/hearthold-app/hearthold/releases/tag/v99.0.0&quot;</content>`).join('\n'));
    fs.writeFileSync(path.join(T, 'curl'), `#!/bin/bash\nfor u; do :; done\ncase "$u" in *api.github.com*) printf '{}\\n${api}' ;; *.atom) cat ${T}/atom ;; ${Object.entries(files).map(([f, c]) => `*/hearthold-box-${f}) printf ${c} ;;`).join(' ')} *) printf 404 ;; esac\n`, { mode: 0o755 });
    const r = spawnSync('bash', ['-c', `set -euo pipefail; PATH=${T}:$PATH OFFLINE=75 REPO=hearthold-app/hearthold WORK=${T} FROM=${from}\n${code}\nlist=$(releases) || exit $?; echo "all:" $list; echo "best:" $(latest)`], { encoding: 'utf8' });
    const online = fs.existsSync(path.join(T, 'auto.online')); fs.rmSync(T, { recursive: true, force: true }); return { code: r.status, out: r.stdout, err: r.stderr, online };
  };
  const both = (v, c = 200) => ({ [`${v}.tar.gz`]: c, [`${v}.tar.gz.sigstore.json`]: c }), V = ['0.15.1-alpha.1', '0.15.0-alpha.1', '0.14.1-alpha.1'];
  for (const api of [403, 429]) { const r = look(V[2], V, { ...both(V[0]), ...both(V[1]), ...both(V[2]) }, { api }); assert.equal(r.code, 0, r.err); assert.equal(r.out, `all: ${V[0]} ${V[1]}\nbest: ${V[0]}\n`); assert.ok(r.online, 'GitHub was reached'); }
  let r = look(V[2], V, { [`${V[0]}.tar.gz`]: 200, ...both(V[1]) }); assert.equal(r.out, `all: ${V[1]}\nbest: ${V[1]}\n`, 'no signature: not a version to install');
  r = look(V[2], V, { ...both(V[0], 503), ...both(V[1]) }); assert.equal(r.code, 75, 'unsure'); assert.ok(!r.online);
  r = look(V[0], V, {}); assert.equal(r.code, 0, r.err); assert.equal(r.out, 'all:\nbest:\n', 'nothing newer');
  r = look('1.0.0', ['1.1.0-alpha.1'], both('1.1.0-alpha.1')); assert.equal(r.out, 'all:\nbest:\n', 'no pre-release for a box that is not on one');
  r = look(V[2], V, {}, { feed: '<html>sign in to this network</html>' }); assert.equal(r.code, 75, 'another page instead of the feed'); assert.match(r.err, /limits the requests/); assert.ok(!r.online);
});
