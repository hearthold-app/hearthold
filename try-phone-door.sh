#!/usr/bin/env bash
# The real Caddy in front of the real Hearthold (its invented household): does anything but /home/ answer at the door of the phones,
# even with a valid token of the AI? Usage: try-phone-door.sh FOLDER_OF_HEARTHOLD. Containers thrown away at the end.
set -u
export MSYS_NO_PATHCONV=1
here=$(cd "$(dirname "$0")" && pwd); code=$(cd "$1" && pwd); command -v cygpath >/dev/null && { here=$(cygpath -m "$here"); code=$(cygpath -m "$code"); }
N=hh-door-$$; T=$(printf 't%.0s' $(seq 40)); trap 'docker rm -f $N-app $N-caddy >/dev/null 2>&1; docker network rm $N >/dev/null 2>&1' EXIT
docker network create $N >/dev/null
docker run -d --name $N-app --network $N --network-alias hearthold -v "$code:/app:ro" -w /app -e HEARTHOLD_HOST=0.0.0.0 -e HEARTHOLD_PORT=8765 -e HEARTHOLD_TOKEN=$T node:24-alpine node src/cli.mjs serve --demo --http >/dev/null
docker run -d --name $N-caddy --network $N -v "$here/box/phones.caddy:/etc/caddy/Caddyfile:ro" -e TUNNEL_ADDRESS=0.0.0.0 caddy:2-alpine >/dev/null
docker exec -i $N-app node --input-type=module - $T $N-caddy <<'JS'
import tls from 'node:tls';
import net from 'node:net';
const [T, DOOR] = process.argv.slice(2), wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** Raw: no client in between tidies the path. */
const ask = (door, line, extra = '', body = '') => new Promise((ok) => {
  const s = door ? tls.connect({ host: DOOR, port: 8460, servername: 'box.test', rejectUnauthorized: false }) : net.connect(8765, '127.0.0.1');
  let out = ''; s.setTimeout(5000, () => s.destroy());
  s.on(door ? 'secureConnect' : 'connect', () => s.write(`${line} HTTP/1.1\r\nHost: box.test:8460\r\nConnection: close\r\n${extra}Content-Length: ${body.length}\r\n\r\n${body}`));
  s.on('data', (d) => { out += d; }).on('error', (e) => ok(`error ${e.code}`)).on('close', () => ok(`${out.split(' ')[1] || 'closed'} ${/serverInfo|"result"/.test(out) ? 'MCP ANSWERS' : /BEGIN:VCAL/.test(out) ? 'CALENDAR' : ''}`.trim()));
});
const rpc = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } });
const auth = `Authorization: Bearer ${T}\r\n`, json = 'Content-Type: application/json\r\n';
for (let i = 0; i < 40 && !(await ask(true, 'GET /home/')).startsWith('200'); i++) await wait(500);
let bad = 0;
const say = (what, got, good) => { if (!good) bad++; console.log(good ? 'ok  ' : 'BAD ', what.padEnd(46), got); };
let r = await ask(false, 'POST /mcp', auth + json, rpc); say('witness: /mcp straight to Hearthold', r, r.includes('MCP ANSWERS'));
r = await ask(false, 'POST /home/..\\mcp', auth + json, rpc); console.log('     witness: /home/..\\mcp straight to Hearthold', r);
for (const p of ['/home/', '/home/app.mjs', '/home/data']) { r = await ask(true, `GET ${p}`); say(p, r, r.startsWith('200')); }
r = await ask(true, 'GET /home'); say('/home', r, r.startsWith('308'));
for (const p of ['/mcp', '//mcp', '/MCP', '/home/../mcp', '/home/%2e%2e/mcp', '/home/.%2e/mcp', '/home/..%2fmcp', '/home/..\\mcp', '/home\\..\\mcp', '/home/..%5cmcp', '/home/x/../../mcp', '/home/;/../mcp', '/home/./../mcp?a=/home/',
  'http://box.test:8460/mcp', 'http://box.test:8460/home/../mcp', '/health', '/calendar.ics?key=x', '/', '/homex'])
  for (const [k, e] of [['', json], [' + token', auth + json]]) { r = await ask(true, `POST ${p}`, e, rpc); say(p + k, r, /^4(00|04|05)$/.test(r)); }
r = await ask(true, 'GET /home/', auth); say('/home/ with a token of the AI', r, r.startsWith('404'));
console.log(bad ? `${bad} BAD` : 'ALL AS EXPECTED'); process.exit(bad ? 1 : 0);
JS
rc=$?; [ $rc = 0 ] || { docker logs --tail 8 $N-caddy 2>&1 | cut -c1-300; docker logs --tail 5 $N-app 2>&1 | cut -c1-300; }; exit $rc
