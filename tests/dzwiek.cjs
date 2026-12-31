// Dźwięk, płynna zmiana stacji i pełny ekran z prawdziwym strumieniem (tony z lokalnego serwera). NODE_PATH=…/node_modules CHROME_BIN=… SHOTS=folder
const assert = require('assert'), http = require('http'), fs = require('fs'), path = require('path'), { chromium } = require('playwright'), root = path.join(__dirname, '../shared'), S = require('../shared/sound.js');
/* profile słuchawek i równa głośność bez przeglądarki */
const cv = S.curve(S.readProfile('Preamp: -6 dB\nFilter 1: ON PK Fc 1000 Hz Gain 5,0 dB Q 1.41')); assert.ok(Math.abs(cv[5] - 5) < 0.6 && Math.abs(cv[1]) < 0.6); assert.equal(S.readProfile('to nie profil'), null);
{ const l = S.leveler(); let g = 0; for (let i = 0; i < 60; i++) g = l.step(0.001, 0.1); assert.ok(Math.abs(g - 10) < 0.1); const w = l.step(1e-8, 3); assert.equal(w, g); l.fresh(); for (let i = 0; i < 20; i++) g = l.step(0.1, 0.1); assert.ok(Math.abs(g + 8) < 0.1); }
/* stacja: ton bez końca w WAV; „wolna” odpowiada dopiero po 1,5 s */
const R = 22050, wav = (hz, amp) => { const n = R * 60, b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(R, 24); b.writeUInt32LE(R * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(2 * Math.PI * hz * i / R) * amp * 32767), 44 + i * 2); return b; };
const SOUND = { s0: wav(440, 0.6), s1: wav(880, 0.06), s2: wav(300, 0.3) }, NAMES = ['Radio Głośne', 'Radio Ciche', 'Radio Milczące'];
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkaPhfDwAEhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
(async () => {
  const srv = http.createServer((q, r) => {
    const u = q.url.split('?')[0], m = /^\/(s\d)\.wav$/.exec(u); r.setHeader('access-control-allow-origin', '*'); if (u === '/logo.png') { r.setHeader('content-type', 'image/png'); return r.end(png); }
    if (m) return void setTimeout(() => { if (!SOUND[m[1]] || m[1] === 's2') { r.statusCode = 404; return r.end(); } r.setHeader('content-type', 'audio/wav'); r.end(SOUND[m[1]]); }, m[1] === 's1' ? 1500 : 0);
    try { const f = path.join(root, u === '/' ? 'index.html' : u); r.setHeader('content-type', { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' }[path.extname(f)] || 'application/octet-stream'); r.end(fs.readFileSync(f)); } catch (e) { r.statusCode = 404; r.end(); }
  });
  await new Promise((ok) => srv.listen(0, ok)); const url = `http://localhost:${srv.address().port}/`, air = `http://stacja.example:${srv.address().port}/`, raw = NAMES.map((name, i) => ({ stationuuid: 's' + i, name, url: `${air}s${i}.wav`, url_resolved: `${air}s${i}.wav`, countrycode: 'CZ', bitrate: 128, hls: 0, lastcheckok: 1, clickcount: 1000 - i, tags: 'pop', favicon: i ? '' : air + 'logo.png' }));
  const b = await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined, args: ['--host-resolver-rules=MAP stacja.example 127.0.0.1', '--no-proxy-server'] }), errors = [], shot = async (p, n) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/r-${n}.png` }); };
  async function open(viewport, colorScheme, locale, own) {
    const p = await (await b.newContext({ viewport, locale, colorScheme })).newPage(); p.on('pageerror', (e) => errors.push(e.message));
    await p.route((u) => !/^(localhost|stacja\.example)$/.test(u.hostname), (r) => /\/json\/stations/.test(r.request().url()) ? r.fulfill({ json: own ? raw : raw.map((x) => Object.assign({}, x, { url: x.url.replace(/^http:/, 'https:'), url_resolved: x.url.replace(/^http:/, 'https:') })), headers: { 'access-control-allow-origin': '*' } }) : r.abort());
    await p.addInitScript(([lang, own]) => {
      if (!localStorage.getItem('paker-lang')) { localStorage.setItem('paker-lang', lang); localStorage.setItem('paker-radio-welcomed', 'true'); localStorage.setItem('paker-radio-view', '"country"'); localStorage.setItem('paker-radio-cc', '"CZ"'); localStorage.setItem('paker-radio-snd', '{"eq":"bass","norm":false}'); }
      window.__a = []; const A = window.Audio; window.Audio = function () { const x = new A(); window.__a.push(x); return x; };
      const me = { version: () => '1.0.0', platform: () => 'win32', streamStart: () => true, streamRequest: () => true, tsOpen: async () => null }; if (own) window.paker = new Proxy(me, { get: (t, k) => (k in t ? t[k] : /^(castScan|pilot)/.test(String(k)) ? undefined : () => null) });
    }, [locale.slice(0, 2), own]);
    await p.goto(url); await p.locator('#grid .st').nth(2).waitFor(); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close())); return p;
  }
  const p = await open({ width: 1100, height: 720 }, 'dark', 'pl-PL', true), on = () => p.evaluate(() => window.__a.filter((x) => !x.paused && x.currentTime > 0).map((x) => x.src.slice(-6, -4))), st = (n) => p.locator('#grid .st', { hasText: n });
  async function until(t, f) { for (let i = 0; i < 100; i++) { if (await t.evaluate(f)) return; await t.waitForTimeout(150); } throw new Error('nie doczekałem: ' + f); } // CSP programu nie pozwala na waitForFunction
  /* tor dźwięku policzony próbka po próbce */
  const m = await p.evaluate(async () => { const run = async (amp, set) => { const c = new OfflineAudioContext(1, 48000, 48000), h = new window.PakerSound.Chain(c), o = c.createOscillator(), g = c.createGain(); o.frequency.value = 1000; g.gain.value = amp; o.connect(g).connect(h.pre); o.start(); h.set(Object.assign({ g: Array(10).fill(0), night: false, level: false }, set)); const x = (await c.startRendering()).getChannelData(0); let q = 0, t = 0; for (let i = 30000; i < 46000; i++) { q += x[i] * x[i]; t = Math.max(t, Math.abs(x[i])); } return [20 * Math.log10(Math.sqrt(q / 16000) / (amp / Math.SQRT2)), t]; }; const g = Array(10).fill(0); g[5] = 6; return { flat: await run(0.95), eq: await run(0.95, { g }), quiet: await run(0.02, { night: true }), loud: await run(0.95, { night: true }) }; });
  assert.ok(Math.abs(m.flat[0]) < 0.1 && Math.abs(m.eq[0]) < 0.3 && m.eq[1] <= 1.001 && m.quiet[0] - m.loud[0] > 8 && m.loud[1] <= 1, JSON.stringify(m));
  /* płynna zmiana: stara gra, aż nowa się połączy */
  await st('Radio Głośne').click(); await until(p, () => window.__a.some((x) => !x.paused && x.currentTime > 0.3)); assert.deepEqual(await on(), ['s0']);
  await st('Radio Ciche').click(); await p.waitForTimeout(800); assert.deepEqual(await on(), ['s0'], 'stara stacja gra w czasie łączenia'); assert.equal(await p.textContent('#player .now b'), 'Radio Ciche');
  await until(p, () => window.__a.some((x) => /s1/.test(x.src) && !x.paused && x.currentTime > 0.1)); await p.waitForTimeout(1200); assert.deepEqual(await on(), ['s1'], 'po połączeniu tylko nowa');
  await st('Radio Milczące').click(); await until(p, () => window.__a.every((x) => x.paused)); // nieczynna stacja nie zostawia poprzedniej w tle
  await st('Radio Głośne').click(); await p.waitForTimeout(700); await st('Radio Ciche').click(); await p.waitForTimeout(200); await p.click('#pl'); await p.waitForTimeout(1900); assert.deepEqual(await on(), [], 'zatrzymanie w czasie łączenia wycisza obie');
  /* okno „Dźwięk”: dawne ustawienie przeniesione, zmiana, własne ustawienie stacji, profil */
  await st('Radio Głośne').click(); await p.waitForTimeout(600); await p.click('#tl'); await p.click('#sdl'); assert.equal(await p.locator('[data-pre="1"]').getAttribute('aria-pressed'), 'true', 'dawny „Bas”'); await shot(p, 'dzwiek');
  await p.check('#s-own'); await p.click('[data-pre="7"]'); await p.check('#s-lev'); assert.deepEqual(await p.evaluate(() => [JSON.parse(localStorage.getItem('paker-radio-soundSt')).s0.level, (JSON.parse(localStorage.getItem('paker-radio-sound')) || {}).level]), [true, undefined]);
  await p.uncheck('#s-own'); assert.equal(await p.locator('[data-pre="1"]').getAttribute('aria-pressed'), 'true'); const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('#s-prof')]); await fc.setFiles({ name: 'Sluchawki.txt', mimeType: 'text/plain', buffer: Buffer.from('Filter 1: ON PK Fc 2000 Hz Gain -4.0 dB Q 1.40') }); await p.waitForTimeout(300); assert.ok(+(await p.inputValue('[data-eq="6"]')) < -3);
  await p.locator('.sbody').evaluate((e) => { e.scrollTop = 9999; }); await p.check('#s-ngt'); await shot(p, 'dzwiek2'); await p.keyboard.press('Escape');
  /* pełny ekran */
  await p.evaluate(() => window.Radio.onTitle('Zespół Próbny - Piosenka testowa')); await p.click('#player .logo.big'); await p.locator('.full h2').waitFor(); assert.equal(await p.textContent('.full h2'), 'Zespół Próbny - Piosenka testowa'); await p.waitForTimeout(400); await shot(p, 'pelny');
  await p.click('.full [data-f=fav]'); assert.ok(await p.locator('.full [data-f=fav].on').count()); await p.click('.full [data-f=next]'); await until(p, () => document.querySelector('.full p') && document.querySelector('.full h2').textContent !== 'Zespół Próbny - Piosenka testowa'); await p.click('.full [data-f=snd]'); await p.locator('.sbody').waitFor(); await p.keyboard.press('Escape');
  /* rozmiary: telefon, telefon bokiem, radio samochodowe; przeglądarka bez korektora */
  for (const [n, vp, th, lg, own] of [['tel', { width: 360, height: 740 }, 'light', 'de-DE', true], ['bok', { width: 780, height: 360 }, 'dark', 'pl-PL', true], ['auto', { width: 1024, height: 600 }, 'dark', 'pl-PL', true], ['web', { width: 390, height: 780 }, 'dark', 'pl-PL', false]]) {
    const t = await open(vp, th, lg, own); await t.locator('#grid .st').first().click(); await t.waitForTimeout(500); await t.evaluate(() => window.Radio.onTitle('Bardzo Długa Nazwa Zespołu - Jeszcze dłuższy tytuł utworu, który musi się zmieścić (Radio Edit)'));
    const fits = (sel) => t.evaluate((s) => { const x = document.querySelector('#dlg .box'), r = x.getBoundingClientRect(); return r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1 && x.scrollWidth <= x.clientWidth + 1 && [...x.querySelectorAll(s)].every((e) => { const q = e.getBoundingClientRect(); return q.left >= -1 && q.right <= innerWidth + 1 && (s !== '.fbody *' || (q.top >= -1 && q.bottom <= innerHeight + 1)); }); }, sel);
    await t.click('#player .logo.big'); await t.waitForTimeout(300); await shot(t, n + '-pelny'); assert.ok(await fits('.fbody *'), n + ': pełny ekran'); assert.equal(await t.locator('.full [data-f=snd]').count(), own ? 1 : 0); await t.keyboard.press('Escape');
    if (own) { await t.click('#tl'); await t.click('#sdl'); await t.waitForTimeout(200); await shot(t, n + '-dzwiek'); assert.ok(await fits('.sbody *'), n + ': dźwięk'); } else { await t.click('#tl'); assert.equal(await t.locator('#sdl').count(), 0); }
    await t.context().close();
  }
  assert.deepEqual(errors, []); await b.close(); srv.close(); console.log('dzwiek: OK');
})().catch((e) => { console.log('::error::' + String(e.stack || e).replace(/\n/g, '%0A').slice(0, 1200)); process.exit(1); });
