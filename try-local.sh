# Two network namespaces in one throwaway container: « phone » has no capability and no interface of its own, « box » has a kernel or user WireGuard.
set -eu
cd /tmp; umask 077
openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -keyout server.pem -out server.crt -days 2 -subj /CN=box -addext "subjectAltName=IP:10.77.0.1" 2>/dev/null
wg genkey > box.k; wg genkey > ph.k; B=$(wg pubkey < box.k); P=$(wg pubkey < ph.k)
ip netns add box; ip link add v0 type veth peer name v1 netns box
ip addr add 10.200.0.1/24 dev v0; ip link set v0 up
b() { ip netns exec box "$@"; }
b ip addr add 10.200.0.2/24 dev v1; b ip link set v1 up; b ip link set lo up
b ip link add wg0 type wireguard; b wg set wg0 listen-port 51820 private-key box.k peer "$P" allowed-ips 10.77.0.2/32
b ip addr add 10.77.0.1/24 dev wg0; b ip link set wg0 up
b node /w/box/server.mjs 10.77.0.1 /tmp > server.log 2>&1 & b node -e 'require("http").createServer((q,r)=>r.end("other service")).listen(9999,"10.77.0.1")' &
sleep 1
echo "without the tunnel: $(curl -sk -m 3 -o /dev/null -w '%{http_code}' https://10.77.0.1:8444/home/ || true)"
setpriv --reuid 65534 --regid 65534 --clear-groups --bounding-set -all --inh-caps -all /w/out/try "$(cat ph.k)" "$B" 10.200.0.2:51820 10.77.0.2 10.77.0.1:8444 > addr 2> open & sleep 1; cat open
read -r PORT PASS < addr; X="curl -s -m 20 --cacert server.crt -x http://127.0.0.1:$PORT"
grep -E 'Cap(Eff|Prm)' /proc/$(pidof try)/status | tr '\n' ' '; echo; ip -br addr | awk '{print $1}' | tr '\n' ' '; echo "(interfaces of the phone)"
echo "page: $($X -U app:$PASS -o /dev/null -w '%{http_code} in %{time_total}s' https://10.77.0.1:8444/home/)"
echo "post: $(head -c 300000 /dev/zero | $X -U app:$PASS --data-binary @- https://10.77.0.1:8444/home/add)"
echo "20 MB: $($X -U app:$PASS -o /dev/null -w '%{speed_download} B/s' https://10.77.0.1:8444/home/big)"
echo "another application, no password: $($X -o /dev/null -w '%{http_connect}' https://10.77.0.1:8444/home/ || true)"
echo "another service of the box: $($X -U app:$PASS -p -o /dev/null -w '%{http_connect}' http://10.77.0.1:9999/ || true)"
echo "internet by the proxy: $($X -U app:$PASS -o /dev/null -w '%{http_connect}' https://192.0.2.1/ || true)"
T() { b wg show wg0 transfer | awk '{print $2+$3}'; }
sleep 12; A=$(T); sleep 60; echo "bytes in 60 s at rest: $(( $(T) - A ))"
grep VmRSS /proc/$(pidof try)/status
b wg set wg0 peer "$P" remove; echo "phone removed: $($X -m 12 -U app:$PASS -o /dev/null -w '%{http_code}' https://10.77.0.1:8444/home/ || true)"
sort server.log | uniq -c
