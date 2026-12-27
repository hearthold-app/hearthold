#!/usr/bin/env bash
# The access away from home without a VPN application: a WireGuard tunnel that ends inside the container of the door of the phones
# (box/phones.caddy), where nothing else can be reached. Not offered yet: no command of the box starts it.
#   tunnel.sh run      for ever, by systemd: puts the tunnel back when it is missing, and keeps its keys equal to the list of Hearthold
#   tunnel.sh stop     closes it (also what systemd runs when « run » ends, whatever the reason)
#   tunnel.sh check    after a phone is removed: 0 once its key is gone, or the tunnel closed
# Everything that restarts (the container, Docker, the machine, an update) loses the tunnel: closed, never open to more. « run » opens it again.
set -euo pipefail
umask 077
BOX_DIR=${BOX_DIR:-/opt/hearthold-box}
DOOR=${TUNNEL_DOOR:-hearthold-box-phones-1} KEY="$BOX_DIR/secrets/tunnel_key" LIST=${TUNNEL_LIST:-$BOX_DIR/hearthold/tunnel/peers}
PORT=${TUNNEL_PORT:-51820} IF=wg0 ADDRESS=10.77.0.1/24 NET=""
UNIT=/etc/systemd/system/hearthold-box-tunnel.service
KEEP="${BASH_SOURCE[0]%/*}/tunnel-keep.sh"

# The network of the container, by its file: a number of process could be given to another program meanwhile.
find_door() { NET=$(docker inspect -f '{{if .State.Running}}{{.NetworkSettings.SandboxKey}}{{end}}' "$DOOR" 2>/dev/null) || NET=""; [ -n "$NET" ] && [ -e "$NET" ]; }
inside() { nsenter --net="$NET" "$@"; }
there() { [ -n "$NET" ] && [ -e "$NET" ] && inside ip link show "$IF" up >/dev/null 2>&1; }

open() { # with no key at all: those of the list come next
  if inside ip link show "$IF" >/dev/null 2>&1; then inside ip link del "$IF"; fi   # half made
  if ip link show hh-tunnel >/dev/null 2>&1; then ip link del hh-tunnel; fi
  # Nothing may go from there to somewhere else, even if Docker changed its mind.
  [ "$(inside cat /proc/sys/net/ipv4/ip_forward)" = 0 ] || { echo 'the container of the door forwards packets: the tunnel stays closed' >&2; return 1; }
  # Made on the machine, then moved: its UDP port stays on the machine, what it deciphers goes to the container only.
  ip link add hh-tunnel type wireguard && wg set hh-tunnel listen-port "$PORT" private-key "$KEY" &&
    ip link set hh-tunnel netns "$NET" name "$IF" && inside ip addr add "$ADDRESS" dev "$IF" && inside ip link set "$IF" up
}
shut() {
  if ip link show hh-tunnel >/dev/null 2>&1; then ip link del hh-tunnel || true; fi
  if find_door && inside ip link show "$IF" >/dev/null 2>&1; then inside ip link del "$IF"; fi
}

case "${1:-}" in
  run)
    [ -s "$KEY" ] || { echo "no key: $KEY" >&2; exit 1; }
    said="" last=-9 seen="" fd=""
    exec {fd}<> <(:)   # nothing ever comes there: « read -t » waits on it without starting a program each second
    while :; do
      # Each second, with nothing started: is the list another one, or the container gone? The rest every five seconds.
      if [ -n "$NET" ] && [ -e "$NET" ] && [ "$(< "$LIST")" = "$seen" ] && [ $((SECONDS - last)) -lt 5 ]; then read -rt 1 -u "$fd" _ || true; continue; fi 2>/dev/null
      last=$SECONDS seen=$(cat "$LIST" 2>/dev/null) || seen=""
      if ! there; then
        now=closed; if find_door && open; then now=open; else shut || true; fi
        [ "$now" = "$said" ] || { echo "tunnel: $now"; said=$now; }
      fi
      if there && ! TUNNEL_IF=$IF inside sh "$KEEP" "$LIST" once; then echo 'tunnel: the keys cannot follow the list, closed' >&2; shut; said=""; fi
      [ -z "${NOTIFY_SOCKET:-}" ] || systemd-notify WATCHDOG=1 || true
      read -rt 1 -u "$fd" _ || true
    done ;;
  stop) shut ;;
  unit) # by « box tunnel on », once the door is there
    cat > "$UNIT" <<UNIT
[Unit]
Description=Access of the phones away from home (Hearthold box)
After=docker.service network-online.target
Wants=network-online.target
StartLimitIntervalSec=0
[Service]
Environment=BOX_DIR=$BOX_DIR
ExecStart=/bin/bash $BOX_DIR/lib/tunnel.sh run
# Killed, stuck or stopped: the tunnel is closed first, then opened again by a new one that works.
ExecStopPost=/bin/bash $BOX_DIR/lib/tunnel.sh stop
NotifyAccess=all
WatchdogSec=30
TimeoutStopSec=15
Restart=always
RestartSec=2
[Install]
WantedBy=multi-user.target
UNIT
    chmod 644 "$UNIT"; systemctl daemon-reload; systemctl enable --now "${UNIT##*/}" ;;
  check) if there || { find_door && there; }; then TUNNEL_IF=$IF inside sh "$KEEP" "$LIST" check; fi ;;
  *) echo 'tunnel.sh run | stop | unit | check' >&2; exit 2 ;;
esac
