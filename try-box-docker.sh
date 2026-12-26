#!/usr/bin/env bash
# The limit of the box with the real Docker, on a machine thrown away afterwards (GitHub): the machine is the box, a network of its own is a
# modified phone, with the right keys and a real interface. Hearthold is the real one, behind the real Caddy (box/phones.caddy).
# Usage, as root: try-box-docker.sh FOLDER_OF_HEARTHOLD
set -eu
W=$(cd "$(dirname "$0")" && pwd); CODE=$(cd "$1" && pwd); D=$(mktemp -d); FAIL=0
[ "${GITHUB_ACTIONS:-}" = true ] || { echo "This changes the network and restarts Docker: on GitHub only."; exit 2; }
ph() { ip netns exec phone "$@"; }
KEYS=/etc/wireguard; install -d -m 700 $KEYS
( umask 077; wg genkey > $KEYS/t-box.k; wg genkey > $KEYS/t-ph.k )
BOX=$(wg pubkey < $KEYS/t-box.k); PHONE=$(wg pubkey < $KEYS/t-ph.k)
ip netns add phone; ip link add tv0 type veth peer name tv1 netns phone
ip addr add 10.200.1.1/24 dev tv0; ip link set tv0 up; ph ip link set lo up; ph ip addr add 10.200.1.2/24 dev tv1; ph ip link set tv1 up
tunnel_up() { ip link add wg0 type wireguard; wg set wg0 listen-port 51820 private-key $KEYS/t-box.k peer "$PHONE" allowed-ips 10.77.0.2/32; ip addr add 10.77.0.1/24 dev wg0; ip link set wg0 up; }
tunnel_up
ph ip link add wg0 type wireguard; ph wg set wg0 private-key $KEYS/t-ph.k peer "$BOX" endpoint 10.200.1.1:51820 allowed-ips 0.0.0.0/0 persistent-keepalive 5
ph ip addr add 10.77.0.2/24 dev wg0; ph ip link set wg0 up; ph ip route add 172.16.0.0/12 dev wg0

docker version --format 'Docker {{.Server.Version}}'; docker network create tnet >/dev/null
T=$(printf 't%.0s' $(seq 40))
run() { docker run -d --restart unless-stopped --network tnet "$@" >/dev/null; }
run --name t-app --network-alias hearthold -v "$CODE:/app:ro" -w /app -e HEARTHOLD_HOST=0.0.0.0 -e HEARTHOLD_PORT=8765 -e HEARTHOLD_TOKEN="$T" -p 8444:8765 node:24-alpine node src/cli.mjs serve --demo --http
run --name t-caddy -v "$W/box/phones.caddy:/etc/caddy/Caddyfile:ro" -e TUNNEL_ADDRESS=0.0.0.0 -p 10.77.0.1:8460:8460 caddy:2-alpine
echo paperless > "$D/index.html"; chmod 755 "$D"; chmod 644 "$D/index.html"
run --name t-paper -v "$D:/srv:ro" -p 8000:80 caddy:2-alpine caddy file-server --root /srv --listen :80

door() { "$@" curl -sk -m 5 -o /dev/null -w '%{http_code}' --resolve box.test:8460:10.77.0.1 https://box.test:8460/home/ || true; }
get() { local w=$1; shift; $w curl -s -m 3 "$@" 2>/dev/null | head -c 40 || true; }
row() { local ok=ok; case "$2" in $3) ;; *) ok=BAD; FAIL=1 ;; esac; printf '%-4s %-52s %s\n' $ok "$1" "${2:--}"; }
ready() { for _ in $(seq 60); do [ "$(door ph)" = 200 ] && [ "$(get '' http://127.0.0.1:8000/)" = paperless ] && return 0; sleep 1; done; echo "NOT READY"; docker ps -a; FAIL=1; }
address() { docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' t-paper; }
limited() {
  row "Hearthold, by the door of the phones" "$(door ph)" 200
  row "the door of the AI, published by Docker" "$(get ph http://10.77.0.1:8444/health)" ''
  row "Paperless, published by Docker" "$(get ph http://10.77.0.1:8000/)" ''
  row "Paperless, by the address of its container" "$(get ph "http://$(address)/")" ''
  row "the ssh of the machine" "$(ph timeout 3 bash -c 'exec 3<>/dev/tcp/10.77.0.1/22; head -c 7 <&3' 2>/dev/null || true)" ''
  row "Paperless from the home network" "$(get ph --interface tv1 http://10.200.1.1:8000/)" paperless
}
ready
echo "== without the limit (witnesses)"
row "Hearthold, by the door of the phones" "$(door ph)" 200
row "the door of the AI, published by Docker" "$(get ph http://10.77.0.1:8444/health)" '*ok*'
row "Paperless, published by Docker" "$(get ph http://10.77.0.1:8000/)" paperless
echo "     Paperless, by the address of its container:       $(get ph "http://$(address)/")"
echo "== with box/limit.nft"; nft -f "$W/box/limit.nft"; limited
echo "== Docker restarted"; systemctl restart docker; ready; limited
echo "== an application replaced, as an update does"; docker rm -f t-paper >/dev/null; run --name t-paper -v "$D:/srv:ro" -p 8000:80 caddy:2-alpine caddy file-server --root /srv --listen :80; ready; limited
echo "== the tunnel closed and opened again"; ip link del wg0; tunnel_up; docker restart t-caddy >/dev/null; ready; limited
echo "== the phone removed"; wg set wg0 peer "$PHONE" remove; row "Hearthold" "$(door ph)" 000
echo "== the box off: how long before the phone knows"; ip link del wg0; s=$(date +%s); row "Hearthold" "$(door ph)" 000; echo "     $(( $(date +%s) - s )) s (limit of the trial: 5 s)"
echo "== if the firewall of the machine is loaded again"; nft list table inet hearthold_tunnel >/dev/null && echo "     before: the limit is there"
systemctl restart nftables 2>/dev/null || echo "     (nftables.service did not start)"
nft list table inet hearthold_tunnel >/dev/null 2>&1 && echo "     after: still there" || echo "     after: THE LIMIT IS GONE"

# The other way: the tunnel ends inside the container of the door, where nothing else exists. No rule to lose. WireGuard keeps its UDP port
# in the network where the interface was made (the machine), and gives what it deciphers to the network where it lives (the container).
echo "== the tunnel inside the container of the door, and no rule at all"; docker rm -f t-caddy >/dev/null
nft list table inet hearthold_tunnel >/dev/null 2>&1 && nft delete table inet hearthold_tunnel
run --name t-caddy --sysctl net.ipv4.ip_forward=0 -v "$W/box/phones.caddy:/etc/caddy/Caddyfile:ro" -e TUNNEL_ADDRESS=0.0.0.0 caddy:2-alpine
inside() { nsenter -t "$(docker inspect -f '{{.State.Pid}}' t-caddy)" -n "$@"; }
attach() { ip link add wg0 type wireguard; wg set wg0 listen-port 51820 private-key $KEYS/t-box.k peer "$PHONE" allowed-ips 10.77.0.2/32
  ip link set wg0 netns "$(docker inspect -f '{{.State.Pid}}' t-caddy)"; inside ip addr add 10.77.0.1/24 dev wg0; inside ip link set wg0 up; }
attach; ready; limited
row "the machine, by its address on the network of Docker" "$(get ph "http://$(docker network inspect -f '{{(index .IPAM.Config 0).Gateway}}' tnet):8000/")" ''
row "Hearthold itself, behind the door" "$(get ph "http://$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' t-app):8765/health")" ''
row "the settings of Caddy" "$(get ph http://10.77.0.1:2019/config/)" ''
echo "== the same, firewall and Docker loaded again"; systemctl restart nftables; systemctl restart docker; sleep 8
row "Hearthold, before the tunnel is put back: closed" "$(door ph)" 000
row "Paperless, before the tunnel is put back" "$(get ph http://10.77.0.1:8000/)" ''
ip link del wg0 2>/dev/null || true; attach; ready; limited
rm -f $KEYS/t-box.k $KEYS/t-ph.k
[ $FAIL = 0 ] && echo "ALL AS EXPECTED"; exit $FAIL
