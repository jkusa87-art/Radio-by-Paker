// Wielkość kafelków i napisów (Narzędzia): zapis, brak nakładania i ucinania na ekranach radia w samochodzie, telefonu i komputera. NODE_PATH=…/node_modules CHROME_BIN=…
const assert = require('assert'), http = require('http'), fs = require('fs'), path = require('path'), { chromium } = require('playwright');
const root = path.join(__dirname, '../shared');
const NAMES = ['Radio ZET', 'RMF FM', 'Radio ESKA Warszawa', 'Polskie Radio Trójka', 'Antyradio', 'Złote Przeboje', 'TOK FM', 'VOX FM', 'Radio Nowy Świat', 'Meloradio'];
const raw = Array.from({ length: 40 }, (_, i) => ({ stationuuid: 's' + i, name: NAMES[i % 10] + (i > 9 ? ' ' + i : ''), url: `https://x.invalid/${i}.mp3`, url_resolved: `https://x.invalid/${i}.mp3`, countrycode: 'PL', bitrate: 128, hls: 0, lastcheckok: 1, clickcount: 1000 - i, tags: 'pop' }));
(async () => {
  const srv = http.createServer((q, r) => { try { const f = path.join(root, q.url.split('?')[0] === '/' ? 'index.html' : q.url.split('?')[0]); r.setHeader('content-type', { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(f)] || 'application/octet-stream'); r.end(fs.readFileSync(f)); } catch (e) { r.statusCode = 404; r.end(); } });
  await new Promise((ok) => srv.listen(0, 'localhost', ok)); const url = `http://localhost:${srv.address().port}/`;
  const b = await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined }), errors = [], bad = [];
  const p = await (await b.newContext({ viewport: { width: 1024, height: 600 }, locale: 'pl-PL', colorScheme: 'dark' })).newPage(); p.on('pageerror', (e) => errors.push(e.message));
  await p.route((u) => u.hostname !== 'localhost', (r) => /\/json\/stations/.test(r.request().url()) ? r.fulfill({ json: raw, headers: { 'access-control-allow-origin': '*' } }) : r.abort());
  await p.addInitScript(() => { localStorage.setItem('paker-lang', 'pl'); localStorage.setItem('paker-radio-welcomed', 'true'); localStorage.setItem('paker-radio-view', '"country"'); HTMLMediaElement.prototype.play = function () { setTimeout(() => this.dispatchEvent(new Event('playing')), 10); return Promise.resolve(); }; });
  const ready = async () => { await p.locator('#grid .st').first().waitFor(); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close())); };
  await p.goto(url); await ready(); await p.locator('#grid .st').first().click(); await p.locator('#ks').waitFor(); await p.evaluate(() => window.Radio.onTitle('Dawid Podsiadło - Małomiasteczkowy'));
  const font = (s) => p.evaluate((x) => parseFloat(getComputedStyle(document.querySelector(x)).fontSize), s); let last = 0;
  assert.strictEqual(await font('.st .tx b'), 17); // radio w samochodzie: większe nazwy także w zwykłej wielkości
  for (const n of [1, 2, 3]) {
    await p.setViewportSize({ width: 1024, height: 600 }); await p.locator('#tl').click(); await p.locator(`[data-sz="${n}"]`).click(); assert.strictEqual(await p.locator('[data-sz][aria-pressed="true"]').getAttribute('data-sz'), String(n)); await p.keyboard.press('Escape');
    const f = await font('.st .tx b') + await font('#player .np'); assert.ok(f > last); last = f;
    for (const [width, height] of [[1024, 600], [1280, 720], [1920, 1080], [800, 480], [390, 780], [320, 640], [844, 390], [640, 296]]) {
      await p.setViewportSize({ width, height }); await p.waitForTimeout(350); if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/w${n}-${width}x${height}.png` });
      const r = await p.evaluate(() => {
        const R = (e) => e.getBoundingClientRect(), vis = (e) => R(e).width > 0, hit = (a, c) => a.left < c.right - 1 && c.left < a.right - 1 && a.top < c.bottom - 1 && c.top < a.bottom - 1, out = [], g = R(document.querySelector('#grid')), l = [...document.querySelectorAll('#player .logo, #player .now, #player button')].filter(vis).map(R);
        l.forEach((a, i) => { if (a.right > innerWidth + 1 || a.left < -1 || a.bottom > innerHeight + 1) out.push('odtwarzacz wystaje'); l.slice(i + 1).forEach((c) => { if (hit(a, c)) out.push('odtwarzacz: nakładanie'); }); });
        const st = [...document.querySelectorAll('#grid .st')]; st.forEach((s) => { const a = R(s), t = R(s.querySelector('.tx')), o = R(s.querySelector('.logo')); if (t.top < a.top - 1 || t.bottom > a.bottom + 1 || o.bottom > a.bottom + 1) out.push('kafelek: treść wystaje'); if (hit(t, R(s.querySelector('.fav')))) out.push('kafelek: gwiazdka na nazwie'); if (R(s.querySelector('.fav')).left - o.right < 90) out.push('kafelek: za mało miejsca na nazwę'); if (innerHeight > 420 && a.bottom > g.bottom + 1) out.push('kafelek ucięty'); });
        if (document.documentElement.classList.contains('big') && R(document.querySelector('#player .now')).width < 120) out.push('za wąski tytuł'); if (document.documentElement.scrollWidth > innerWidth) out.push('szerokość'); return { out: [...new Set(out)], n: st.length };
      });
      if (r.out.length || !r.n) bad.push([n, width + 'x' + height, r.n, ...r.out].join(' '));
    }
  }
  // telefon bokiem: kafelki lekko się zmniejszają, żeby zmieścił się drugi rząd, a na większym ekranie wracają do zwykłej wysokości
  await p.setViewportSize({ width: 1024, height: 600 }); await p.locator('#tl').click(); await p.locator('[data-sz="1"]').click(); await p.keyboard.press('Escape');
  const two = () => p.evaluate(() => { const g = document.querySelector('#grid'), l = [...g.querySelectorAll('.st')].map((e) => e.getBoundingClientRect()); return { n: l.length, cols: +g.style.getPropertyValue('--cols'), h: l[0].height, cut: l.some((r) => r.bottom > g.getBoundingClientRect().bottom + 1) }; });
  await p.setViewportSize({ width: 817, height: 384 }); await p.waitForTimeout(350); let t2 = await two(); assert.ok(t2.n === 2 * t2.cols && t2.h >= 56 && t2.h < 72 && !t2.cut, JSON.stringify(t2));
  await p.setViewportSize({ width: 1024, height: 600 }); await p.waitForTimeout(350); t2 = await two(); assert.strictEqual(t2.h, 72);
  await p.locator('#tl').click(); await p.locator('[data-sz="3"]').click(); await p.keyboard.press('Escape');
  await p.reload(); await ready(); assert.ok(await p.evaluate(() => document.documentElement.classList.contains('big3')));
  assert.deepStrictEqual(bad, []); assert.deepStrictEqual(errors, []); await b.close(); srv.close(); console.log('wielkosc: OK');
})().catch((e) => { console.error(e); process.exit(1); });
