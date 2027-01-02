// Układ stacji (Narzędzia): kafelki, kwadraty, samochodowy. Nic się nie nakłada ani nie wystaje, tło z okładki. NODE_PATH=…/node_modules CHROME_BIN=…
const assert = require('assert'), http = require('http'), fs = require('fs'), path = require('path'), { chromium } = require('playwright');
const root = path.join(__dirname, '../shared'), NAMES = ['Radio ZET', 'RMF FM', 'Radio ESKA Warszawa', 'Polskie Radio Trójka', 'Antyradio', 'Złote Przeboje', 'TOK FM', 'VOX FM', 'Radio Nowy Świat', 'Meloradio'];
const raw = Array.from({ length: 120 }, (_, i) => ({ stationuuid: 's' + i, name: NAMES[i % 10] + (i > 9 ? ' ' + i : ''), url: `https://x.invalid/${i}.mp3`, url_resolved: `https://x.invalid/${i}.mp3`, countrycode: 'PL', bitrate: 128, hls: 0, lastcheckok: 1, clickcount: 200 - i, votes: 1, tags: 'pop', favicon: '', homepage: '', codec: 'MP3', language: 'polish' }));
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="250" height="250"><defs><linearGradient id="a" x2="1" y2="1"><stop stop-color="#d81b60"/><stop offset="1" stop-color="#1e88e5"/></linearGradient></defs><rect width="250" height="250" fill="url(#a)"/><circle cx="125" cy="125" r="60" fill="#fdd835"/></svg>';
(async () => {
  const srv = http.createServer((q, r) => { try { const f = path.join(root, q.url.split('?')[0] === '/' ? 'index.html' : q.url.split('?')[0]); r.setHeader('content-type', { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp' }[path.extname(f)] || 'application/octet-stream'); r.end(fs.readFileSync(f)); } catch (e) { r.statusCode = 404; r.end(); } });
  await new Promise((ok) => srv.listen(0, 'localhost', ok)); const url = `http://localhost:${srv.address().port}/`;
  const b = await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined }), errors = [], bad = [];
  const p = await (await b.newContext({ viewport: { width: 1024, height: 600 }, locale: 'pl-PL', colorScheme: process.env.LIGHT ? 'light' : 'dark' })).newPage(); p.on('pageerror', (e) => errors.push(e.message));
  await p.route((u) => u.hostname !== 'localhost', (r) => { const u = r.request().url(), h = { 'access-control-allow-origin': '*' };
    if (/\/json\/stations/.test(u)) return r.fulfill({ json: raw, headers: h });
    if (/musicbrainz\.org\/ws/.test(u)) return r.fulfill({ json: { recordings: [{ score: 100, title: 'Małomiasteczkowy', 'artist-credit': [{ name: 'Dawid Podsiadło' }], releases: [{ id: '11111111-1111-1111-1111-111111111111', title: 'Małomiasteczkowy', status: 'Official', 'release-group': { id: '22222222-2222-2222-2222-222222222222', 'primary-type': 'Album' } }] }] }, headers: h });
    if (/coverartarchive\.org/.test(u)) return r.fulfill({ contentType: 'image/svg+xml', body: svg, headers: h }); return r.abort(); });
  await p.addInitScript(() => { localStorage.setItem('paker-lang', 'pl'); localStorage.setItem('paker-radio-welcomed', 'true'); if (!localStorage.getItem('paker-radio-view')) localStorage.setItem('paker-radio-view', '"country"'); HTMLMediaElement.prototype.play = function () { setTimeout(() => this.dispatchEvent(new Event('playing'))); return Promise.resolve(); }; });
  const ready = async () => { await p.locator('#grid .st').first().waitFor(); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close())); };
  const pick = async (a, n) => { await p.locator('#tl').click(); await p.locator(`[data-${a}="${n}"]`).click(); assert.strictEqual(await p.locator(`[data-${a}][aria-pressed="true"]`).getAttribute('data-' + a), String(n)); await p.keyboard.press('Escape'); };
  await p.goto(url); await ready(); const before = await p.locator('#grid .st').count(); await p.locator('#grid .st').nth(1).click(); await p.locator('#ks').waitFor();
  for (const l of [2, 3]) for (const s of [1, 2, 3]) {
    await p.setViewportSize({ width: 1024, height: 600 }); await p.waitForTimeout(200); await pick('ly', l); await pick('sz', s);
    for (const [width, height] of [[1024, 600], [1280, 720], [1920, 1080], [800, 480], [1280, 480], [390, 780], [320, 640], [844, 390], [640, 296], [800, 1280]]) for (const t of ['', 'Dawid Podsiadło - Małomiasteczkowy']) {
      await p.setViewportSize({ width, height }); await p.evaluate((x) => window.Radio.onTitle(x), t); await p.waitForTimeout(350); if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/u${l}-${s}-${width}x${height}${t ? '-t' : ''}.png` });
      const r = await p.evaluate((l) => {
        const R = (e) => e.getBoundingClientRect(), vis = (e) => R(e).width > 0 && R(e).height > 0, hit = (a, c) => a.left < c.right - 1 && c.left < a.right - 1 && a.top < c.bottom - 1 && c.top < a.bottom - 1, out = [], g = R(document.querySelector('#grid')), P = document.querySelector('#player'), pr = R(P);
        const parts = [...P.children].filter(vis), pl = parts.map(R); pl.forEach((a, i) => { if (a.right > pr.right + 1 || a.left < pr.left - 1 || a.bottom > pr.bottom + 1 || a.top < pr.top - 1) out.push('odtwarzacz wystaje: ' + parts[i].className); pl.slice(i + 1).forEach((c) => { if (hit(a, c)) out.push('odtwarzacz: nakładanie'); }); });
        const st = [...document.querySelectorAll('#grid .st')]; st.forEach((s, i) => { const a = R(s), t = R(s.querySelector('.tx')), o = R(s.querySelector('.logo')); if (t.bottom > a.bottom + 1 || t.top < a.top - 1 || o.bottom > a.bottom + 1 || o.top < a.top - 1 || hit(t, o)) out.push('stacja: treść'); if (a.bottom > g.bottom + 1 && innerHeight > 420) out.push('stacja ucięta'); if (document.documentElement.classList.contains('lay2') && (Math.abs(o.width - o.height) > 1 || o.width < 48)) out.push('logo ' + Math.round(o.width) + 'x' + Math.round(o.height)); });
        if (hit(g, pr)) out.push('lista pod odtwarzaczem'); if (document.documentElement.scrollWidth > innerWidth) out.push('szerokość');
        if (l === 3) { if (new Set(st.map((s) => Math.round(R(s).left))).size !== 1) out.push('lista nie w jednej kolumnie'); if (innerWidth > innerHeight && !(pr.width > innerWidth * 0.45 && pr.left < 2)) out.push('obraz nie po lewej'); const m = P.querySelector('#pl'); if (!vis(m) || R(m).bottom > pr.bottom) out.push('brak przycisku'); if (!vis(P.querySelector('#tl'))) out.push('brak Narzędzi'); }
        return { out: [...new Set(out)], n: st.length };
      }, l);
      if (r.out.length || r.n < (width < 400 && s > 1 ? 1 : height < 400 || l === 3 || width < 400 ? 2 : 4)) bad.push([l, s, width + 'x' + height, t ? 'tytuł' : '', r.n, ...r.out].join(' '));
      if (l === 2 && s === 1 && width === 1024 && !t) assert.ok(r.n > before, `kwadratów ${r.n}, kafelków ${before}`);
    }
  }
  // okładka w tle dużego okna
  await p.setViewportSize({ width: 1024, height: 600 }); await pick('sz', 1); await p.evaluate(() => { window.Radio.onTitle(''); window.Radio.onTitle('Dawid Podsiadło - Małomiasteczkowy'); });
  await p.locator('#player.art').waitFor({ timeout: 8000 }); assert.match(await p.evaluate(() => getComputedStyle(document.querySelector('#player'), '::before').backgroundImage), /coverartarchive/); if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/okladka.png' });
  await p.evaluate(() => window.Radio.onTitle('')); await p.waitForTimeout(200); assert.strictEqual(await p.locator('#player.art').count(), 0);
  // zapis wyboru, ulubione z gwiazdką i folderem, mapa, powrót do kafelków
  await p.reload(); await ready(); assert.ok(await p.evaluate(() => document.documentElement.classList.contains('lay3')));
  await pick('ly', 2); for (const i of [0, 2]) { await p.locator('#grid .st .fav').nth(i).click(); await p.waitForTimeout(300); await p.keyboard.press('Escape'); } await p.locator('[data-v=fav]').click(); await p.waitForTimeout(300); assert.strictEqual(await p.locator('#grid .st').count(), 2); if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/ulubione.png' });
  await pick('ly', 1); assert.ok(!await p.evaluate(() => /lay[23]/.test(document.documentElement.className)));
  // ikona obok koła zębatego: każde naciśnięcie włącza następny układ, pokazuje jego nazwę i zapisuje wybór, a nazwa programu jej nie zasłania
  for (const [width, height] of [[1280, 720], [1024, 600], [800, 480], [390, 780], [320, 640], [844, 390]]) {
    await p.setViewportSize({ width, height }); await p.waitForTimeout(250);
    for (const [n, name] of [[2, 'Kwadraty'], [3, 'Samochodowy'], [1, 'Kafelki']]) {
      await p.locator('#lay-next').click(); await p.waitForTimeout(150);
      assert.strictEqual(await p.evaluate(() => localStorage.getItem('paker-radio-lay')), String(n)); assert.strictEqual(await p.locator('#toast').textContent(), 'Układ stacji: ' + name); assert.strictEqual(await p.locator('#lay-next').getAttribute('title'), 'Układ stacji: ' + name);
      if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/ikona-${n}-${width}x${height}.png` });
      const o = await p.evaluate(() => { const R = (s) => document.querySelector(s).getBoundingClientRect(), a = R('#lay-next'), g = R('#paker-settings'), hit = (c) => c.width && a.left < c.right && c.left < a.right && a.top < c.bottom && c.top < a.bottom; return [a.right <= g.left, Math.abs(a.top - g.top) < 1, !['#about', '#tabs', '.search'].some((s) => hit(R(s)))]; });
      assert.deepStrictEqual(o, [true, true, true], `ikona układu ${n} ${width}x${height}`);
    }
  }
  assert.deepStrictEqual(bad, []); assert.deepStrictEqual(errors, []); await b.close(); srv.close(); console.log('uklad: OK');
})().catch((e) => { console.error(e); process.exit(1); });
