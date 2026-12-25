#!/usr/bin/env bash
# box import: the calendars and contacts of an official export of Google or Apple, added to Radicale (docs/quitter.md).
#   import.sh [--yes] FILE…  |  on | off       (called by « box », as root)
# on, off: the same from a phone of the whole household (« Moving in », in the House tab). Off at first.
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

YES=0 FILES=()
while [ $# -gt 0 ]; do
  case "$1" in --yes) YES=1 ;; --) shift; FILES+=("$@"); break ;; -*) FILES=(); break ;; *) FILES+=("$1") ;; esac; shift
done
if [ ${#FILES[@]} = 0 ]; then
  say 'sudo box import [--yes] FILE… | on | off' >&2
  say 'FILE: the export of Google (Takeout, calendars and contacts only) or of Apple: .zip, .ics or .vcf. How to get it: https://github.com/hearthold-app/hearthold/blob/main/docs/quitter.en.md' >&2
  exit 2
fi
[[ ${#FILES[@]} = 1 && ( "${FILES[0]}" = on || "${FILES[0]}" = off ) ]] || for f in "${FILES[@]}"; do
  if [ ! -f "$f" ] || [ ! -r "$f" ]; then die 'cannot read %s' "$f"; fi
  [ "$(stat -Lc %s -- "$f")" -le $((MAX_MB * 1048576)) ] || die '%s is too large (more than %s MB): ask for calendars and contacts only' "$f" "$MAX_MB"
done
[[ " ${APPS:-} " == *" radicale "* ]] || die 'the calendars are not installed: sudo box apps add radicale'
[ ! -s "$BOX_DIR/.update/phase" ] || die 'an update is under way, or was interrupted. If none is running: sudo box update'
if [ "${BOX_LOCK_HELD:-}" != 1 ]; then exec 9> /run/hearthold-box.lock; flock -n 9 || die 'another command is working on the box (installation, backup or update)'; fi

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
  compose run --rm --no-deps -T -e BOX_MESSAGES="$MSG_LANG" --user 0:0 -e BOX_IMPORT="$1" -e BOX_IMPORT_NAME="${2##*/}" -e BOX_RADICALE_USER="$CAL_USER" \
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
