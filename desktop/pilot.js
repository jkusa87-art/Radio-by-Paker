'use strict';
/* Telepilot na komputerze: http://adres:47815/<klucz>/ otwiera pilota (shared/pilot.html) na każdym telefonie w tej samej sieci.
   Polecenia wykonuje okno programu; bez klucza z kodu QR serwer odpowiada 404. */
const http = require('http'), os = require('os'), fs = require('fs'), path = require('path'), { randomBytes, timingSafeEqual } = require('crypto');
const PORT = 47815, HEAD = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY' };
const CSP = "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src http: https:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
let srv = null, key = '', port = 0, seen = 0;
const good = (k) => { const a = Buffer.from(String(k)), b = Buffer.from(key); return a.length === b.length && timingSafeEqual(a, b); };
/** Adresy komputera w sieci domowej; wirtualne karty na końcu. */
function addresses() {
  const o = []; for (const [n, l] of Object.entries(os.networkInterfaces())) for (const a of l || []) if ((a.family === 'IPv4' || a.family === 4) && !a.internal && /^(192\.168|10|172\.(1[6-9]|2\d|3[01]))\./.test(a.address)) o.push({ ip: a.address, bad: /virtual|vethernet|vmware|docker|wsl|tailscale|zerotier|^br-|^veth/i.test(n) ? 1 : 0 });
  return o.sort((a, b) => a.bad - b.bad).map((x) => x.ip);
}
/** ask(polecenie) → obietnica odpowiedzi z okna programu: {a: 'st'|'list'|'play'|'start'|'stop'|'next'|'prev'|'up'|'down', id, k, q} */
function start(k, ask) {
  key = /^[\w-]{16,64}$/.test(k || '') ? k : randomBytes(12).toString('base64url'); if (srv) return Promise.resolve(key);
  const s = http.createServer(async (q, r) => {
    r.on('error', () => {}); const u = new URL(q.url, 'http://x'), m = /^\/([\w-]+)\/(\w*)$/.exec(u.pathname); if (!m || !good(m[1])) return void r.writeHead(404, HEAD).end();
    if (q.method === 'GET' && m[2] === '') return void r.writeHead(200, { ...HEAD, 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': CSP }).end(fs.readFileSync(path.join(__dirname, 'app', 'pilot.html')));
    const p = u.searchParams, a = p.get('a'), cmd = q.method === 'GET' && m[2] === 'st' ? { a: 'st' } : q.method === 'GET' && m[2] === 'list' ? { a: 'list', k: String(p.get('k')), q: String(p.get('q') || '').slice(0, 100) } : q.method === 'POST' && m[2] === 'do' && ['play', 'start', 'stop', 'next', 'prev', 'up', 'down'].includes(a) ? { a, id: String(p.get('id') || '').slice(0, 300) } : null;
    if (!cmd) return void r.writeHead(404, HEAD).end(); seen = Date.now(); let o = null; try { o = await ask(cmd); } catch { /* okno nie odpowiada */ }
    if (typeof o !== 'string') return void r.writeHead(503, HEAD).end(); r.writeHead(200, { ...HEAD, 'Content-Type': 'application/json; charset=utf-8' }).end(o);
  }); s.maxConnections = 32; s.requestTimeout = 10000;
  return new Promise((ok, no) => { const go = (n) => { s.once('error', (e) => (n && e.code === 'EADDRINUSE' ? go(0) : no(e))); s.listen(n, () => { s.removeAllListeners('error'); s.on('error', () => {}); srv = s; port = s.address().port; ok(key); }); }; go(PORT); });
}
function stop() { const s = srv; srv = null; if (s) { s.close(); if (s.closeAllConnections) s.closeAllConnections(); } }
const state = () => ({ on: !!srv, used: Date.now() - seen < 6000, urls: srv ? addresses().map((ip) => `http://${ip}:${port}/${key}/`) : [] });
module.exports = { start, stop, state };
