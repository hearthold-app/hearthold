#!/usr/bin/env bash
# The access away from home without a VPN application: a WireGuard tunnel that ends inside the container of the door of the phones
# (box/phones.caddy), where nothing else can be reached. Off at first.
#   tunnel.sh on --at NAME_OR_ADDRESS [--port N]  |  off  |  status       (called by « box tunnel », as root)
#   tunnel.sh run      for ever, by systemd: puts the tunnel back when it is missing, and keeps its keys equal to the list of Hearthold
#   tunnel.sh stop     closes it (also what systemd runs when « run » ends, whatever the reason)
#   tunnel.sh check    after a phone is removed: 0 once its key is gone, or the tunnel closed
# Everything that restarts (the container, Docker, the machine, an update) loses the tunnel: closed, never open to more. « run » opens it again.
set -euo pipefail
umask 077
BOX_DIR=${BOX_DIR:-/opt/hearthold-box}
DOOR=${TUNNEL_DOOR:-hearthold-box-phones-1} KEY="$BOX_DIR/secrets/tunnel_key" CONF="$BOX_DIR/tunnel.env"
PORT=51820 AT="" IF=wg0 ADDRESS=10.77.0.1/24 NET=""
UNIT=/etc/systemd/system/hearthold-box-tunnel.service
KEEP="${BASH_SOURCE[0]%/*}/tunnel-keep.sh"
# shellcheck source=box/lib/i18n.sh
. "${BASH_SOURCE[0]%/*}/i18n.sh"; load_lang "$(sed -n 's/^BOX_LANG=//p' "$BOX_DIR/state.env" 2>/dev/null || true)"
[ "$(id -u)" = 0 ] || die 'run it as root: sudo box %s' tunnel
[ -f "$BOX_DIR/state.env" ] || die 'no box in %s' "$BOX_DIR"
DATA_DIR=$(sed -n 's/^DATA_DIR=//p' "$BOX_DIR/.env" | head -n 1)
LIST=${TUNNEL_LIST:-$DATA_DIR/hearthold/tunnel-peers}
# shellcheck disable=SC1090
[ ! -s "$CONF" ] || . "$CONF"
compose() { docker compose --project-directory "$BOX_DIR" -f "$BOX_DIR/compose.yaml" --env-file "$BOX_DIR/.env" "$@"; }
env_line() { sed -i "s|^$1=.*|$1=$2|" "$BOX_DIR/.env"; grep -q "^$1=" "$BOX_DIR/.env" || printf '%s=%s\n' "$1" "$2" >> "$BOX_DIR/.env"; }
profiles() { sed -n 's/^COMPOSE_PROFILES=//p' "$BOX_DIR/.env" | sed 's/,tunnel$//'; }
take_lock() {
  exec 9> /run/hearthold-box.lock; flock -n 9 || die 'another command is working on the box (installation, backup or update)'
  [ ! -s "$BOX_DIR/.update/phase" ] || die 'an update of the box was interrupted: run « sudo box update » first'
}

on() {
  while [ $# -gt 0 ]; do case "$1" in --at) AT=${2:-}; shift ;; --port) PORT=${2:-}; shift ;; *) die 'sudo box tunnel on --at NAME_OR_ADDRESS [--port N] | off | status' ;; esac; shift; done
  [[ "$AT" =~ ^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?$ ]] || die '--at: the name or the address (IPv4) by which your home is reached from outside'
  if ! [[ "$PORT" =~ ^[1-9][0-9]{0,4}$ ]] || [ "$PORT" -gt 65535 ]; then die '--port: a number from 1 to 65535'; fi
  [ -d /run/systemd/system ] || die 'systemd is needed'
  take_lock
  command -v wg >/dev/null || { command -v apt-get >/dev/null && apt-get install -y -qq --no-install-recommends wireguard-tools >/dev/null 2>&1; } || die 'install the package wireguard-tools, then run this again'
  ip link add hh-probe type wireguard 2>/dev/null || die 'the Linux of this machine has no WireGuard'
  ip link del hh-probe
  [ -s "$KEY" ] || { wg genkey > "$KEY.new"; mv -- "$KEY.new" "$KEY"; }
  mkdir -p "$DATA_DIR/caddy-phones"; chmod 700 "$DATA_DIR/caddy-phones"
  printf 'AT=%q\nPORT=%q\n' "$AT" "$PORT" > "$CONF"
  env_line COMPOSE_PROFILES "$(profiles),tunnel"; env_line TUNNEL_LIST /data/tunnel-peers
  compose up -d --wait hearthold phones || { off; die 'the door of the phones does not start: nothing is open'; }
  bash "${BASH_SOURCE[0]}" unit 9>&-
  say 'The door is ready, and no phone has its key yet. For each phone: sudo box devices add --away'
  say 'On your Internet box, send the UDP port %s to this machine. The box never does it by itself.' "$PORT"
}
remove() {
  systemctl disable --now "${UNIT##*/}" >/dev/null 2>&1 || true
  shut
  rm -f -- "$UNIT"; systemctl daemon-reload || true
}
off() {
  remove
  compose --profile tunnel rm -sf phones >/dev/null 2>&1 || true
  env_line COMPOSE_PROFILES "$(profiles)"; env_line TUNNEL_LIST ""
  # The keys of the phones too: turned on again, each one is to be connected again.
  compose run --rm --no-deps -T hearthold home close-tunnel --config /config/hearthold.json </dev/null >/dev/null || die 'the tunnel is closed, but the keys of the phones could not be removed: run this again'
  rm -f -- "$KEY" "$LIST" "$CONF"; rm -rf -- "${DATA_DIR:?}/caddy-phones"
  compose up -d --wait hearthold
}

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

case "${1:-status}" in
  on) shift; on "$@" ;;
  off) take_lock; off; say 'Closed: nothing of the box can be reached from outside by the tunnel. On your Internet box, remove the redirection of the port too.' ;;
  status)
    if [ ! -s "$CONF" ]; then say 'off'; elif find_door && there; then say 'open at %s, UDP port %s: %s phone(s)' "$AT" "$PORT" "$(inside wg show "$IF" peers | wc -l)"; else say 'CLOSED for now, though it is on: journalctl -u %s' "${UNIT##*/}"; exit 1; fi ;;
  run)
    [ -s "$KEY" ] || { echo "no key: $KEY" >&2; exit 1; }
    said="" last=-9 seen="" fd="" list=""
    # Never more than a look: the file belongs to Hearthold (see tunnel-keep.sh).
    glance() { list=""; [ -f "$LIST" ] && [ ! -L "$LIST" ] || return 0; IFS= read -r -d '' -n 20000 list < "$LIST" || true; }   # ends at the first zero: « -N » goes through a hollow file without counting
    exec {fd}<> <(:)   # nothing ever comes there: « read -t » waits on it without starting a program each second
    while :; do
      # An update under way: the box stays closed until the new version is checked, and what is done meanwhile is lost if it is undone.
      if [ -s "$BOX_DIR/.update/phase" ]; then
        if [ "$said" != update ]; then shut; echo 'tunnel: closed, an update is under way'; said=update; fi
        [ -z "${NOTIFY_SOCKET:-}" ] || systemd-notify WATCHDOG=1 || true
        last=-99; read -rt 1 -u "$fd" _ || true; continue
      fi
      # Each second, with nothing started: is the list another one, or the container gone? The rest every ten seconds.
      glance 2>/dev/null
      if [ -n "$NET" ] && [ -e "$NET" ] && [ "$list" = "$seen" ] && [ $((SECONDS - last)) -lt 10 ]; then read -rt 1 -u "$fd" _ || true; continue; fi
      last=$SECONDS seen=$list
      if ! there; then
        now=closed; if find_door && open; then now=open; else shut || true; fi
        [ "$now" = "$said" ] || { echo "tunnel: $now"; said=$now; }
      fi
      if there && ! TUNNEL_IF=$IF inside timeout 10 sh "$KEEP" "$LIST" once; then echo 'tunnel: the keys cannot follow the list, closed' >&2; shut; said=""; fi
      [ -z "${NOTIFY_SOCKET:-}" ] || systemd-notify WATCHDOG=1 || true
      read -rt 1 -u "$fd" _ || true
    done ;;
  stop) shut ;;
  remove) remove ;;   # by « box uninstall »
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
    chmod 644 "$UNIT"; systemctl daemon-reload; systemctl enable "${UNIT##*/}"; systemctl restart "${UNIT##*/}" ;;   # restarted: after an update, the new program
  check) # yes only when it was seen: Docker, « ip » or « wg » that fails is a no
    if ! state=$(docker inspect -f '{{.State.Running}}' "$DOOR" 2>&1); then
      case "$state" in *[Nn]'o such object'*) exit 0 ;; esac   # no door, no tunnel
    elif [ "$state" = false ]; then exit 0
    elif find_door && TUNNEL_IF=$IF inside timeout 20 sh "$KEEP" "$LIST" check; then exit 0; fi
    shut || true
    die 'this phone sees nothing of Hearthold any more, but its key may still open the tunnel: sudo box tunnel off' ;;
  *) say 'sudo box tunnel on --at NAME_OR_ADDRESS [--port N] | off | status' >&2; exit 2 ;;
esac
