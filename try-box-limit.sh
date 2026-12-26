# The limit kept by the box, against a modified phone: it has the right keys, a real interface, and goes round the relay of the application.
# Throwaway container (Debian with wireguard-tools iproute2 nftables curl python3 iputils-ping, NET_ADMIN + SYS_ADMIN): two phones, the box, and « docker »: a service published by a redirection, as Docker does.
set -eu
W=$PWD; cd /tmp; umask 077; FAIL=0
ns() { ip netns exec "$@"; }
for n in box ph1 ph2 docker; do ip netns add $n; ns $n ip link set lo up; done
link() { ip link add "$2" netns "$1" type veth peer name "$4" netns "$3"; ns "$1" ip addr add "$5/24" dev "$2"; ns "$3" ip addr add "$6/24" dev "$4"; ns "$1" ip link set "$2" up; ns "$3" ip link set "$4" up; }
link box e1 ph1 e0 10.200.1.1 10.200.1.2; link box e2 ph2 e0 10.200.2.1 10.200.2.2; link box d0 docker e0 172.30.0.1 172.30.0.2
ns docker ip route add default via 172.30.0.1; ns box sysctl -qw net.ipv4.ip_forward=1
for k in box ph1 ph2; do wg genkey > $k.k; done
ns box ip link add wg0 type wireguard; ns box wg set wg0 listen-port 51820 private-key box.k peer "$(wg pubkey < ph1.k)" allowed-ips 10.77.0.2/32 peer "$(wg pubkey < ph2.k)" allowed-ips 10.77.0.3/32
ns box ip addr add 10.77.0.1/24 dev wg0; ns box ip link set wg0 up
for i in 1 2; do ns ph$i ip link add wg0 type wireguard; ns ph$i wg set wg0 private-key ph$i.k peer "$(wg pubkey < box.k)" endpoint 10.200.$i.1:51820 allowed-ips 0.0.0.0/0 persistent-keepalive 5
  ns ph$i ip addr add 10.77.0.$((i+1))/24 dev wg0; ns ph$i ip link set wg0 up; ns ph$i ip route add 172.30.0.0/24 dev wg0; done
serve() { ns "$1" python3 -c "
import http.server,sys
class H(http.server.BaseHTTPRequestHandler):
  def do_GET(s): s.send_response(200); s.end_headers(); s.wfile.write(b'$4')
  def log_message(s,*a): pass
http.server.ThreadingHTTPServer(('$2',$3),H).serve_forever()" & }
serve box 0.0.0.0 8460 hearthold; serve box 0.0.0.0 8444 ai; serve box 0.0.0.0 22 ssh; serve docker 0.0.0.0 80 paperless; serve ph2 0.0.0.0 9000 phone2
ns box nft -f - <<'N'
table ip nat {
  chain pre {
    type nat hook prerouting priority dstnat;
    tcp dport 8443 dnat to 172.30.0.2:80
  }
}
N
sleep 2
get() { ns "$1" curl -s -m 3 "http://$2" || echo -; }
row() { printf '%-52s %s\n' "$1" "$2"; [ "$2" = "$3" ] || { echo "  EXPECTED: $3"; FAIL=1; }; }
echo "== without the limit"
row "Hearthold" "$(get ph1 10.77.0.1:8460)" hearthold; row "another service of the box" "$(get ph1 10.77.0.1:22)" ssh; row "the door of the AI (8444)" "$(get ph1 10.77.0.1:8444)" ai
row "a service published by Docker" "$(get ph1 10.77.0.1:8443)" paperless; row "a container, by its own address" "$(get ph1 172.30.0.2:80)" paperless; row "the other phone" "$(get ph1 10.77.0.3:9000)" phone2
echo "== an « input » filter alone, as one would first write it"
ns box nft -f - <<'N'
table inet naive {
  chain i {
    type filter hook input priority 0;
    iifname "wg0" tcp dport != 8460 drop
  }
}
N
row "another service of the box" "$(get ph1 10.77.0.1:22)" -; row "a service published by Docker: STILL REACHED" "$(get ph1 10.77.0.1:8443)" paperless
ns box nft delete table inet naive
echo "== with the limit (box/limit.nft)"
ns box nft -f "$W/box/limit.nft"; ns box nft -f "$W/box/limit.nft"   # twice: it replaces itself
row "Hearthold" "$(get ph1 10.77.0.1:8460)" hearthold; row "another service of the box" "$(get ph1 10.77.0.1:22)" -; row "the door of the AI (8444)" "$(get ph1 10.77.0.1:8444)" -
row "a service published by Docker" "$(get ph1 10.77.0.1:8443)" -; row "a container, by its own address" "$(get ph1 172.30.0.2:80)" -; row "the other phone" "$(get ph1 10.77.0.3:9000)" -
row "the box by its home address" "$(get ph1 10.200.1.1:8460)" hearthold   # outside the tunnel: the home network, as today
ns ph1 ping -c1 -W2 10.77.0.1 >/dev/null 2>&1 && r=answers || r=-; row "ping" "$r" -
ns ph1 ip addr add 10.77.0.3/32 dev lo; r=$(ns ph1 curl -s -m 3 --interface 10.77.0.3 http://10.77.0.1:8460 || echo -); row "with the address of the other phone" "$r" -
row "the box towards a phone" "$(get box 10.77.0.3:9000)" -
row "Paperless, from the home network" "$(get ph1 10.200.1.1:8443)" paperless
ns box wg set wg0 peer "$(wg pubkey < ph2.k)" remove; row "phone removed" "$(get ph2 10.77.0.1:8460)" -; row "the other one still works" "$(get ph1 10.77.0.1:8460)" hearthold
kill $(jobs -p) 2>/dev/null || true; [ "$FAIL" = 0 ] && echo ALL AS EXPECTED; exit $FAIL
