#!/usr/bin/env bash
# A box installed on a machine made for this test, then attacked, run by CI once a week (as root):
#   box/test/e2e-attack.sh IMAGE      (a local build of Hearthold, e.g. hearthold:ci)
# Never on a box that is used: it needs a machine without one. The attacks are in attack.mjs. The random requests come from a
# seed, shown at the start: ATTACK_SEED=… sends the same ones again.
set -euo pipefail
export BOX_MESSAGES=en; systemctl set-environment BOX_MESSAGES=en 2>/dev/null || true   # messages are read here in English, whatever --lang
IMAGE=${1:?Hearthold image to test, e.g. hearthold:ci}
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
BOX=/opt/hearthold-box; SEED=${ATTACK_SEED:-$(date +%s)}
fail() { echo "FAIL: $*" >&2; exit 1; }
ok() { echo "ok - $*"; }
FOUND=0; found() { echo "FOUND: $*"; FOUND=1; }   # an attack that works does not stop the others: all are told at the end
[ ! -e "$BOX" ] || fail "there is a box on this machine already: this test attacks the one it installs itself, never another"
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
echo "seed of the random requests: $SEED"

# What the machine listens on, one line for each: protocol and address. Twice, 5 s apart: a port open for one moment is not kept.
listening() { ss -Hlntu | awk '{print $1, $5}' | sort -u; }
steady() { listening > "$T/l1"; sleep 5; listening | comm -12 "$T/l1" -; }
steady > "$T/before"

"$HERE/install.sh" --yes --lang fr --apps radicale,actual,wallos,vaultwarden,immich,adguard --hearthold-image "$IMAGE" > "$T/install" 2>&1 || { tail -n 40 "$T/install" >&2; fail "installation"; }
systemctl stop hearthold-box-alerts.timer   # its own checks would come in the middle
IP=$(sed -n 's/^BOX_IP=//p' "$BOX/.env")
CA=(--cacert "$BOX/home/hearthold-box-root.crt")
compose() { docker compose --project-directory "$BOX" -f "$BOX/compose.yaml" --env-file "$BOX/.env" "$@"; }
containers() { docker ps -q --filter label=com.docker.compose.project=hearthold-box; }
cid() { docker ps -q --filter label=com.docker.compose.project=hearthold-box --filter "label=com.docker.compose.service=$1"; }

# 1. The ports: those written here, on the address of the box, and no other.
{ for p in 80 443 8443 8444 8445 8446 8447 8448 8449 8450; do echo "tcp $IP:$p"; done; echo "tcp $IP:53"; echo "udp $IP:53"; } | sort > "$T/expected"
ports() { # WHEN
  local more less; steady > "$T/now"
  more=$(comm -13 "$T/before" "$T/now" | comm -23 - "$T/expected"); less=$(comm -23 "$T/expected" "$T/now")
  [ -z "$more" ] || found "$1, open and not expected: $(tr '\n' ',' <<< "$more")"
  [ -z "$less" ] || found "$1, expected and closed: $(tr '\n' ',' <<< "$less")"
}
python3 -m http.server 18996 --bind 0.0.0.0 >/dev/null 2>&1 & other=$!   # this check sees a port too many
sleep 1; seen=$(ports try); FOUND=0; kill "$other"
case "$seen" in *'tcp 0.0.0.0:18996'*) ;; *) fail "a port opened on purpose is not seen: ${seen:-nothing}" ;; esac
ports "after the installation"
ok "ports looked at"

# 2. A household: a paper for each member, one for both, one for nobody, a payslip; an appointment.
ADMIN=$(cat "$BOX/secrets/paperless_admin_password"); API="https://$IP:8443/api"
paperless() { curl -fsS "${CA[@]}" -u "admin:$ADMIN" "$@"; }
first() { paperless -G --data-urlencode "name__iexact=$2" "$API/$1/" | jq -e '.results[0].id'; }
FIELD=$(first custom_fields 'Échéance') || fail "no field for the deadlines"
BILL=$(first document_types 'Facture') || fail "no type for the bills"
PAY=$(first document_types 'Fiche de paie') || fail "no type for the payslips"
# Without an owner: the account of Hearthold does not see the tags of somebody else, and hides their papers (docs/membres.md).
declare -A TAG; for n in Camille Alex Commun; do TAG[$n]=$(paperless -H 'Content-Type: application/json' -d "{\"name\":\"$n\",\"matching_algorithm\":0,\"owner\":null}" "$API/tags/" | jq -e .id) || fail "tag $n"; done
for n in Camille Alex Commun Nobody Payslip; do
  python3 - "Zircon-$n" > "$T/$n.pdf" <<'EOF'
import sys
page = f'BT /F1 24 Tf 60 700 Td ({sys.argv[1]} Montant 12,00 EUR) Tj ET'
parts = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
         f'<< /Length {len(page)} >>\nstream\n{page}\nendstream', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>']
out, at = '%PDF-1.4\n', []
for i, p in enumerate(parts): at.append(len(out)); out += f'{i + 1} 0 obj\n{p}\nendobj\n'
print(out + 'xref\n0 6\n0000000000 65535 f \n' + ''.join(f'{x:010} 00000 n \n' for x in at) + f'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n{len(out)}\n%%EOF')
EOF
  type=$BILL; [ "$n" != Payslip ] || type=$PAY
  paperless -o /dev/null -F "document=@$T/$n.pdf" -F "title=Zircon-$n" -F "document_type=$type" ${TAG[$n]:+-F "tags=${TAG[$n]}"} "$API/documents/post_document/" || fail "paper $n"
done
PAPERS='{}'
for n in Camille Alex Commun Nobody Payslip; do
  id=""; for _ in $(seq 90); do id=$(paperless "$API/documents/?title__icontains=Zircon-$n" | jq '.results[0].id // empty'); [ -z "$id" ] || break; sleep 2; done
  [ -n "$id" ] || fail "the paper $n never arrived"
  paperless -o /dev/null -X PATCH -H 'Content-Type: application/json' -d "{\"custom_fields\":[{\"field\":$FIELD,\"value\":\"$(date -d '+5 days' +%F)\"}]}" "$API/documents/$id/" || fail "deadline of the paper $n"
  PAPERS=$(jq -c --arg n "$n" --argjson id "$id" '.[$n] = $id' <<< "$PAPERS")
done
DAY=$(date -u -d tomorrow +%Y%m%d); CALPW=$(cat "$BOX/secrets/radicale_family_password")
printf 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//e2e//EN\r\nBEGIN:VEVENT\r\nUID:e2e@hearthold\r\nDTSTAMP:%sT080000Z\r\nDTSTART:%sT090000Z\r\nSUMMARY:Zircon-Appointment\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n' "$DAY" "$DAY" > "$T/e.ics"
curl -fsS "${CA[@]}" -o /dev/null -u "famille:$CALPW" -X PUT -H 'Content-Type: text/calendar' --data-binary "@$T/e.ics" "https://$IP:8445/famille/famille/e2e.ics" || fail "appointment"

CONFIG=$BOX/hearthold/config/hearthold.json
members() { # JSON: the members, written in the same file, which keeps its owner and its rights
  python3 - "$CONFIG" "$1" <<'EOF'
import json, sys
with open(sys.argv[1], encoding='utf-8') as f: c = json.load(f)
c['members'] = json.loads(sys.argv[2]); c['shared'] = {'paperless_tags': ['Commun']}
with open(sys.argv[1], 'w', encoding='utf-8') as f: json.dump(c, f, indent=2, ensure_ascii=False)
EOF
  compose up -d --wait --no-deps --force-recreate hearthold >/dev/null 2>&1 || fail "Hearthold does not start with these members"
}
CAMILLE='{"id":"camille","name":"Camille","paperless_tags":["Camille"]}'
members "[$CAMILLE,{\"id\":\"alex\",\"name\":\"Alex\",\"paperless_tags\":[\"Alex\"]}]"
box import on > "$T/out" 2>&1 || fail "box import on: $(cat "$T/out")"
code() { box devices add "$@" --json 2>"$T/err" </dev/null | sed -n 's/.*"code":"\([^"]*\)".*/\1/p' || true; }
CODE=$(code --deposit --member camille); [ -n "$CODE" ] || fail "no code for a phone: $(cat "$T/err")"

# What the attacks need, for the time of the test, in a folder that only they read.
mkdir -m 700 "$T/a"; cp "$BOX/home/hearthold-box-root.crt" "$T/a/root.crt"
python3 - "$BOX/secrets" "$IP" "$PAPERS" "$SEED" > "$T/a/state.json" <<'EOF'
import json, os, sys
folder, ip, papers, seed = sys.argv[1:]
values = {n: open(os.path.join(folder, n), encoding='utf-8', errors='replace').read().strip() for n in sorted(os.listdir(folder)) if os.path.isfile(os.path.join(folder, n))}
papers = json.loads(papers)
print(json.dumps({'ip': ip, 'seed': int(seed), 'papers': papers, 'last': max(papers.values()), 'token': values['hearthold_token'], 'readonly': values['paperless_chat_ro'], 'deposit': values['paperless_deposit'],
  'calendar': values['radicale_family_password'], 'secrets': [{'name': n, 'value': v} for n, v in values.items() if len(v) >= 12]}))
EOF
[ "$(jq '.secrets | length' "$T/a/state.json")" -ge 8 ] || fail "too few secrets found to look for them"
chown -R 1000:1000 "$T/a"; chmod 711 "$T"
attack() { # NETWORK STEP [ARGS]
  local net=$1; shift; echo "-- $1"
  docker run --rm --network "$net" -v "$HERE/..:/repo:ro" -v "$T/a:/state" --user 1000:1000 --entrypoint node "$IMAGE" /repo/box/test/attack.mjs /state "$@" || FOUND=1
}
attack host pair camille "$CODE"
attack host pair lost "$(code --household)"
LOST=$(box devices list --json </dev/null | jq -r '.[] | select(.member == null).id'); [ "$(wc -w <<< "$LOST")" = 1 ] || fail "the phone to remove later is not the only one of the household: $LOST"
attack host pair household "$(code --household)"; attack host pair alex "$(code --member alex)"
attack host guess "$(code --household)"

# From here on, nothing may stop nor start again by itself.
state() { containers | xargs docker inspect -f '{{index .Config.Labels "com.docker.compose.service"}} started {{.State.StartedAt}}, restarted {{.RestartCount}} times, out of memory: {{.State.OOMKilled}}' | sort; }
state > "$T/state"; SINCE=$(date -u +%Y-%m-%dT%H:%M:%SZ)

# 3. Without the right; as a member; with booby-trapped files; at random.
attack host norights
attack host members
attack host papers
attack host exports
attack host random
attack "container:$(cid hearthold)" raw

# 4. What is left of it.
state | diff "$T/state" - > "$T/diff" || found "applications stopped or started again: $(cat "$T/diff")"
for _ in $(seq 24); do sick=$(containers | xargs docker inspect -f '{{index .Config.Labels "com.docker.compose.service"}} {{if .State.Health}}{{.State.Health.Status}}{{else}}healthy{{end}}' | grep -v ' healthy$' || true); [ -n "$sick" ] || break; sleep 5; done
[ -z "$sick" ] || found "applications that are not well: $sick"
ports "after the attacks"
for c in $(containers); do   # a program started by a paper, or a file written elsewhere than in its place
  if docker exec "$c" sh -c 'ls -d /tmp/hh-attacked* /etc/cron.d/hh-attacked*' 2>/dev/null | grep -q .; then found "a file left by an attack in $(docker inspect -f '{{.Name}}' "$c")"; fi
done
[ -z "$(find / -xdev -name 'hh-attacked*' -not -path '/proc/*' -print -quit 2>/dev/null)" ] || found "a file left by an attack on the machine"
paperless "$API/documents/?page_size=200" | jq -r '.results[].title' > "$T/titles"
# shellcheck disable=SC2016  # the signs themselves
if grep -n '[<>/{}$`;]' "$T/titles"; then found "titles made of a booby-trapped name"; fi
compose logs --no-color --since "$SINCE" > "$T/logs" 2>&1
python3 - "$T/a/state.json" "$T/logs" <<'EOF' || FOUND=1
import json, sys
logs = open(sys.argv[2], encoding='utf-8', errors='replace').read()
seen = [s['name'] for s in json.load(open(sys.argv[1], encoding='utf-8'))['secrets'] if s['value'] in logs]
if seen: print('FOUND: secrets in the logs: ' + ', '.join(seen)); sys.exit(1)
EOF
compose logs --no-color --no-log-prefix --since "$SINCE" hearthold | grep -aE 'Error:|node:internal|failed' | cut -c1-200 | sort | uniq -c | sort -rn | head -n 20 || true

# 5. A phone removed, then a member who left: every route is closed to them.
box devices remove "$LOST" </dev/null >/dev/null || fail "box devices remove"
attack host removed lost
members "[$CAMILLE]"
attack host removed alex

[ "$FOUND" = 0 ] || { compose logs --tail 60 hearthold >&2 || true; fail "see the lines « FOUND » above. Same random requests: ATTACK_SEED=$SEED"; }
ok "nothing found: ports, rights, removed phones, members, booby-trapped files, random requests"
