/* Szukanie głosem na komputerze. Okno programu nie ma własnego rozpoznawania mowy, więc na chwilę otwiera się małe okienko
   przeglądarki Edge albo Chrome (osobny profil programu), która zamienia mowę na tekst. Tekst wraca przez adres 127.0.0.1 z losowym kluczem.
   Zgodę na mikrofon daje użytkownik w tym okienku; stały port sprawia, że przeglądarka ją pamięta. */
const http = require('http'), fs = require('fs'), path = require('path'), { spawn } = require('child_process'), { randomBytes } = require('crypto');
const PORTS = [47813, 47823, 47833];
function browsers() {
  const e = process.env, P = process.platform, l = [];
  if (P === 'win32') for (const [p, n] of [['Google\\Chrome\\Application\\chrome.exe', 'chrome'], ['Microsoft\\Edge\\Application\\msedge.exe', 'edge']]) for (const d of [e['ProgramFiles(x86)'], e.ProgramFiles, e.ProgramW6432, e.LOCALAPPDATA]) if (d) l.push([path.join(d, p), n]);
  if (P === 'darwin') l.push(['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', 'chrome'], ['/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', 'edge']);
  if (P === 'linux') l.push(['/usr/bin/google-chrome-stable', 'chrome'], ['/usr/bin/google-chrome', 'chrome'], ['/opt/google/chrome/chrome', 'chrome'], ['/usr/bin/microsoft-edge-stable', 'edge'], ['/usr/bin/microsoft-edge', 'edge']); // zwykłe Chromium nie ma usługi rozpoznawania mowy
  const seen = new Set(); return l.filter(([f, n]) => !seen.has(n) && fs.existsSync(f) && seen.add(n));
}
const page = (t, lang, nonce) => `<!doctype html><html lang="${lang.slice(0, 2)}"><head><meta charset="utf-8"><title>Radio by Paker</title><style nonce="${nonce}">
:root{color-scheme:light dark;--bg:#f4f6fb;--tx:#172033;--mu:#55627a}@media(prefers-color-scheme:dark){:root{--bg:#0b101b;--tx:#eef3fb;--mu:#a9b8d0}}body{margin:0;height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;background:var(--bg);color:var(--tx);font:18px/1.4 "Segoe UI",system-ui,sans-serif;text-align:center}
i{width:72px;height:72px;border-radius:50%;background:#c2570c;display:grid;place-items:center}i.on{animation:p 1.2s infinite}@keyframes p{50%{box-shadow:0 0 0 16px rgba(230,120,20,.25)}}@media(prefers-reduced-motion:reduce){i.on{animation:none}}svg{width:36px;height:36px;fill:none;stroke:#fff;stroke-width:2;stroke-linecap:round}b{min-height:1.4em;padding:0 16px;overflow-wrap:anywhere}small{color:var(--mu);padding:0 16px}</style></head>
<body><i id="i"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3"/></svg></i><b id="t" role="status"></b><small id="s"></small><script nonce="${nonce}">
(function(){var T=${JSON.stringify(t).replace(/</g, '\\u003c')},g=function(x){return document.getElementById(x)},R=window.SpeechRecognition||window.webkitSpeechRecognition,sent=false,last='',t0=Date.now(),tr=null;
function send(o){if(sent)return;sent=true;fetch(location.pathname,{method:'POST',body:JSON.stringify(o),keepalive:true}).then(function(){window.close()},function(){window.close()})}
g('s').textContent=T.say;if(!R){send({err:'missing'});return}var r=new R();r.lang=${JSON.stringify(lang)};r.maxAlternatives=5;r.interimResults=true;g('t').textContent=T.allow;
r.onstart=r.onaudiostart=function(){g('i').className='on';if(!last)g('t').textContent=T.listen};
r.onresult=function(e){var x=e.results[e.results.length-1],l=[].map.call(x,function(a){return a.transcript.trim()}).filter(Boolean);if(!l.length)return;last=l[0];g('t').textContent=last;if(x.isFinal)send({texts:l})};
r.onerror=function(e){if(e.error==='no-speech'&&!last)return;send(last?{texts:[last]}:{err:e.error})};r.onend=function(){if(last)send({texts:[last]});else if(Date.now()-t0<15000)setTimeout(go,150);else send({err:'no-speech'})}; /* Edge kończy nasłuch przy ciszy: słuchamy dalej, do 15 sekund */
document.addEventListener('keydown',function(e){if(e.key==='Escape')send({err:'aborted'})});window.addEventListener('pagehide',function(){if(!sent)navigator.sendBeacon(location.pathname,JSON.stringify({err:'aborted'}))});function go(){if(sent)return;try{if(tr)r.start(tr);else r.start()}catch(x){send({err:'missing'})}}
if(T.track)navigator.mediaDevices.getUserMedia({audio:true}).then(function(m){tr=m.getAudioTracks()[0];go()}).catch(function(x){send({err:'start '+x})});else go()})();
</script></body></html>`;
let now = null, left = null; // left: okienko, które właśnie się zamyka
const gone = () => new Promise((ok) => { const c = left; if (!c || c.exitCode !== null || c.signalCode) { ok(); return; } c.once('exit', () => ok()); try { c.kill(); } catch { /* już zamknięte */ } setTimeout(ok, 2000); });
function stop() { if (now) now({ err: 'aborted' }, true); }
function quit() { stop(); try { if (left) left.kill(); } catch { /* już zamknięte */ } }
/* {texts:[…]} albo {err}; o: lang, text:{say,listen,allow}, profile (folder), bounds, extra (tylko testy), use (tylko testy) */
async function listen(o) {
  stop(); await gone(); const list = o.use || browsers(); let last = { err: 'missing' };
  for (const [exe, name] of list) { last = await once(exe, name, o); if (!last.texts) await new Promise((r) => setTimeout(r, 200)); if (last.texts || !/^(network|service-not-allowed|language-not-supported|missing|start)$/.test(last.err)) return last; } // usługa tej przeglądarki nie działa: następna
  return last;
}
function once(exe, name, o) {
  return new Promise((ok) => {
    const key = randomBytes(24).toString('hex'), nonce = randomBytes(16).toString('hex'), lang = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(o.lang) ? o.lang : 'en-US'; let child = null, over = false, timer = 0, open = 0, port = 0;
    const srv = http.createServer((q, r) => {
      if (q.url !== '/' + key || q.headers.host !== '127.0.0.1:' + port) { r.writeHead(404); r.end(); return; }
      if (q.method === 'GET') { clearTimeout(open); r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; connect-src 'self'; frame-ancestors 'none'` }); r.end(page(o.text, lang, nonce)); return; }
      if (q.method !== 'POST') { r.writeHead(405); r.end(); return; }
      let b = ''; q.on('data', (c) => { b += c; if (b.length > 20000) q.destroy(); }); q.on('end', () => { r.writeHead(204); r.end(); let m; try { m = JSON.parse(b); } catch { return; } fin(Array.isArray(m.texts) && m.texts.length ? { texts: m.texts.slice(0, 5).map((x) => String(x).slice(0, 200)) } : { err: String(m.err || 'none').slice(0, 40) }); });
    });
    /* Okienko zamyka się samo (przeglądarka zdąży zapisać zgodę na mikrofon); po 3 s albo po przerwaniu zamyka je program */
    const fin = (v, hard) => { if (over) return; over = true; if (now === fin) now = null; clearTimeout(timer); clearTimeout(open); left = child; const kill = () => { try { if (child && child.exitCode === null) child.kill(); } catch { /* już zamknięte */ } }; if (hard) kill(); else setTimeout(kill, 3000).unref(); setTimeout(() => { srv.close(); if (srv.closeAllConnections) srv.closeAllConnections(); }, 300); ok(v); };
    now = fin; let i = 0;
    srv.on('error', () => { if (++i <= PORTS.length) srv.listen(i < PORTS.length ? PORTS[i] : 0, '127.0.0.1'); else fin({ err: 'start' }); });
    srv.on('listening', () => {
      if (over) { srv.close(); return; } port = srv.address().port; const b = o.bounds || {}, t0 = Date.now();
      const args = ['--user-data-dir=' + path.join(o.profile, name), '--no-first-run', '--no-default-browser-check', '--disable-sync', '--window-size=440,320', ...(b.x == null ? [] : ['--window-position=' + Math.round(b.x) + ',' + Math.round(b.y)]), ...(o.extra || []), '--app=http://127.0.0.1:' + port + '/' + key];
      try { child = spawn(exe, args, { stdio: 'ignore', shell: false }); } catch { fin({ err: 'start' }); return; }
      child.on('error', () => fin({ err: 'start' })); child.on('exit', (c) => { if (c) fin({ err: 'start' }); else if (Date.now() - t0 > 4000) setTimeout(() => fin({ err: 'aborted' }), 500); }); // okno zamknięte ręcznie; szybkie wyjście bez błędu = adres przejęło działające okno
      open = setTimeout(() => fin({ err: 'start' }), 15000); // strona się nie otworzyła
      timer = setTimeout(() => fin({ err: 'no-speech' }), 40000);
    });
    srv.listen(PORTS[0], '127.0.0.1');
  });
}
module.exports = { listen, stop, quit, browsers, page };
