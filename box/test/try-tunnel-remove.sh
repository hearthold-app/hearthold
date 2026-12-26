#!/usr/bin/env bash
# A phone removed while it downloads, with the real WireGuard, the real command and the real keeper of the keys. In a throwaway container
# (node:24-bookworm with wireguard-tools, iproute2, curl; NET_ADMIN and SYS_ADMIN), the code in /app: bash /app/box/test/try-tunnel-remove.sh
set -eu
APP=/app; cd /tmp; umask 077; FAIL=0; export S=/tmp/state L=/tmp/list/peers; mkdir -p $S /tmp/list
ns() { ip netns exec "$@"; }
row() { local ok=ok; case "$2" in $3) ;; *) ok=BAD; FAIL=1 ;; esac; printf '%-4s %-62s %s\n' $ok "$1" "${2:--}"; }
for n in door ph1 ph2; do ip netns add $n; ns $n ip link set lo up; wg genkey > $n.k; wg pubkey < $n.k > $n.p; done
ns door ip link add wg0 type wireguard; ns door wg set wg0 listen-port 51820 private-key door.k; ns door ip addr add 10.77.0.1/24 dev wg0; ns door ip link set wg0 up

# The real screen of the household, with its devices and its list; and a paper that takes for ever to download, 20 pieces per second.
cat > server.mjs <<'JS'
import http from 'node:http';
import { loadConfig } from '/app/src/config.mjs';
import { buildApp } from '/app/src/app.mjs';
import { createHome, parseHome } from '/app/src/home.mjs';
const [dir, list] = process.argv.slice(2), cfg = loadConfig({ demo: true }), app = buildApp(cfg, { log: () => {} });
const home = createHome({ home: { ...parseHome({ enabled: true }), state_dir: dir }, principals: app.principals, policy: cfg.policy, audit: app.audit, tunnelFile: list });
home.tunnel(); setInterval(home.tunnel, 15e3);
http.createServer((q, r) => { if (q.url === '/long') { const t = setInterval(() => r.write(`${Date.now()}\n`), 50); r.on('close', () => clearInterval(t)); } else home(q, r, new URL(q.url, 'http://x')); }).listen(8460, '0.0.0.0');
JS
cat > config.json <<JS
{ "home": { "enabled": true, "state_dir": "$S" }, "caldav": { "url": "http://127.0.0.1:1/" } }
JS
cat > code.mjs <<'JS'
import { Devices } from '/app/src/home.mjs';
console.log(new Devices(process.argv[2]).newCode(null, false, false, true));
JS
ns door node server.mjs $S $L > server.log 2>&1 & SERVER=$!
ns door sh $APP/box/lib/tunnel-keep.sh $L > keep.log 2>&1 & KEEP=$!
sleep 2
H=10.77.0.1:8460
pair() { # PHONE NUMBER: the code is typed at home (here: from the door itself), with the key of the phone
  local a; a=$(ns door curl -s -D $1.c -H "Origin: http://$H" -H 'Content-Type: application/json' -d "{\"code\":\"$(node code.mjs $S)\",\"key\":\"$(cat $1.p)\"}" http://$H/home/pair | sed -n 's/.*"address":"\([^"]*\)".*/\1/p')
  [ -n "$a" ] || { echo "no address given"; exit 1; }
  ip link add v$2 type veth peer name e0 netns $1; ip link set v$2 netns door; ns door ip addr add 10.200.$2.1/24 dev v$2; ns door ip link set v$2 up; ns $1 ip addr add 10.200.$2.2/24 dev e0; ns $1 ip link set e0 up
  ns $1 ip link add wg0 type wireguard; ns $1 wg set wg0 private-key $1.k peer "$(cat door.p)" endpoint 10.200.$2.1:51820 allowed-ips 10.77.0.1/32; ns $1 ip addr add $a/24 dev wg0; ns $1 ip link set wg0 up; sleep 2
}
page() { ns $1 curl -s -m 3 -o /dev/null -w '%{http_code}' http://$H/home/ || true; }
pair ph1 1; pair ph2 2
echo "== two phones"; row "the first" "$(page ph1)" 200; row "the second" "$(page ph2)" 200

gone() { # WHAT COMMAND…: while ph1 downloads
  local what=$1; shift
  ns ph1 curl -s -N http://$H/long > long.txt 2>/dev/null & local C=$!; sleep 2
  local before; before=$(wc -l < long.txt); local at; at=$(date +%s%3N); "$@" > remove.log 2>&1 || cat remove.log
  local done; done=$(date +%s%3N); sleep 4; local last; last=$(tail -1 long.txt); kill $C 2>/dev/null || true
  row "$what: it was downloading" "$([ "$before" -gt 20 ] && echo yes || echo no)" yes
  row "last piece received after the order" "$(( last - at )) ms, answer of the command after $(( done - at )) ms" '*'
  [ $((last - done)) -le 0 ] && row "nothing more once the command has answered" yes yes || row "nothing more once the command has answered" "no: $((last - done)) ms" yes
  row "the phone removed opens nothing" "$(page ph1)" 000; row "the other one still does" "$(page ph2)" 200
}
number() { node "$APP/src/cli.mjs" home devices --json --config config.json | node -e 'const l=JSON.parse(require("fs").readFileSync(0));const fs=require("fs");console.log(l.find((d)=>fs.readFileSync(`${process.argv[1]}/devices/${d.id}.json`,"utf8").includes(process.argv[2])).id)' $S "$(cat $1.p)"; }
box_remove() { HEARTHOLD_BOX_TUNNEL=$L node "$APP/src/cli.mjs" home remove "$1" --config config.json && ns door sh $APP/box/lib/tunnel-keep.sh $L check; }
echo "== removed on the box"; N=$(number ph1); gone "box devices remove" box_remove "$N"

echo "== what goes wrong must close"
kill $KEEP; sleep 1; N=$(number ph2); box_remove "$N"; row "the keeper of the keys is dead: the command does it itself" "$(page ph2)" 000
ns door sh $APP/box/lib/tunnel-keep.sh $L > keep.log 2>&1 & KEEP=$!
again() { wg genkey > $1.k; wg pubkey < $1.k > $1.p; local a; a=$(ns door curl -s -D $1.c -H "Origin: http://$H" -H 'Content-Type: application/json' -d "{\"code\":\"$(node code.mjs $S)\",\"key\":\"$(cat $1.p)\"}" http://$H/home/pair | sed -n 's/.*"address":"\([^"]*\)".*/\1/p'); ns $1 ip addr flush dev wg0; ns $1 wg set wg0 private-key $1.k; ns $1 ip addr add $a/24 dev wg0; sleep 2; }
again ph1; again ph2; row "both connected again, with new keys" "$(page ph1) $(page ph2)" '200 200'
leave() { ns ph1 curl -s -m 5 -b "$(sed -n 's/^set-cookie: \([^;]*\);.*/\1/Ip' ph1.c)" -H "Origin: http://$H" -H 'Content-Type: application/json' -d '{}' http://$H/home/leave; sleep 1.5; }
gone "« Ne plus relier », on the phone" leave
printf 'nonsense\n' >> $L; sleep 2; row "a damaged list: nobody" "$(page ph2)" 000
sleep 15; row "written again by Hearthold: back" "$(page ph2)" 200
kill $SERVER; ns door python3 -m http.server 8460 --bind 10.77.0.1 >/dev/null 2>&1 & sleep 2; row "Hearthold stopped, list still fresh" "$(ns ph2 curl -s -m 3 -o /dev/null -w '%{http_code}' http://$H/ || true)" 200
touch -d '2 minutes ago' $L; sleep 2; row "Hearthold stopped for more than a minute: nobody" "$(ns ph2 curl -s -m 3 -o /dev/null -w '%{http_code}' http://$H/ || true)" 000
rm $L; sleep 2; row "no list: nobody" "$(ns door wg show wg0 peers | wc -l)" 0
[ $FAIL = 0 ] && echo "ALL AS EXPECTED"; kill $(jobs -p) 2>/dev/null || true; exit $FAIL
