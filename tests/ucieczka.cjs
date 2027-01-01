// „Ucieknij od reklam”: wybór stacji z piosenką, powrót sam i na żądanie, anulowanie, wygląd przycisku. NODE_PATH=…/node_modules CHROME_BIN=… SHOTS=folder
const assert = require('assert'), http = require('http'), fs = require('fs'), path = require('path'), { chromium } = require('playwright'), root = path.join(__dirname, '../shared');
const NAMES = ['Radio ZET', 'RMF FM', 'Polskie Radio Program Trzeci Warszawa', 'Radio Nowy Świat', 'Antyradio', 'VOX FM'], T = ['Dawid Podsiadło - Małomiasteczkowy', 'RMF FM - Reklamy', 'Queen - Innuendo', 'Wiadomości', '', ''];
const raw = NAMES.map((name, i) => ({ stationuuid: 's' + i, name, url: `https://s${i}.invalid/live`, url_resolved: `https://s${i}.invalid/live`, countrycode: 'PL', bitrate: 128, hls: 0, lastcheckok: 1, clickcount: 200 - i, tags: 'pop', favicon: '' }));
const fav = (i) => ({ id: 's' + i, name: NAMES[i], url: raw[i].url, logo: '', home: '', cc: 'PL', tags: ['pop'], br: 128, hls: false });
(async () => {
  const srv = http.createServer((q, r) => { try { const f = path.join(root, q.url.split('?')[0] === '/' ? 'index.html' : q.url.split('?')[0]); r.setHeader('content-type', { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp' }[path.extname(f)] || 'application/octet-stream'); r.end(fs.readFileSync(f)); } catch (e) { r.statusCode = 404; r.end(); } });
  await new Promise((ok) => srv.listen(0, 'localhost', ok)); const url = `http://localhost:${srv.address().port}/`, b = await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined }), errors = [], bad = [];
  let titles = T.slice();
  async function open(favs, init) {
    const p = await (await b.newContext({ viewport: { width: 1100, height: 720 }, locale: 'pl-PL', colorScheme: process.env.LIGHT ? 'light' : 'dark' })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.clock.install();
    await p.route((u) => u.hostname !== 'localhost', (r) => { const u = new URL(r.request().url()), h = { 'access-control-allow-origin': '*' }, m = /^s(\d)\.invalid$/.exec(u.hostname);
      if (m && /status-json/.test(u.pathname)) return r.fulfill({ json: { icestats: { source: { listenurl: u.origin + '/live', title: titles[m[1]] } } }, headers: h });
      if (/\/json\/stations/.test(u.pathname)) return r.fulfill({ json: raw, headers: h }); return r.abort(); });
    await p.addInitScript((f) => { localStorage.setItem('paker-lang', 'pl'); localStorage.setItem('paker-radio-welcomed', 'true'); localStorage.setItem('paker-radio-view', '"country"'); localStorage.setItem('paker-radio-favs', JSON.stringify(f)); HTMLMediaElement.prototype.play = function () { setTimeout(() => this.dispatchEvent(new Event('playing'))); return Promise.resolve(); }; }, favs);
    if (init) await p.addInitScript(init);
    await p.goto(url); await p.clock.runFor(1200); await p.locator('#grid .st').first().waitFor(); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close())); return p;
  }
  const name = (p) => p.textContent('#player .now b'), pick = (p, n) => p.locator('#grid .st', { hasText: n }).click();
  const until = async (p, f, what) => { for (let i = 0; i < 60; i++) { if (await f()) return; await p.clock.runFor(50); await new Promise((r) => setTimeout(r, 20)); } throw new Error('nie doczekałem: ' + what); };
  // przycisk jest tylko wtedy, gdy jest dokąd uciec
  let p = await open([fav(1)]); await pick(p, 'RMF FM'); await until(p, async () => (await name(p)) === 'RMF FM', 'RMF'); assert.equal(await p.locator('#ad').count(), 0); await p.context().close();
  p = await open([1, 3, 4, 2].map(fav)); assert.equal(await p.locator('#ad').count(), 0, 'nic nie gra'); await pick(p, 'RMF FM'); await p.locator('#ad').waitFor(); assert.equal(await p.textContent('#ad'), 'Ucieknij od reklam');
  const flee = async () => { await p.locator('#ad').click(); await until(p, async () => (await name(p)) === NAMES[2], 'stacja z piosenką'); };
  // jedyna z piosenką, potem powrót sam po trzech minutach
  await flee(); assert.equal(await p.textContent('#ad'), 'Wróć do RMF FM'); assert.match(await p.textContent('#toast'), /Za 3 minuty wrócę do RMF FM/);
  await p.clock.runFor(170000); assert.equal(await name(p), NAMES[2]); await p.clock.runFor(12000); await until(p, async () => (await name(p)) === 'RMF FM', 'powrót'); assert.equal(await p.textContent('#ad'), 'Ucieknij od reklam');
  // powrót przyciskiem
  await flee(); await p.locator('#ad').click(); await until(p, async () => (await name(p)) === 'RMF FM', 'powrót przyciskiem'); await p.clock.runFor(200000); assert.equal(await name(p), 'RMF FM');
  // własny wybór stacji i zatrzymanie kasują powrót
  await flee(); await pick(p, 'VOX FM'); await p.clock.runFor(200000); assert.equal(await name(p), 'VOX FM'); await pick(p, 'RMF FM'); await flee(); await p.locator('#pl').click(); await p.clock.runFor(200000); assert.equal(await name(p), NAMES[2]); assert.equal(await p.locator('#ad').count(), 0);
  // nigdzie nie leci piosenka: zostaje ta sama stacja i komunikat
  titles = T.map(() => 'Reklama'); await pick(p, 'RMF FM'); await p.locator('#ad').click(); await until(p, async () => /Żadna ulubiona stacja/.test(await p.textContent('#toast')), 'komunikat'); assert.equal(await name(p), 'RMF FM'); titles = T.slice();
  // pełny ekran
  await p.locator('#player .logo.big').click(); await p.locator('[data-f=ad]').click(); await until(p, async () => (await p.textContent('[data-f=ad]')) === 'Wróć do RMF FM', 'pełny ekran'); if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/pelny.png' }); await p.keyboard.press('Escape');
  // wygląd we wszystkich układach: nic się nie nakłada ani nie wystaje
  const choose = async (a, n) => { await p.setViewportSize({ width: 1100, height: 720 }); await p.clock.runFor(300); await p.locator('#tl').click(); await p.locator(`[data-${a}="${n}"]`).click(); await p.keyboard.press('Escape'); };
  for (const l of [1, 2, 3]) for (const s of [1, 2, 3]) {
    await choose('ly', l); await choose('sz', s);
    for (const [width, height] of [[1920, 1080], [1280, 720], [1024, 600], [800, 480], [1280, 480], [390, 780], [360, 800], [320, 640], [844, 390], [640, 360], [800, 1280]]) for (const back of [true, false]) {
      await p.setViewportSize({ width, height }); if (((await p.textContent('#ad')) !== 'Ucieknij od reklam') !== back) { await p.evaluate(() => document.querySelector('#ad').click()); await until(p, async () => ((await p.textContent('#ad')) === (back ? 'Wróć do RMF FM' : 'Ucieknij od reklam')), 'zmiana'); }
      await p.clock.runFor(400); if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/a${l}-${s}-${width}x${height}${back ? '-w' : ''}.png` });
      const out = await p.evaluate(() => { const R = (e) => e.getBoundingClientRect(), vis = (e) => R(e).width > 0 && R(e).height > 0, hit = (a, c) => a.left < c.right - 1 && c.left < a.right - 1 && a.top < c.bottom - 1 && c.top < a.bottom - 1, o = [], P = document.querySelector('#player'), pr = R(P), parts = [...P.children].filter(vis), pl = parts.map(R);
        pl.forEach((a, i) => { if (a.right > pr.right + 1 || a.left < pr.left - 1 || a.bottom > pr.bottom + 1 || a.top < pr.top - 1) o.push('wystaje ' + parts[i].className); pl.slice(i + 1).forEach((c, j) => { if (hit(a, c)) o.push('nakłada się ' + parts[i].className + ' i ' + parts[i + 1 + j].className); }); });
        const ad = document.querySelector('#ad'), a = R(ad); if (!vis(ad) || a.width < 38 || a.height < 36) o.push('przycisk ' + Math.round(a.width) + 'x' + Math.round(a.height)); const n = R(P.querySelector('.now')); if (n.width < 70) o.push('mało miejsca na nazwę ' + Math.round(n.width));
        if (hit(R(document.querySelector('#grid')), pr)) o.push('lista pod odtwarzaczem'); if (document.documentElement.scrollWidth > innerWidth) o.push('szerokość'); const st = document.querySelectorAll('#grid .st'); if (!st.length) o.push('brak stacji'); return o; });
      if (out.length) bad.push([l, s, width + 'x' + height, back ? 'powrót' : '', ...out].join(' '));
    }
  }
  assert.deepStrictEqual(bad, []); assert.deepStrictEqual(errors, []); await b.close(); srv.close(); console.log('ucieczka: OK');
})().catch((e) => { console.error(e); process.exit(1); });
