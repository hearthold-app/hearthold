#!/usr/bin/env bash
# The access away from home on a real box, on a closed network: the phone is a network namespace of this machine. As root:
#   box/test/e2e-tunnel.sh IMAGE [after-reboot]
# « after-reboot »: only what must come back by itself, on the box left by a first run with KEEP=1, once the machine has restarted.
set -euo pipefail
export BOX_MESSAGES=en; systemctl set-environment BOX_MESSAGES=en 2>/dev/null || true
IMAGE=${1:?Hearthold image to test}
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd) BOX=/opt/hearthold-box W=/root/e2e-tunnel UNIT=hearthold-box-tunnel.service DOOR=hearthold-box-phones-1
fail() { echo "FAIL: $*" >&2; journalctl -u "$UNIT" -n 30 --no-pager -o cat >&2 || true; docker logs --tail 20 "$DOOR" >&2 || true; exit 1; }
ok() { echo "ok - $*"; }
ms() { date +%s%3N; }
main() { systemctl show -p MainPID --value "$UNIT"; }
ns() { ip netns exec "$@"; }
door() { nsenter --net="$(docker inspect -f '{{.NetworkSettings.SandboxKey}}' "$DOOR")" "$@"; }
H=https://10.77.0.1:8460
page() { ns "$1" curl -sk -m 3 -o /dev/null -w '%{http_code}' "${@:3}" "$H${2:-/home/}" || true; }
back() { # PHONE SECONDS WHAT
  local a; a=$(ms); for _ in $(seq $(( $2 * 2 ))); do [ "$(page "$1")" != 200 ] || { ok "$3: back after $(( ($(ms) - a) / 1000 )) s"; return 0; }; sleep 0.5; done; fail "$3: not back after $2 s"
}
road() { # PHONE NUMBER: a cable to the machine, with nothing else on it
  ip netns add "$1"; ns "$1" ip link set lo up; ip link add "v$2" type veth peer name e0 netns "$1"; ip addr add "10.99.$2.1/24" dev "v$2"; ip link set "v$2" up
  ns "$1" ip addr add "10.99.$2.2/24" dev e0; ns "$1" ip link set e0 up
}
plug() { # PHONE NUMBER: its end of the tunnel, that sends EVERYTHING into it, as a phone that tries to go further would
  ns "$1" ip link add wg0 type wireguard; ns "$1" wg set wg0 private-key "$W/$1.k" peer "$(wg pubkey < "$BOX/secrets/tunnel_key")" endpoint "10.99.$2.1:51820" allowed-ips 0.0.0.0/0
  ns "$1" ip addr add "$(cat "$W/$1.a")/24" dev wg0; ns "$1" ip link set wg0 up; ns "$1" ip route add default dev wg0
}
if [ "${2:-}" = after-reboot ]; then
  if ip netns del ph1 2>/dev/null; then sleep 1; fi; road ph1 1; plug ph1 1; back ph1 240 "the machine has restarted"; box tunnel status
  archive() { # VERSION [LINE ADDED TO install.sh]: prints the archive
    local d="hearthold-box-$1"; mkdir -p "$W/$1"; "$HERE/scripts/bundle.sh" "$1" "ghcr.io/hearthold-app/hearthold:$1@sha256:$(printf '0%.0s' $(seq 64))" "$W/$1" >/dev/null; tar -xzf "$W/$1/$d.tar.gz" -C "$W/$1"
    sed -i "s|^HEARTHOLD .*|HEARTHOLD  $IMAGE  # test|" "$W/$1/$d/versions.lock"; [ -z "${2:-}" ] || printf '%s\n' "$2" >> "$W/$1/$d/install.sh"
    tar -czf "$W/$1/$d.tar.gz" -C "$W/$1" "$d"; echo "$W/$1/$d.tar.gz"
  }
  same() { cat "$BOX/secrets/tunnel_key" "$BOX/tunnel.env"; box devices list --json </dev/null | grep -oE '"id": *"[^"]*"' | sort; }
  n=$(date +%s); before=$(same); A=$(archive "90.0.0-alpha.$n" 'exit 1')
  rm -f "$W/done"; (while [ ! -e "$W/done" ]; do echo "$(page ph1) $(cat "$BOX/.update/phase" 2>/dev/null || true)"; sleep 0.5; done) > "$W/during" &
  ! box update --yes --unsigned --archive "$A" > "$W/update1.log" 2>&1 || fail "a broken update passes for a good one"
  back ph1 240 "an update that fails, undone"; [ "$(same)" = "$before" ] || fail "an update undone: the tunnel or the phones changed"
  n=$((n + 1)); A=$(archive "90.0.0-alpha.$n")
  for _ in $(seq 60); do [ "$(docker inspect -f '{{.State.Health.Status}}' hearthold-box-hearthold-1)" != healthy ] || break; sleep 1; done   # just put back: « box update » refuses a box that is still starting
  old=$(main)
  box update --yes --unsigned --archive "$A" > "$W/update2.log" 2>&1 || { tail -30 "$W/update2.log"; fail "box update"; }; touch "$W/done"
  ! grep -E '^200 (installing|restoring|restored)' "$W/during" >&2 || fail "box update: a phone comes in before the new version is checked"
  [ "$(main)" != "$old" ] || fail "box update: the former program of the tunnel still runs"
  back ph1 240 "box update"; [ "$(same)" = "$before" ] || fail "box update: the tunnel or the phones changed"
  grep -q "90.0.0-alpha.$n" "$BOX/state.env" || fail "box update: not the new version"
  if [ "$(page ph1 /mcp)" != 404 ] || [ "$(systemctl is-enabled "$UNIT")" != enabled ]; then fail "box update: the door gives more, or will not come back"; fi
  ok "box update: same key, same phones, nobody before it was checked"; echo "all good"; exit 0
fi

rm -rf "$W"; mkdir -m 700 "$W"; for p in ph1 ph2 ph3; do ip netns del $p 2>/dev/null || true; done
"$HERE/install.sh" --yes --lang fr --apps radicale --hearthold-image "$IMAGE" > "$W/install.log" 2>&1 || { tail -30 "$W/install.log"; fail install; }
IP=$(sed -n 's/^BOX_IP=//p' "$BOX/.env") DATA=$(sed -n 's/^DATA_DIR=//p' "$BOX/.env") CA=(--cacert "$BOX/home/hearthold-box-root.crt")
listens() { ss -Hlun 'sport = :51820' | grep -q .; }
[ "$(box tunnel status)" = off ] || fail "not off at first"
if listens || [ -e "$BOX/secrets/tunnel_key" ] || docker inspect "$DOOR" >/dev/null 2>&1; then fail "something of the tunnel exists before it is turned on"; fi
! box devices add --away --json </dev/null >/dev/null 2>&1 || fail "--away accepted without a tunnel"
ok "off at first: no port, no key, no container, no phone from outside"

box tunnel on --at 10.99.1.1 || fail "box tunnel on"
for _ in $(seq 30); do ! box tunnel status 2>/dev/null | grep -q ': 0 phone' || break; sleep 1; done; box tunnel status | grep -q ': 0 phone' || fail "status: $(box tunnel status)"; listens || fail "no UDP port"
pair() { # PHONE NUMBER
  local code; wg genkey > "$W/$1.k"; code=$(box devices add --away --json 2>/dev/null </dev/null | sed -n 's/.*"code":"\([^"]*\)".*/\1/p'); [ -n "$code" ] || fail "no code with --away"
  curl -fsS "${CA[@]}" -D "$W/$1.c" -H "Origin: https://$IP:8444" -H 'Content-Type: application/json' -d "{\"code\":\"$code\",\"key\":\"$(wg pubkey < "$W/$1.k")\"}" "https://$IP:8444/home/pair" | sed -n 's/.*"address":"\([^"]*\)".*/\1/p' > "$W/$1.a"
  [ -s "$W/$1.a" ] || fail "no address given to $1"; road "$1" "$2"; plug "$1" "$2"
}
pair ph1 1; pair ph2 2; back ph1 60 "first phone connected"; back ph2 60 "second phone connected"
road ph3 3; wg genkey > "$W/ph3.k"; echo 10.77.0.9 > "$W/ph3.a"; plug ph3 3; [ "$(page ph3)" = 000 ] || fail "a phone the box does not know comes in"
ok "a phone the box does not know gets nothing"
[ "$(page ph1 /mcp) $(page ph1 /health) $(page ph1 /) $(page ph1 /home/ -H 'Authorization: Bearer x')" = '404 404 404 404' ] || fail "the door gives more than the screen"
for p in //home/health //home/calendar.ics //home/mcp '/home/..%2fhealth' '/home/%2e%2e/health' '/home/../health'; do
  c=$(page ph1 "$p" --path-as-is); case "$c" in 400|404) ;; *) fail "the door lets « $p » through: $c" ;; esac
done
files() { find "$DATA/caddy-phones" -type f | wc -l; }
n=$(files); for i in $(seq 40); do ns ph1 curl -sk -m 3 -o /dev/null --resolve "x$i.example:8460:10.77.0.1" "https://x$i.example:8460/home/" || true; done
[ "$(files)" = "$n" ] || fail "a phone has certificates made: $n files, then $(files)"
[ -z "$(door ip route show default)" ] || fail "the door has a way out to the Internet"
ok "twisted paths refused, no certificate made on demand, no way out for the door"
for t in "$IP:443" "$IP:8443" "$IP:22" $(docker ps -q | xargs docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}} {{end}}' | tr ' ' '\n' | grep . | sed 's/$/:8000/; p; s/:8000$/:443/; p; s/:443$/:8765/'); do
  ! ns ph1 timeout 1 bash -c "exec 3<>/dev/tcp/${t%:*}/${t#*:}" 2>/dev/null || fail "the phone reaches $t through the tunnel"
done
! ns ph1 ping -c1 -W1 10.77.0.3 >/dev/null 2>&1 || fail "one phone reaches the other"
ok "the screen only: neither /mcp, nor the machine, nor another container, nor the other phone"

watch_closed() { # SECONDS: prints the time until wg0 is no longer in the door
  local a; a=$(ms); while door ip link show wg0 >/dev/null 2>&1; do [ $(( $(ms) - a )) -lt $(( $1 * 1000 )) ] || return 1; sleep 0.02; done; echo "$(( $(ms) - a )) ms"
}
kill -9 "$(main)"; t=$(watch_closed 10) || fail "kill -9: the tunnel stays open"; ok "kill -9: closed after $t"; back ph1 60 "after kill -9"
kill -STOP "$(main)"; t=$(watch_closed 90) || fail "stuck: the tunnel stays open"; ok "stuck (SIGSTOP): closed after $t"; back ph1 60 "after being stuck"
systemctl stop "$UNIT"; ! door ip link show wg0 >/dev/null 2>&1 || fail "stopped: open"; ! listens || fail "stopped: port open"; ok "stopped: closed"; systemctl start "$UNIT"; back ph1 60 "started again"
docker restart -t 2 "$DOOR" >/dev/null; back ph1 120 "container of the door restarted"
docker restart -t 2 hearthold-box-hearthold-1 >/dev/null; back ph1 120 "Hearthold restarted"
systemctl restart docker; back ph1 360 "Docker restarted"
"$HERE/install.sh" --yes --hearthold-image "$IMAGE" > "$W/again.log" 2>&1 || { tail -30 "$W/again.log"; fail "installed again"; }
back ph1 180 "installed again (what an update does)"; [ "$(page ph2)" = 200 ] || fail "second phone lost"

sleep 10; a=$(systemctl show -p CPUUsageNSec --value "$UNIT"); sleep 60; b=$(systemctl show -p CPUUsageNSec --value "$UNIT")
ok "at rest: $(( (b - a) / 1000000 )) ms of processor per minute, $(( $(systemctl show -p MemoryCurrent --value "$UNIT") / 1048576 )) MB"

docker stop -t 2 hearthold-box-hearthold-1 >/dev/null; sleep 80; [ "$(door wg show wg0 peers | wc -l)" = 0 ] || fail "Hearthold stopped for more than a minute: phones still allowed"
docker start hearthold-box-hearthold-1 >/dev/null; ok "Hearthold stopped for more than a minute: nobody"; back ph1 120 "Hearthold started again"
nobody() { for _ in $(seq 25); do [ "$(door wg show wg0 peers | wc -l)" != 0 ] || return 0; sleep 1; done; return 1; }
id=$(grep -lF "$(wg pubkey < "$W/ph2.k")" "$DATA"/hearthold/home/devices/*.json 2>/dev/null || grep -rlF "$(wg pubkey < "$W/ph2.k")" "$DATA/hearthold" --include='*.json' | head -1); id=$(basename "$id" .json)
box devices remove "$id" >/dev/null || fail "box devices remove"; [ "$(page ph2)" = 000 ] || fail "the phone removed still comes in"; [ "$(page ph1)" = 200 ] || fail "the other phone lost"
ok "a phone removed: gone when the command answers, the other one stays"
# 30 days without being opened at home: the time is put back in the file of the phone. Through the tunnel, nothing starts them again.
D=$(grep -rlF "$(wg pubkey < "$W/ph1.k")" "$DATA/hearthold" --include='*.json' | head -1); D=${D%.json}.home; [ -s "$D" ] || fail "paired at home: no date of it"
cookie=$(sed -n 's/^[Ss]et-[Cc]ookie: *\([^;]*\).*/\1/p' "$W/ph1.c" | tr -d '\r'); [ -n "$cookie" ] || fail "no cookie"
days() { local t; t=$(( $(ms) - $1 * 86400000 )); printf '{"at":%s,"last":%s}' "$t" "$(( $(ms) - ${2:-0} ))" > "$D"; }
outside() { ns ph1 curl -sk -m 5 -b "$cookie" "$@" "$H/home/data"; }
days 29; for h in "X-Forwarded-For: $IP" "Forwarded: for=$IP" "X-Real-IP: $IP"; do outside -H "$h" | grep -q '"soon":true' || fail "29 days: not warned, or prolonged from outside by « $h »"; done
[ "$(page ph1)" = 200 ] || fail "29 days: already closed"
days 31; nobody || fail "31 days without being opened at home: still allowed"; [ "$(page ph1)" = 000 ] || fail "31 days: the phone still comes in"
curl -fsS "${CA[@]}" -b "$cookie" "https://$IP:8444/home/data" | grep -q '"away":{"until":"[0-9-]*"}' || fail "opened at home: the days do not start again"
back ph1 30 "31 days away, then opened at home"
days 1 -7200000; nobody || fail "the clock put back two hours: still allowed"; curl -fsS "${CA[@]}" -b "$cookie" -o /dev/null "https://$IP:8444/home/data"; back ph1 30 "the clock put back, then opened at home"
# What Hearthold writes is read by root: taken over, it must neither hold the service nor open the tunnel.
L="$DATA/hearthold/tunnel-peers"; pid=$(main)
for w in pipe link hole; do
  back ph1 120 "a good list, before the $w" ; docker pause hearthold-box-hearthold-1 >/dev/null   # each trap starts with a phone inside
  rm -f "$L"; case $w in pipe) mkfifo "$L" ;; link) ln -s /dev/zero "$L" ;; hole) truncate -s 200G "$L" ;; esac
  nobody || fail "list made a $w: still open"
  timeout 30 bash "$BOX/lib/tunnel.sh" check || fail "list made a $w: check says no, or never ends"
  sleep 35; [ "$(main)" = "$pid" ] || fail "list made a $w: the service was stuck, and killed after 30 s"
  rm -f "$L"; docker unpause hearthold-box-hearthold-1 >/dev/null
done
ok "a list made a pipe, a link or endless: nobody, and the service goes on"; back ph1 120 "a good list again"
# A tool that fails must never make « removed » be said.
broken() { printf '#!/bin/sh\necho "dial unix /var/run/docker.sock: connect: no such file or directory" >&2\nexit 1\n' > "/usr/local/sbin/$1"; chmod 755 "/usr/local/sbin/$1"; }
for w in wg docker 'wg ip'; do   # « ip » alone: wg still tells who has a key, so the answer is known
  kill -STOP "$(main)"; for x in $w; do broken "$x"; done; hash -r; r=0; bash "$BOX/lib/tunnel.sh" check >/dev/null 2>&1 || r=$?; for x in $w; do rm -f "/usr/local/sbin/$x"; done; hash -r; kill -CONT "$(main)" 2>/dev/null || true
  [ "$r" != 0 ] || fail "$w fails, and the command says the phone is out"
  back ph1 120 "$w failed, the command said so, and works again"
done
[ -z "${KEEP:-}" ] || { echo "box left as it is"; exit 0; }

box tunnel off || fail "box tunnel off"
[ "$(page ph1)" = 000 ] || fail "off: still open"
! listens || fail "off: port open"
for x in "$BOX/secrets/tunnel_key" "$BOX/tunnel.env" "$DATA/hearthold/tunnel-peers" "$DATA/caddy-phones" "/etc/systemd/system/$UNIT"; do [ ! -e "$x" ] || fail "off: $x is still there"; done
! docker inspect "$DOOR" >/dev/null 2>&1 || fail "off: the container is still there"
! grep -rqF "$(wg pubkey < "$W/ph1.k")" "$DATA/hearthold" || fail "off: the key of the phone is still there"
[ "$(box tunnel status)" = off ] || fail "off: status"
c=$(sed -n 's/^set-cookie: \([^;]*\);.*/\1/Ip' "$W/ph1.c"); [ "$(curl -s "${CA[@]}" -b "$c" -o /dev/null -w '%{http_code}' "https://$IP:8444/home/data")" = 200 ] || fail "off: the phone is no longer connected at home"
ok "off: interface, service, container, keys, all gone; the phone stays connected at home"
box tunnel on --at 10.99.1.1 >/dev/null; for _ in $(seq 30); do ! box tunnel status >/dev/null 2>&1 || break; sleep 1; done; sleep 20; if ! box tunnel status | grep -q ': 0 phone' || [ "$(page ph1)" != 000 ]; then fail "on again: closed, or a former key comes in"; fi; ok "on again: the former keys open nothing"
box uninstall --yes >/dev/null 2>&1 || fail uninstall
if listens || [ -e "/etc/systemd/system/$UNIT" ]; then fail "uninstalled: something is left"; fi; ok "uninstalled: closed"
echo "all good"
