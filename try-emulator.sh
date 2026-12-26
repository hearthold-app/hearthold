#!/usr/bin/env bash
# The box in a network of its own, reached through WireGuard only; the phone is the emulator. Every key is made here and thrown away.
set -eu
D=$(mktemp -d); W=$PWD; PKG=org.hearthold.trial
( umask 077; openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -keyout "$D/server.pem" -out "$D/server.crt" -days 2 -subj /CN=box -addext "subjectAltName=IP:10.77.0.1" 2>/dev/null; wg genkey > "$D/box.k"; wg genkey > "$D/ph.k" )
B=$(wg pubkey < "$D/box.k"); P=$(wg pubkey < "$D/ph.k"); NODE=$(command -v node)
b() { sudo ip netns exec box "$@"; }
sudo ip netns add box; sudo ip link add v0 type veth peer name v1 netns box
sudo ip addr add 10.200.0.1/24 dev v0; sudo ip link set v0 up
b ip addr add 10.200.0.2/24 dev v1; b ip link set v1 up; b ip link set lo up
sudo install -D -o root -g root -m 600 "$D/box.k" /etc/wireguard/trial-box.k   # as root, wg could not open a key kept in /tmp
b ip link add wg0 type wireguard; b wg set wg0 listen-port 51820 private-key /etc/wireguard/trial-box.k peer "$P" allowed-ips 10.77.0.2/32
b ip addr add 10.77.0.1/24 dev wg0; b ip link set wg0 up
b "$NODE" "$W/box/server.mjs" 10.77.0.1 "$D" > "$D/server.log" 2>&1 &
sleep 2
T() { b wg show wg0 transfer | awk '{print $2+$3}'; }
seen() { adb logcat -d -s TRIAL:I | sed -n 's/.*TRIAL *: //p'; }
until_seen() { for _ in $(seq 60); do seen | grep -q "$1" && return 0; sleep 1; done; echo "NOT SEEN: $1"; FAIL=1; }
start() { adb shell am force-stop $PKG; adb logcat -c; adb shell am start -W -n $PKG/.Main --es own "$(cat "$D/ph.k")" --es box "$B" --es endpoint 10.200.0.2:51820 --es address 10.77.0.2 --es target 10.77.0.1:8444 --es cert "$(openssl x509 -in "$D/server.crt" -outform der | base64 -w0)" >/dev/null; }
FAIL=
adb install -r app/app/build/outputs/apk/debug/app-debug.apk; adb install -r app/othervpn/build/outputs/apk/debug/othervpn-debug.apk
echo "== permissions asked"; adb shell dumpsys package $PKG | grep -A8 "requested permissions" | grep android.permission
echo "== without the tunnel"; adb shell 'echo | nc -w 5 10.77.0.1 8444 && echo REACHED || echo "not reachable"'
echo "== first start"; start; until_seen "« received 300000 »"; seen
adb exec-out screencap -p > "$W/out/page.png"
echo "== another VPN holds the phone"
adb shell appops set org.hearthold.othervpn ACTIVATE_VPN allow; adb logcat -c; adb shell am start -W -n org.hearthold.othervpn/.Main >/dev/null; until_seen "other vpn established true"; seen
start; until_seen "« received 300000 »"; seen; adb shell dumpsys connectivity | grep -o "VPN CONNECTED[^,]*" | head -2 || true; adb shell ip -br addr show tun0 || true
echo "== at rest, open: bytes in 120 s"; sleep 15; A=$(T); sleep 120; echo $(( $(T) - A ))
echo "== in the background, application closed"; adb shell input keyevent HOME; adb shell am kill $PKG; sleep 2; adb shell pidof $PKG || echo "no process"
A=$(T); adb logcat -c; adb shell cmd jobscheduler run -f $PKG 1; until_seen "background request 200"; seen; echo "bytes of one check: $(( $(T) - A ))"
echo "== asleep (Doze)"; adb shell am kill $PKG; adb shell dumpsys battery unplug; adb shell input keyevent SLEEP; adb shell dumpsys deviceidle force-idle; adb logcat -c; adb shell cmd jobscheduler run -f $PKG 1 || true; sleep 25; seen; adb shell dumpsys deviceidle unforce; adb shell dumpsys battery reset; adb shell input keyevent WAKEUP
echo "== phone removed from the box"; b wg set wg0 peer "$P" remove; start; until_seen "own request failed"; sleep 20; seen
echo "== what the box saw"; sort "$D/server.log" | uniq -c
sudo rm -f /etc/wireguard/trial-box.k; rm -rf "$D"; [ -z "$FAIL" ]
