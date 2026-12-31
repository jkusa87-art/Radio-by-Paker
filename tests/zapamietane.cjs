// Zapamiętane utwory: serduszko, lista, stacja bez tytułu, historia, wąski ekran. NODE_PATH=…/node_modules CHROME_BIN=…
const assert = require('assert'), http = require('http'), fs = require('fs'), path = require('path'), { chromium } = require('playwright');
const root = path.join(__dirname, '../shared');
const raw = Array.from({ length: 6 }, (_, i) => ({ stationuuid: 's' + i, name: 'Stacja ' + i, url: `https://x.invalid/${i}.mp3`, url_resolved: `https://x.invalid/${i}.mp3`, countrycode: 'PL', bitrate: 128, hls: 0, lastcheckok: 1, clickcount: 1000 - i, tags: 'pop' }));
(async () => {
  const srv = http.createServer((q, r) => { try { const f = path.join(root, q.url.split('?')[0] === '/' ? 'index.html' : q.url.split('?')[0]); r.setHeader('content-type', { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(f)] || 'application/octet-stream'); r.end(fs.readFileSync(f)); } catch (e) { r.statusCode = 404; r.end(); } });
  await new Promise((ok) => srv.listen(0, 'localhost', ok));
  const b = await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined }), errors = [];
  const p = await (await b.newContext({ viewport: { width: 1280, height: 800 }, locale: 'pl-PL' })).newPage(); p.on('pageerror', (e) => errors.push(e.message));
  await p.route((u) => u.hostname !== 'localhost', (r) => /\/json\/stations/.test(r.request().url()) ? r.fulfill({ json: raw, headers: { 'access-control-allow-origin': '*' } }) : r.abort());
  await p.addInitScript(() => {
    if (!localStorage.getItem('paker-lang')) { localStorage.setItem('paker-lang', 'pl'); localStorage.setItem('paker-radio-welcomed', 'true'); localStorage.setItem('paker-radio-view', '"country"'); }
    HTMLMediaElement.prototype.play = function () { setTimeout(() => this.dispatchEvent(new Event('playing')), 10); return Promise.resolve(); };
    window.__copied = ''; Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { window.__copied = t; } } });
  });
  const url = `http://localhost:${srv.address().port}/`, ready = async () => { await p.locator('#grid .st').nth(3).waitFor(); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close())); };
  await p.goto(url); await ready();
  const songs = () => p.evaluate(() => JSON.parse(localStorage.getItem('paker-radio-songs') || '[]')), title = (t) => p.evaluate((x) => window.Radio.onTitle(x), t), shot = async (n) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${n}.png` }); }, tip = () => p.locator('#ks').getAttribute('title');
  await p.locator('#grid .st').first().click(); await p.locator('#ks').waitFor();
  // radio zatrzymane: serduszko zostaje i otwiera listę, niczego nie zapisując
  const quiet = () => p.waitForFunction(() => document.querySelector('#ks').title === 'Zapamiętane utwory'), sings = () => p.waitForFunction(() => document.querySelector('#ks').title === 'Zapamiętaj utwór');
  await sings(); await p.locator('#pl').click(); await quiet(); await shot('zatrzymane'); await p.locator('#ks').click(); await p.locator('.songs').waitFor(); assert.strictEqual((await songs()).length, 0); await p.keyboard.press('Escape');
  await p.locator('#player .logo.big').click(); await p.locator('.full [data-f="song"]').click(); await p.locator('.songs').waitFor(); assert.strictEqual((await songs()).length, 0); await p.keyboard.press('Escape'); await p.locator('#pl').click(); await sings();
  // stacja bez tytułu: nazwa stacji i godzina, drugi klik cofa
  await p.locator('#ks').click(); assert.strictEqual((await songs())[0].title, ''); assert.strictEqual((await songs())[0].n, 'Stacja 0'); await p.locator('#ks').click(); assert.strictEqual((await songs()).length, 0); await p.locator('#ks').click();
  // utwór z tytułem; powtórka tego samego utworu nie robi drugiego wpisu
  await title('Dawid Podsiadło - Małomiasteczkowy'); assert.strictEqual(await tip(), 'Zapamiętaj utwór'); await p.locator('#ks').click(); assert.strictEqual(await tip(), 'Usuń z zapamiętanych'); assert.match(await p.locator('#toast').textContent(), /Zapamiętano: Dawid/); await shot('odtwarzacz');
  await title('Inny <b>Wykonawca</b> - Drugi utwór'); assert.strictEqual(await tip(), 'Zapamiętaj utwór'); await title('DAWID PODSIADŁO - MAŁOMIASTECZKOWY'); assert.strictEqual(await tip(), 'Usuń z zapamiętanych'); assert.strictEqual((await songs()).length, 2);
  // z historii: utwór, który już przeleciał
  await p.locator('#tl').click(); await p.locator('.hi', { hasText: 'Drugi utwór' }).locator('[data-ks]').click(); assert.strictEqual((await songs()).length, 3); assert.match(await p.locator('#sgs').textContent(), /\(3\)/); await shot('narzedzia');
  // lista: tytuł i wykonawca osobno, kopiowanie, usuwanie; przetrwa ponowne uruchomienie
  await p.locator('#sgs').click(); const row = p.locator('.songs .hi'); assert.strictEqual(await row.count(), 3); assert.strictEqual(await row.nth(0).locator('b').textContent(), 'Drugi utwór'); assert.strictEqual(await row.nth(0).locator('em').textContent(), 'Inny <b>Wykonawca</b>'); assert.strictEqual(await row.nth(2).locator('b').textContent(), 'Nieznany utwór'); await shot('lista');
  await p.locator('#sgc').click(); assert.strictEqual((await p.evaluate(() => window.__copied)).split('\n').length, 3);
  await row.nth(1).locator('[data-sd]').click(); assert.strictEqual(await row.count(), 2); await p.keyboard.press('Escape'); assert.strictEqual(await tip(), 'Zapamiętaj utwór');
  await p.reload(); await ready(); await p.locator('#tl').click(); assert.match(await p.locator('#sgs').textContent(), /\(2\)/); await p.keyboard.press('Escape');
  // przyciski mieszczą się na każdym ekranie
  await p.locator('#grid .st').first().click(); await p.locator('#ks').waitFor(); await title('Bardzo Długa Nazwa Wykonawcy - Bardzo długi tytuł utworu, który się nie mieści');
  for (const [width, height] of [[320, 640], [390, 780], [560, 800], [640, 296], [844, 390], [800, 480], [1024, 600], [1280, 720]]) {
    await p.setViewportSize({ width, height }); await p.waitForTimeout(300); await shot(`ekran-${width}x${height}`);
    const f = await p.evaluate(() => { const l = [...document.querySelectorAll('#player button')].map((e) => e.getBoundingClientRect()).filter((r) => r.width); let hit = 0; l.forEach((a, i) => l.slice(i + 1).forEach((c) => { if (a.left < c.right - 1 && c.left < a.right - 1 && a.top < c.bottom - 1 && c.top < a.bottom - 1) hit++; })); return { hit, out: l.filter((r) => r.right > innerWidth + 1 || r.left < -1 || r.bottom > innerHeight + 1).length, over: document.documentElement.scrollWidth - innerWidth }; });
    assert.ok(!f.hit && !f.out && f.over <= 0, JSON.stringify([width, height, f]));
  }
  { // Android: jedna lista z powiadomieniem i samochodem; zmiana stamtąd od razu jest w programie
    const q = await (await b.newContext({ viewport: { width: 390, height: 780 }, locale: 'pl-PL' })).newPage(); q.on('pageerror', (e) => errors.push(e.message));
    await q.route((u) => u.hostname !== 'localhost', (r) => /\/json\/stations/.test(r.request().url()) ? r.fulfill({ json: raw, headers: { 'access-control-allow-origin': '*' } }) : r.abort());
    await q.addInitScript(() => {
      localStorage.setItem('paker-lang', 'pl'); localStorage.setItem('paker-radio-welcomed', 'true'); localStorage.setItem('paker-radio-view', '"country"');
      window.__songs = '[]'; window.PakerAndroid = new Proxy({ songs: () => window.__songs, saveSongs: (j) => { window.__songs = j; }, version: () => '1.0.0', current: () => '{}', carPlayed: () => '[]', recState: () => '{}', castState: () => '{}', canVoice: () => false, play: () => setTimeout(() => window.Radio.onPlayer('playing'), 10) }, { get: (t, k) => (k in t ? t[k] : () => '') });
    });
    await q.goto(url); await q.locator('#grid .st').nth(2).waitFor(); await q.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
    await q.locator('#grid .st').first().click(); await q.waitForFunction(() => document.querySelector('#ks').title === 'Zapamiętaj utwór'); await q.evaluate(() => window.Radio.onTitle('A1 - B1')); await q.locator('#ks').click();
    assert.strictEqual(await q.evaluate(() => JSON.parse(window.__songs)[0].title), 'A1 - B1');
    await q.evaluate(() => { window.__songs = '[]'; window.Radio.onSongs(); }); assert.strictEqual(await q.locator('#ks').getAttribute('title'), 'Zapamiętaj utwór');
    await q.evaluate(() => { window.__songs = JSON.stringify([{ t: 2, id: 'z', n: 'Z auta', title: 'C1 - D1' }]); }); await q.locator('#ks').click(); assert.deepStrictEqual(await q.evaluate(() => JSON.parse(window.__songs).map((x) => x.title)), ['A1 - B1', 'C1 - D1']);
  }
  assert.deepStrictEqual(errors, []); await b.close(); srv.close(); console.log('zapamietane: OK');
})().catch((e) => { console.error(e); process.exit(1); });
