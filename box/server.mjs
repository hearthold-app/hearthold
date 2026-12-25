// The pretended Hearthold: one page that reads, posts, and says so. Only on the address of the tunnel.
import https from 'node:https';
import fs from 'node:fs';
const [,, ip, dir] = process.argv;
https.createServer({ key: fs.readFileSync(dir + '/server.pem'), cert: fs.readFileSync(dir + '/server.crt') }, async (q, r) => {
  let n = 0; for await (const c of q) n += c.length;
  console.log(q.socket.remoteAddress, q.method, q.url, n);
  if (q.url === '/home/') { r.writeHead(200, { 'Content-Type': 'text/html' }); return r.end('<!doctype html><title>wait</title><h1>Hearthold</h1><script>fetch("add",{method:"POST",body:"x".repeat(300000)}).then(r=>r.text()).then(t=>{document.title=t;document.body.append(t)})</script>'); }
  r.end(q.url === '/home/big' ? Buffer.alloc(20e6) : `received ${n}`);
}).listen(8444, ip, () => console.log('ready'));
