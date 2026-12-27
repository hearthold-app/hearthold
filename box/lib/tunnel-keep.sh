#!/bin/sh
# In the network of the door of the phones: keeps the keys of the tunnel equal to the list written by Hearthold (src/tunnel.mjs).
#   tunnel-keep.sh FILE          for ever, every second
#   tunnel-keep.sh FILE once     one time (box/lib/tunnel.sh)
#   tunnel-keep.sh FILE check    after a removal: waits until it is so, or closes the whole tunnel and fails
# A list that is missing, damaged or older than a minute opens to nobody: Hearthold stopped, or something is wrong.
set -u
FILE=$1 IF=${TUNNEL_IF:-wg0} OLD=60
LINE='^[A-Za-z0-9+/]{43}= 10\.77\.0\.[0-9]{1,3}$'

wanted() { # « key address » per line
  # Written by Hearthold, read here as root: a link, a pipe or an endless file would hold this program, or empty the memory.
  [ -f "$FILE" ] && [ ! -L "$FILE" ] || return 0
  now=$(date +%s); at=$(stat -c %Y "$FILE" 2>/dev/null) || return 0
  [ $((now - at)) -le $OLD ] && [ $((at - now)) -le $OLD ] || return 0
  list=$(timeout 2 head -c 20000 -- "$FILE" 2>/dev/null) || return 0
  [ ${#list} -lt 19990 ] || return 0
  [ -n "$list" ] || return 0
  printf '%s\n' "$list" | grep -qvE "$LINE" && return 0
  printf '%s\n' "$list" | sort
}
# Fails when it cannot be known: « nobody » is never said for « I do not know ».
open() { now_open=$(wg show "$IF" allowed-ips 2>/dev/null) || return 1; printf '%s\n' "$now_open" | awk 'NF { sub("/32$", "", $2); print $1, $2 }' | sort; }
shut() { ip link del "$IF" 2>/dev/null || ip link set "$IF" down; }
gone() { links=$(ip -o link show 2>/dev/null) || return 1; case "$links" in *": $IF:"*|*": $IF@"*) return 1 ;; esac; }   # seen not to be there

once() {
  want=$(wanted); have=$(open) || return 1
  [ "$want" = "$have" ] && return 0
  printf '%s\n' "$have" | while read -r key _; do   # first those who must not come any more
    [ -z "$key" ] || printf '%s\n' "$want" | grep -qF "$key " || wg set "$IF" peer "$key" remove
  done
  printf '%s\n' "$want" | while read -r key address; do
    [ -z "$key" ] || wg set "$IF" peer "$key" allowed-ips "$address/32"
  done
  have=$(open) && [ "$have" = "$want" ]
}

if [ "${2:-}" = once ]; then once; exit; fi
if [ "${2:-}" = check ]; then
  for _ in 1 2 3 4 5; do
    gone && exit 0   # no tunnel: nobody comes
    once && exit 0   # equal to the list, and read again from the tunnel itself
    sleep 1
  done
  shut; echo "the tunnel did not follow the list" >&2; exit 1
fi
fails=0
while :; do
  if once; then fails=0; else fails=$((fails + 1)); [ $fails -lt 5 ] || { shut; exit 1; }; fi
  sleep 1
done
