// Logo stacji w prawdziwym Chromium: brak w katalogu, martwy link, ikona strony, za mała ikona, litery na końcu. Playwright sam blokuje /favicon.ico, więc strona ma tu apple-touch-icon.
const assert = require('assert'), http = require('http'), fs = require('fs'), path = require('path'), { chromium } = require('playwright');
const root = path.resolve(__dirname, '../shared'), svg = (n) => `<svg xmlns="http://www.w3.org/2000/svg" width="${n}" height="${n}"><rect width="${n}" height="${n}" fill="red"/></svg>`;
const st = (n, name, favicon, homepage) => ({ stationuuid: 's' + n, name, favicon, homepage, url: `https://x.invalid/${n}.mp3`, url_resolved: `https://x.invalid/${n}.mp3`, countrycode: 'PL', bitrate: 128, hls: 0, lastcheckok: 1, clickcount: 100 - n });
const list = [st(1, 'Radio Własne', 'https://ok.test/a.png', ''), st(2, 'Radio ZET', '', ''), st(3, 'ESKA Poznań', 'https://martwy.test/x.png', ''), st(4, 'Radio Małe', '', 'https://strona.test/x'), st(5, 'Radio Drobne', '', 'https://drobna.test/'), st(6, 'Radio Bez', '', 'https://www.facebook.com/bez')];
(async () => {
  const srv = http.createServer((q, r) => { try { const p = q.url.split('?')[0], f = path.join(root, p === '/' ? 'index.html' : p); r.setHeader('content-type', { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp' }[path.extname(f)] || 'text/plain'); r.end(fs.readFileSync(f)); } catch (e) { r.statusCode = 404; r.end(); } }); await new Promise((ok) => srv.listen(0, ok));
  const b = await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined }), p = await b.newPage({ locale: 'pl-PL' }), asked = [], errors = []; p.on('pageerror', (e) => errors.push(e.message));
  await p.route((u) => u.hostname !== 'localhost', (r) => {
    const u = new URL(r.request().url()); if (/radio-browser/.test(u.hostname)) return r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(/stations/.test(u.pathname) ? list : []) });
    asked.push(u.host + u.pathname); const n = u.hostname === 'ok.test' || u.hostname === 'gfx.radiozet.pl' || u.hostname === 'www.eska.pl' ? 100 : u.host + u.pathname === 'strona.test/apple-touch-icon.png' ? 48 : u.host + u.pathname === 'drobna.test/apple-touch-icon.png' ? 16 : 0;
    return n ? r.fulfill({ contentType: 'image/svg+xml', body: svg(n) }) : r.fulfill({ status: 404, body: '' });
  });
  await p.addInitScript(() => localStorage.setItem('paker-lang', 'pl')); await p.goto(`http://localhost:${srv.address().port}/`); await p.waitForFunction(() => /Radio Bez/.test(document.body.textContent), null, { timeout: 15000 }); await p.waitForTimeout(1200);
  const got = await p.evaluate(() => { const o = {}; for (const e of document.querySelectorAll('#grid .logo')) { const i = e.querySelector('img'); o[e.parentElement.querySelector('b').textContent] = i && e.classList.contains('img') ? new URL(i.src).host : ''; } return o; });
  for (const [n, h] of [['Radio Własne', 'ok.test'], ['Radio ZET', 'gfx.radiozet.pl'], ['ESKA Poznań', 'www.eska.pl'], ['Radio Małe', 'strona.test'], ['Radio Drobne', ''], ['Radio Bez', '']]) assert.strictEqual(got[n], h, n + ' ' + JSON.stringify(got));
  assert.ok(!asked.some((x) => /facebook/.test(x))); assert.deepStrictEqual(errors, []); await b.close(); srv.close(); console.log('PASS loga stacji');
})().catch((e) => { console.error(e); process.exit(1); });
