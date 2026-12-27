#!/usr/bin/env bash
# box import: the calendars and contacts of an official export of Google or Apple, added to Radicale (docs/quitter.md).
#   import.sh [--yes] FILE…  |  on | off       (called by « box », as root)
# on, off: the same from a phone of the whole household (« Moving in », in the House tab). Off at first.
#   import.sh photos [--yes] [--key-file FILE] FOLDER       a Google Photos export, on this machine or on a disk plugged in
# Shows first, asks, then adds. Never changes nor deletes anything, here or there. The files go through standard input: they are
# not copied, and Radicale is the only place they are sent to.
set -euo pipefail
umask 077
BOX_DIR=${BOX_DIR:-/opt/hearthold-box}
MAX_MB=200    # as in src/import.mjs

# shellcheck source=box/lib/i18n.sh
. "${BASH_SOURCE[0]%/*}/i18n.sh"; load_lang "$(sed -n 's/^BOX_LANG=//p' "$BOX_DIR/state.env" 2>/dev/null || true)"
compose() { docker compose --project-directory "$BOX_DIR" -f "$BOX_DIR/compose.yaml" --env-file "$BOX_DIR/.env" "$@"; }

[ "$(id -u)" = 0 ] || die 'run it as root: sudo box %s' import
[ -f "$BOX_DIR/state.env" ] || die 'no box in %s' "$BOX_DIR"
# shellcheck disable=SC1091
. "$BOX_DIR/state.env"

# ---------------------------------------------------------------- photos: a folder, too large to be copied
# The program that knows the exports of Google Photos (AGPL-3.0, https://github.com/simulot/immich-go), known by its SHA-256.
IMMICH_GO=v0.32.0
IMMICH_GO_AMD64=6e2ad86bafdadb9466d6515de7cb882726c0aea1a21d51164dff361d7d480a97
IMMICH_GO_ARM64=2c35d9284baae407ef9540bdac5f488971b0bdc7be758a4d7c05ab270af09fdb
WORK="" SOURCE="" KEY_FILE="" OPEN=0
photos_wire() { # show | open | check | done
  local who=(-e BOX_IMMICH_PASSWORD_FILE=/run/box/pw -v "$BOX_DIR/secrets/immich_password:/run/box/pw:ro")
  [ -z "$KEY_FILE" ] || who=(-e BOX_IMMICH_KEY_FILE=/run/box/key -v "$KEY_FILE:/run/box/key:ro")
  # Its root may read the files of anyone in this folder (a disk, a download folder), and write none of them.
  compose run --rm --no-deps -T --name hearthold-photos --cap-add DAC_READ_SEARCH -e BOX_MESSAGES="$MSG_LANG" --user 0:0 -e BOX_PHOTOS="$1" -e BOX_FREE="$(df -B1 --output=avail "$DATA_DIR/immich/library" | tail -n 1 | tr -d ' ')" \
    -e BOX_IMMICH_USER="$CAL_USER" "${who[@]}" -v "$SOURCE:/in:ro" -v "$WORK:/work" hearthold box-wire photos </dev/null
}
# In a container of its own, with the key of this import and nothing else of the box: neither its passwords nor its configuration.
bring_photos() {
  local net rc=0 pid n from=()
  net=$(docker inspect -f '{{range $name, $x := .NetworkSettings.Networks}}{{println $name}}{{end}}' "$(compose ps -q immich)" | grep -m 1 '_immich$') || die 'Immich is not running: sudo box status'
  while IFS= read -r n; do from+=("/in/${n##*/}"); done < <(find "$SOURCE" -mindepth 1 -maxdepth 1 \( -type f -iname '*.zip' -o -type d -iname 'takeout*' \) ! -name '.*' | sort)
  # Written to a file, read by docker: the key is in no command.
  { printf 'IMMICH_GO_UPLOAD_API_KEY='; cat "$WORK/key"; printf '\n'; } > "$WORK/env"
  docker run --rm --name hearthold-photos --network "$net" --read-only --tmpfs /tmp --cap-drop ALL --cap-add DAC_READ_SEARCH --security-opt no-new-privileges --user 0:0 --env-file "$WORK/env" -e HOME=/work -e TMPDIR=/work \
    -v "$SOURCE:/in:ro" -v "$WORK:/work" --entrypoint /work/immich-go "$(sed -n 's/^IMG_HEARTHOLD=//p' "$BOX_DIR/.env")" upload from-google-photos --server=http://immich:2283 --log-file=/work/immich-go.log --no-ui \
    --pause-immich-jobs=false --concurrent-tasks=4 --on-errors=continue --include-unmatched "${from[@]}" </dev/null > "$WORK/out" 2>&1 8>&- 9>&- & pid=$!
  attend "$pid" stop || { bring_photos; return; }
  wait "$pid" || rc=$?
  [ "$rc" = 0 ] || { say 'immich-go stopped with an error (%s). Its last words:' "$rc"; tail -c 1500 "$WORK/out" | tr -cd '[:print:]\n' | tail -n 8; } >&2
}
# While PID works: when the backup of the box asks for its turn, it gets the lock, and this command waits for its end.
# « stop »: the photos stop coming meanwhile (files that move would make the backup incomplete). Then 1: to be started again.
attend() { # PID [stop]
  local n last="" again=0
  while kill -0 "$1" 2>/dev/null; do
    sleep 3 8>&- 9>&-   # killed meanwhile, this command must not leave its locks to it
    if [ -e "$TURN" ]; then
      if [ "${2:-}" = stop ]; then while kill -0 "$1" 2>/dev/null; do docker stop -t 20 hearthold-photos >/dev/null 2>&1 || true; sleep 0.5; done; again=1; fi   # it may be starting only just now
      printf '\n'; say 'The backup of the box takes its turn. The import goes on after it.'
      make_way
      say 'The import goes on.'
      [ "$again" = 0 ] || return 1
    fi
    [ "${2:-}" = stop ] || continue
    n=$(tail -c 4000 "$WORK/out" | tr '\r' '\n' | sed -nE 's/.*Uploaded ([0-9]+).*/\1/p' | tail -n 1) || true
    if [ -n "$n" ] && [ "$n" != "$last" ]; then last=$n; if [ -t 1 ]; then t '\r… %s added' "$n"; else say '… %s added' "$n"; fi; fi
  done
  [ ! -t 1 ] || [ -z "$last" ] || printf '\n'
}
make_way() {
  local i
  flock -u 9
  for ((i = 0; i < 20; i++)); do [ -e "$TURN" ] || break; sleep 0.5; done   # it takes this file away once it has the lock
  rm -f -- "$TURN"
  flock 9
  not_updating
}
not_updating() { [ ! -s "$BOX_DIR/.update/phase" ] || die 'an update is under way, or was interrupted. If none is running: sudo box update'; }
photos_done() {
  trap '' INT TERM HUP
  if [ "$OPEN" = 1 ]; then docker rm -f hearthold-photos >/dev/null 2>&1 || true; photos_wire "done" >/dev/null 2>&1 || say 'the key of this import could not be removed from Immich: the next one removes it' >&2; fi
  [ -z "$WORK" ] || rm -rf -- "$WORK"
}
photos() {
  local yes=0 r a arch sum url="" list="$BOX_DIR/import-photos.txt"
  while [ $# -gt 0 ]; do
    case "$1" in --yes) yes=1 ;; --key-file) KEY_FILE=${2:-}; [ -n "$KEY_FILE" ] || break; shift ;; -*) SOURCE=""; break ;; *) [ -z "$SOURCE" ] || { SOURCE=""; break; }; SOURCE=$1 ;; esac; shift
  done
  if [ -z "$SOURCE" ]; then
    say 'sudo box import photos [--yes] [--key-file FILE] FOLDER' >&2
    say 'FOLDER: where the archives takeout-….zip of Google Photos are, on this machine or on a disk plugged in. How to get them: https://github.com/hearthold-app/hearthold/blob/main/docs/quitter.en.md' >&2
    exit 2
  fi
  [ -d "$SOURCE" ] || die '%s is not a folder' "$SOURCE"
  SOURCE=$(realpath -- "$SOURCE"); case "$SOURCE" in *:*) die 'a folder without « : » in its name is needed: %s' "$SOURCE" ;; esac
  if [ -n "$KEY_FILE" ]; then
    if [ ! -f "$KEY_FILE" ] || [ ! -s "$KEY_FILE" ]; then die 'cannot read %s' "$KEY_FILE"; fi
    KEY_FILE=$(realpath -- "$KEY_FILE")
  fi
  [[ " ${APPS:-} " == *" immich "* ]] || die 'the photos are not installed: sudo box apps add immich'
  case "$(uname -m)" in x86_64) arch=x86_64 sum=$IMMICH_GO_AMD64 ;; aarch64) arch=arm64 sum=$IMMICH_GO_ARM64 ;; *) die 'architecture %s is not supported (amd64 or arm64)' "$(uname -m)" ;; esac
  exec 8> "$IMPORTING"; flock -n 8 || die 'photos are being imported already'
  rm -f -- "$TURN"
  # Left by an import that was cut (power, kill): its container, and its folder with a key in it.
  docker rm -f hearthold-photos >/dev/null 2>&1 || true; rm -rf -- "$BOX_DIR"/.import.*
  trap photos_done EXIT; trap 'exit 130' INT TERM HUP
  WORK=$(mktemp -d "$BOX_DIR/.import.XXXXXX")
  OPEN=1
  r=$(photos_wire show) || die 'nothing was added'
  printf '\n'
  say 'Only adds: nothing is changed nor deleted, in this folder, in Immich or at Google.'
  if [ "$yes" = 0 ]; then
    [ -t 0 ] || die 'nothing was added: to go on without a question, --yes'
    flock -u 9   # nobody may be there to answer
    t 'Add them to the box? [y/N] '; read -r a || a=""
    case "$a" in [yYoO]*) ;; *) say 'nothing was added'; exit 1 ;; esac
    flock -n 9 || { say 'Waiting for another command that is working on the box'; flock 9; }
    not_updating
  fi
  url="https://github.com/simulot/immich-go/releases/download/$IMMICH_GO/immich-go_Linux_$arch.tar.gz"
  curl -fsSL --proto '=https' --retry 3 --connect-timeout 20 --max-time 600 -o "$WORK/tgz" "$url" || die 'download failed: %s' "$url"
  printf '%s  %s\n' "$sum" "$WORK/tgz" | sha256sum -c --quiet >/dev/null 2>&1 || die 'the program that brings the photos is not the expected one: nothing was added'
  tar -xzf "$WORK/tgz" -C "$WORK" --no-same-owner immich-go; chmod 700 "$WORK/immich-go"; rm -f -- "$WORK/tgz"
  photos_wire open >/dev/null || die 'nothing was added'
  say 'Adding. It can take hours; if it is cut, the same command goes on from there.'
  bring_photos
  say 'Now checking each file of the export, by its content. This takes a while too.'
  photos_wire check > "$WORK/checked" 8>&- 9>&- & a=$!
  attend "$a"   # it only reads: it goes on during a backup
  wait "$a" || die 'the check could not be finished. What arrived stays: run the same command again'
  r=$(cat "$WORK/checked")
  if [ -s "$WORK/report.txt" ]; then install -m 600 "$WORK/report.txt" "$list"; say 'The whole list: %s' "$list"; fi
  printf '\n'
  [ "${r##* }" = 0 ] || die '%s did not arrive (listed above). Keep them at the former service' "${r##* }"
  say 'This whole export is in Immich, except what is said above. The box cannot see your account: compare with the number of photos Google shows there. An export may lack some of them.'
}

YES=0 FILES=()
PHOTOS=0; if [ "${1:-}" = photos ]; then PHOTOS=1; shift; fi
while [ $# -gt 0 ] && [ "$PHOTOS" = 0 ]; do
  case "$1" in --yes) YES=1 ;; --) shift; FILES+=("$@"); break ;; -*) FILES=(); break ;; *) FILES+=("$1") ;; esac; shift
done
if [ ${#FILES[@]} = 0 ] && [ "$PHOTOS" = 0 ]; then
  say 'sudo box import [--yes] FILE… | on | off' >&2
  say 'sudo box import photos [--yes] [--key-file FILE] FOLDER' >&2
  say 'FILE: the export of Google (Takeout, calendars and contacts only) or of Apple: .zip, .ics or .vcf. How to get it: https://github.com/hearthold-app/hearthold/blob/main/docs/quitter.en.md' >&2
  exit 2
fi
[[ ${#FILES[@]} = 1 && ( "${FILES[0]}" = on || "${FILES[0]}" = off ) ]] || for f in "${FILES[@]}"; do
  if [ ! -f "$f" ] || [ ! -r "$f" ]; then die 'cannot read %s' "$f"; fi
  [ "$(stat -Lc %s -- "$f")" -le $((MAX_MB * 1048576)) ] || die '%s is too large (more than %s MB): ask for calendars and contacts only' "$f" "$MAX_MB"
done
[ "$PHOTOS" = 1 ] || [[ " ${APPS:-} " == *" radicale "* ]] || die 'the calendars are not installed: sudo box apps add radicale'
not_updating
if [ "${BOX_LOCK_HELD:-}" != 1 ]; then exec 9> /run/hearthold-box.lock; flock -n 9 || die 'another command is working on the box (installation, backup or update)'; fi

if [ "$PHOTOS" = 1 ]; then photos "$@"; exit 0; fi
if [ ${#FILES[@]} = 1 ] && [[ "${FILES[0]}" = on || "${FILES[0]}" = off ]]; then
  turn() { # As the owner of that folder: the container has no capability to write in the folder of another.
    compose run --rm --no-deps -T -e BOX_MESSAGES="$MSG_LANG" --user "$(stat -c %u:%g "$BOX_DIR/hearthold/config")" -v "$BOX_DIR/hearthold:/out" \
      -e BOX_CONFIG=/out/config/hearthold.json -e BOX_MOVING="$1" hearthold box-wire moving < /dev/null
  }
  restart() { compose up -d --wait --no-deps --force-recreate hearthold; }
  if [ "${FILES[0]}" = off ]; then turn off && restart; say 'Moving in from a phone is off. What was added stays.'; exit 0; fi
  if [ "$(sed -n 's/^BOX_PUBLIC=//p' "$BOX_DIR/.env")" = 1 ]; then die 'this box is open to the Internet (--public): not from a phone. On this machine: sudo box import FILE'; fi
  [ -s "$BOX_DIR/secrets/radicale_import_password" ] || die 'the account for this is missing: sudo box setup'
  if ! { turn on && restart; }; then turn off || true; restart || true; die 'Hearthold did not start with this setting: it was put back'; fi
  say 'On a phone connected for the whole household (sudo box devices add): House tab, « Moving in ». When you are done: sudo box import off'
  exit 0
fi

wire() { # show | go   FILE
  compose run --rm --no-deps -T -e BOX_MESSAGES="$MSG_LANG" --user 0:0 -e BOX_IMPORT="$1" -e BOX_IMPORT_NAME="${2##*/}" -e BOX_RADICALE_USER="$CAL_USER" -e BOX_TZ="$(sed -n 's/^TZ=//p' "$BOX_DIR/.env")" \
    -e BOX_RADICALE_PASSWORD_FILE=/run/box/pw -v "$BOX_DIR/secrets/radicale_family_password:/run/box/pw:ro" hearthold box-wire import < "$2"
}
fresh=0
for f in "${FILES[@]}"; do
  printf '\n%s\n' "$f"
  r=$(wire show "$f") || die 'nothing was added'
  fresh=$((fresh + ${r%% *}))
done
printf '\n'
if [ "$fresh" = 0 ]; then say 'All of it is already on the box. Nothing to add.'; exit 0; fi
say 'Only adds, in calendars of their own and an address book « Contacts »: nothing is changed nor deleted, on the box or at the former service.'
if [ "$YES" = 0 ]; then
  [ -t 0 ] || die 'nothing was added: to go on without a question, --yes'
  t 'Add them to the box? [y/N] '; read -r a || a=""
  case "$a" in [yYoO]*) ;; *) say 'nothing was added'; exit 1 ;; esac
fi
missing=0
for f in "${FILES[@]}"; do
  printf '\n%s\n' "$f"
  r=$(wire go "$f") || die 'it stopped on the way. What arrived stays: the same command goes on from there'
  missing=$((missing + ${r##* }))
done
printf '\n'
[ "$missing" = 0 ] || die '%s did not arrive (listed above). Keep them at the former service' "$missing"
say 'All of it is on the box. Look at it on a phone (sudo box pair) before you delete anything at the former service.'
