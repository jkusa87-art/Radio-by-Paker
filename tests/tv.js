// Program na telewizory Samsung i LG (tv/out/app): pilot, Wstecz, wyjście, przerwa w tle. NODE_PATH=…/playwright CHROME_BIN=…
const assert = require('assert'), fs = require('fs'), path = require('path'), { chromium } = require('playwright');
const app = path.join(__dirname, '../tv/out/app'), json = (j) => ({ json: j, headers: { 'access-control-allow-origin': '*' } });
const acorn = require('../tv/node_modules/acorn');
for (const f of fs.readdirSync(app).filter((x) => x.endsWith('.js'))) { const code = fs.readFileSync(path.join(app, f), 'utf8'); try { acorn.parse(code, { ecmaVersion: 2015 }); } catch (e) { throw new Error(f + ': składnia za nowa dla telewizorów z 2018 roku: ' + e.message); } assert.ok(!/\\p\{L/.test(code), f); }
assert.ok(!/:is\(/.test(fs.readFileSync(path.join(app, 'style.css'), 'utf8')));
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined });
  for (const kind of ['samsung', 'lg']) {
    const errors = [], p = await (await b.newContext({ viewport: { width: 1280, height: 720 }, locale: 'pl-PL', userAgent: `Mozilla/5.0 (${kind === 'lg' ? 'Web0S; Linux/SmartTV' : 'SMART-TV; Linux; Tizen 5.0'}) AppleWebKit/537.36 Chrome/63.0 Safari/537.36` })).newPage();
    p.on('pageerror', (e) => errors.push(e.message));
    await p.route((u) => u.protocol !== 'file:', (r) => (/geo_lat/.test(r.request().url()) ? r.fulfill(json([['Środek', 52, 19, 'srodek'], ['Wschód', 52, 23, 'wschod'], ['Północ', 54, 19, 'polnoc'], ['Południe A', 50, 19, 'pa'], ['Południe B', 50.01, 19.01, 'pb']].map(([name, geo_lat, geo_long, u]) => ({ stationuuid: u, name, geo_lat, geo_long, url_resolved: `http://x.invalid/${u}.mp3`, countrycode: 'PL', clickcount: 5 })))) : /\/json\/stations/.test(r.request().url()) ? r.fulfill(json(Array.from({ length: 40 }, (_, i) => ({ stationuuid: 's' + i, name: 'Stacja ' + i, url_resolved: `http://x.invalid/${i}.mp3`, countrycode: 'PL', clickcount: 1000 - i })))) : r.abort()));
    await p.addInitScript((k) => {
      window.__plays = []; window.__out = 0; window.__keys = []; Object.defineProperty(window, 'PakerMiasta', { get: () => ({}), set() {} }); /* tu tylko stacje z położeniem; miasta sprawdza mapa.cjs */
      if (k === 'samsung') window.tizen = { tvinputdevice: { registerKey: (x) => window.__keys.push(x) }, application: { getCurrentApplication: () => ({ exit: () => window.__out++ }) } };
      else window.webOSSystem = { platformBack: () => window.__out++ };
      HTMLMediaElement.prototype.play = function () { window.__plays.push(this.src); setTimeout(() => this.dispatchEvent(new Event('playing')), 10); return Promise.resolve(); };
    }, kind);
    await p.goto('file://' + app + '/index.html'); await p.locator('#grid .st').nth(3).waitFor({ timeout: 15000 });
    const cdp = await p.context().newCDPSession(p), key = async (code) => { for (const type of ['rawKeyDown', 'keyUp']) await cdp.send('Input.dispatchKeyEvent', { type, windowsVirtualKeyCode: code, key: 'Unidentified' }); await p.waitForTimeout(150); };
    const back = kind === 'lg' ? 461 : 10009, out = () => p.evaluate(() => window.__out), on = () => p.evaluate(() => window.Radio.on()), plays = () => p.evaluate(() => window.__plays.length);
    if (kind === 'samsung') assert.ok(await p.evaluate(() => window.__keys.includes('MediaPlayPause')));
    for (let i = 0; i < 3; i++) await p.keyboard.press('ArrowDown'); assert.ok(await p.evaluate(() => document.activeElement.classList.contains('st'))); // strzałkami do stacji
    await p.keyboard.press('Enter'); await p.waitForTimeout(150); assert.strictEqual(await plays(), 1); assert.ok(/^http:/.test(await p.evaluate(() => window.__plays[0]))); assert.ok(await on());
    await key(19); assert.ok(!(await on())); await key(19); assert.ok(!(await on())); await key(415); assert.ok(await on()); // pauza i graj z pilota
    const n = await plays(); await key(427); assert.strictEqual(await plays(), n + 1); // następna stacja klawiszem kanału
    await p.locator('#paker-settings').click(); await key(back); assert.strictEqual(await p.locator('#paker-set').count(), 0); assert.strictEqual(await out(), 0); // Wstecz zamyka okno, nie program
    await p.locator('#q').focus(); await p.keyboard.press('Enter'); assert.ok(await p.evaluate(() => window.PakerKlawiatura.active)); await key(back); assert.ok(!(await p.evaluate(() => window.PakerKlawiatura.active))); assert.strictEqual(await out(), 0);
    const hide = (v) => p.evaluate((h) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => h }); document.dispatchEvent(new Event('visibilitychange')); }, v); await hide(true); assert.ok(!(await on())); await hide(false); assert.ok(await on());
    { // mapa z pilota: od razu wybór strzałkami, kilka stacji w jednym miejscu, przybliżanie, Wstecz
      await p.waitForTimeout(1200); // granie po powrocie z tła
      const at = () => p.evaluate(() => { const e = document.querySelector('.mapsel'); return e ? e.textContent : ''; }), press = async (k) => { await p.keyboard.press(k); await p.waitForTimeout(700); }, was = await plays();
      await p.locator('#tabs [data-v="map"]').focus(); await press('Enter'); await p.waitForTimeout(900); assert.ok(await p.locator('#mapw.pilot').count(), 'tryb mapy'); assert.strictEqual(await at(), 'Środek');
      await press('ArrowRight'); assert.strictEqual(await at(), 'Wschód'); await press('ArrowLeft'); assert.strictEqual(await at(), 'Środek'); await press('ArrowUp'); assert.strictEqual(await at(), 'Północ'); await press('Enter'); assert.strictEqual(await plays(), was + 1); assert.ok(/polnoc/.test(await p.evaluate(() => window.__plays[window.__plays.length - 1])));
      if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/mapa-' + kind + '.png' });
      await press('ArrowDown'); await press('ArrowDown'); assert.ok(/^Stacje: 2/.test(await at()), await at()); await press('Enter'); assert.strictEqual(await p.locator('#dlg [data-m]').count(), 2); assert.strictEqual(await p.evaluate(() => document.activeElement.dataset.m), '0');
      await key(back); assert.ok(await p.locator('#dlg').isHidden()); assert.ok(await p.locator('#mapw.pilot').count()); await press('Enter'); await press('ArrowDown'); await press('Enter'); assert.strictEqual(await plays(), was + 2); assert.ok(await p.locator('#dlg').isHidden()); await press('ArrowUp'); assert.strictEqual(await at(), 'Środek');
      const zoom = () => p.evaluate(() => { const r = [...document.querySelectorAll('#map path.leaflet-interactive')].map((e) => e.getBoundingClientRect().left + e.getBoundingClientRect().width / 2); return Math.max(...r) - Math.min(...r); }), z = await zoom(), pl = await plays(); await key(427); await p.waitForTimeout(700); { const n = await zoom(); assert.ok(n > z * 1.8 && n < z * 2.2, z + ' → ' + n); } assert.strictEqual(await plays(), pl); await key(428); await p.waitForTimeout(700); assert.ok(Math.abs(await zoom() - z) < 3);
      for (let i = 0; i < 3; i++) await press('ArrowRight'); await p.waitForTimeout(900); assert.ok(await p.locator('#mapw.pilot').count()); // dalej nic nie ma: mapa się przesuwa i nic się nie psuje
      await key(back); assert.strictEqual(await out(), 0); assert.ok(!(await p.locator('#mapw.pilot').count())); assert.strictEqual(await p.evaluate(() => document.activeElement.dataset.v), 'map'); await p.keyboard.press('ArrowLeft'); assert.notStrictEqual(await p.evaluate(() => document.activeElement.dataset.v), 'map');
      await p.locator('#tabs [data-v="country"]').click(); await p.locator('#grid .st').first().waitFor();
    }
    await key(back); assert.strictEqual(await out(), 1); assert.strictEqual(await p.locator('iframe').count(), 0);
    assert.deepStrictEqual(errors, []);
  }
  await b.close(); console.log('PASS telewizory Samsung i LG');
})().catch((e) => { console.error(e); process.exit(1); });
