// Następna i poprzednia stacja (przyciski, kierownica): po kolei po liście, z której wybrano stację. NODE_PATH=…/playwright CHROME_BIN=…
const assert = require('assert'), http = require('http'), fs = require('fs'), path = require('path'), { chromium } = require('playwright');
const root = path.join(__dirname, '../shared');
const st = (n) => ({ stationuuid: 's' + n, name: 'Stacja ' + n, url: `https://x.invalid/${n}.mp3`, url_resolved: `https://x.invalid/${n}.mp3`, countrycode: 'PL', bitrate: 128, hls: 0, lastcheckok: 1, clickcount: 1000 - n, tags: 'pop' });
(async () => {
  const srv = http.createServer((q, r) => { try { const f = path.join(root, q.url.split('?')[0] === '/' ? 'index.html' : q.url.split('?')[0]); r.setHeader('content-type', { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(f)] || 'application/octet-stream'); r.end(fs.readFileSync(f)); } catch (e) { r.statusCode = 404; r.end(); } });
  await new Promise((ok) => srv.listen(0, 'localhost', ok)); const b = await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined }), errors = [];
  const p = await (await b.newContext({ viewport: { width: 1280, height: 520 }, locale: 'pl-PL' })).newPage(); p.on('pageerror', (e) => errors.push(e.message));
  await p.route((u) => u.hostname !== 'localhost', (r) => { const u = r.request().url(); if (/\/json\/stations/.test(u)) return r.fulfill({ json: Array.from({ length: 40 }, (_, i) => st(i + 1)), headers: { 'access-control-allow-origin': '*' } }); if (/\/json\/url\//.test(u)) return r.abort(); return r.abort(); });
  await p.addInitScript(() => { window.__plays = []; window.__lists = {}; const no = () => {}; localStorage.setItem('paker-lang', 'pl'); localStorage.setItem('paker-radio-welcomed', 'true'); localStorage.setItem('paker-radio-view', '"country"'); window.PakerAndroid = new Proxy({ play: (u) => { window.__plays.push(u); setTimeout(() => window.Radio.onPlayer('playing'), 20); }, lists: (k, j) => { window.__lists[k] = JSON.parse(j); }, stop: () => window.__plays.push('stop'), current: () => '', version: () => '1.0.0', canVoice: () => true, voice: (l, t) => { window.__voice = [l, t]; }, setReserve: no }, { get: (t, k) => (k in t ? t[k] : no) }); });
  await p.goto(`http://localhost:${srv.address().port}/`); await p.waitForTimeout(500); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close())); await p.keyboard.press('Escape');
  await p.locator('#grid .st').nth(2).waitFor({ timeout: 15000 }); await p.evaluate(() => document.querySelectorAll('#grid .st')[2].click()); await p.waitForTimeout(100);
  const now = () => p.evaluate(() => +(window.__plays[window.__plays.length - 1].match(/(\d+)\.mp3/) || [0, 0])[1]), key = async (k) => { await p.evaluate((x) => window.Radio.key(x), k); await p.waitForTimeout(60); return now(); };
  const a = await now(), seen = []; for (let i = 0; i < 20; i++) seen.push(await key('next')); assert.deepStrictEqual(seen, Array.from({ length: 20 }, (_, i) => a + 1 + i));
  assert.ok(await p.locator('#grid .st.cur').count(), 'lista idzie za stacją'); assert.strictEqual(await key('prev'), a + 19); assert.ok(!(await p.evaluate(() => window.__plays.includes('stop'))), 'bez zatrzymywania między stacjami');
  assert.strictEqual(await p.evaluate(() => window.__lists.line.length), 68);
  // długa cisza: stacja wraca sama, a błąd po graniu nie wyłącza jej na stałe
  const n = await p.evaluate(() => window.__plays.length); await p.evaluate(() => window.Radio.onPlayer('error')); await p.waitForTimeout(2500); assert.ok(await p.evaluate((x) => window.__plays.length > x && !window.__plays.includes('stop'), n), 'ponowna próba');
  // stacja wybrana w samochodzie: program ją pokazuje, nie włącza drugi raz, a „następna” idzie po liście z samochodu
  const car = (i) => ({ id: 'a' + i, name: 'Auto ' + i, url: `https://x.invalid/${100 + i}.mp3`, logo: '', cc: 'DE' }), before = await p.evaluate(() => window.__plays.length);
  await p.evaluate(([s, l]) => { window.PakerAndroid.carPlayed = () => { window.PakerAndroid.carPlayed = () => '[]'; return JSON.stringify([s]); }; window.Radio.onStation(JSON.stringify(s), JSON.stringify(l)); }, [car(1), [car(1), car(2), car(3)]]);
  assert.strictEqual(await p.evaluate(() => window.__plays.length), before); assert.strictEqual(await p.locator('#player .now b').textContent(), 'Auto 1');
  assert.strictEqual(await p.evaluate(() => window.__lists.recent[0].id), 'a1'); assert.strictEqual(await key('next'), 102); assert.strictEqual(await key('prev'), 101);
  // foldery Ulubionych trafiają do samochodu, od razu po uruchomieniu i po każdej zmianie
  assert.deepStrictEqual(await p.evaluate(() => window.__lists.dirs), { list: [], of: {} }); await p.locator('#grid .st .fav').first().click(); await p.locator('#dlg .ci').first().click();
  { const l = await p.evaluate(() => window.__lists); assert.strictEqual(l.dirs.of[l.favs[0].id], 'g-pop'); assert.strictEqual(l.dirs.list[0].n, 'Pop i przeboje'); }
  // Wstecz zamyka ustawienia, a nie program; po wyszukiwaniu wraca do listy
  const back = () => p.evaluate(() => window.Radio.key('back'));
  // wyszukiwanie w zakresie wybranym u góry: kraj, inny kraj albo cały świat
  const asked = []; p.on('request', (r) => { if (/stations\/search/.test(r.url()) && /[?&]name=/.test(r.url())) asked.push(new URL(r.url()).searchParams.get('countrycode')); });
  await p.locator('#q').fill('stacja'); await p.waitForTimeout(700); assert.ok(asked.length && asked.every((x) => x === 'PL'), 'Polska: ' + asked); assert.ok(await p.locator('#tabs [data-v="country"].on').count());
  // zakładka w trakcie szukania czyści wpisaną nazwę i pokazuje całą swoją listę
  for (const v of ['world', 'country']) { asked.length = 0; await p.locator(`#tabs [data-v="${v}"]`).click(); await p.waitForTimeout(500); assert.ok(await p.locator(`#tabs [data-v="${v}"].on`).count(), v); assert.strictEqual(await p.locator('#q').inputValue(), ''); assert.ok(await p.locator('#qx').isHidden()); assert.strictEqual(asked.length, 0); assert.ok(await p.locator('#grid .st').count()); assert.ok(await p.locator('#dlg').isHidden()); if (v === 'world') { await p.locator('#q').fill('stacja'); await p.waitForTimeout(700); assert.ok(asked.length && asked.every((x) => x === null), 'świat: ' + asked); } }
  // zaraz po wpisaniu, zanim szukanie ruszy, też nic nie wraca
  await p.locator('#q').fill('stacja'); await p.locator('#tabs [data-v="world"]').click(); await p.waitForTimeout(700); assert.strictEqual(await p.locator('#q').inputValue(), ''); assert.strictEqual(await p.evaluate(() => /Wyniki/.test(document.querySelector('#crumbs').textContent)), false); await p.locator('#tabs [data-v="country"]').click(); await p.waitForTimeout(300);
  await p.locator('#q').fill('stacja'); await p.waitForTimeout(700); assert.strictEqual(await back(), 'ok'); assert.strictEqual(await p.locator('#q').inputValue(), '');
  await p.locator('#paker-settings').click(); assert.strictEqual(await p.locator('#paker-set').count(), 1); assert.strictEqual(await back(), 'ok'); assert.strictEqual(await p.locator('#paker-set').count(), 0); assert.strictEqual(await back(), 'none');
  await p.evaluate(() => { const d = document.createElement('dialog'); d.id = 'paker-wersja'; d.addEventListener('cancel', () => d.remove()); document.body.append(d); }); assert.strictEqual(await back(), 'ok'); assert.strictEqual(await p.locator('#paker-wersja').count(), 0);
  // region: wybór zostaje zapamiętany, trafia do samochodu i pyta katalog o lokalne stacje
  await p.evaluate(() => { window.PakerAndroid.region = (j) => { window.__region = j; }; }); await p.locator('#reg').click(); assert.strictEqual(await p.locator('#rl .ci').count(), 17); await p.locator('#rl .ci', { hasText: 'Mazowieckie' }).click(); await p.waitForTimeout(300);
  assert.ok((await p.locator('#reg').textContent()).includes('Mazowieckie')); assert.strictEqual(JSON.parse(await p.evaluate(() => window.__region)).key, 'Mazowieckie'); assert.ok(await p.locator('#grid .st').count());
  await p.locator('#reg').click(); await p.locator('#rl .ci').first().click(); await p.waitForTimeout(200); assert.strictEqual(await p.evaluate(() => window.__region), '');
  // przesyłanie na Chromecast / DLNA
  await p.evaluate(() => { const c = window.__cast = []; Object.assign(window.PakerAndroid, { castScan: () => c.push('scan'), castPlay: (h, u, n) => c.push([h, n]), castStop: () => c.push('stop') }); });
  await p.locator('#ct').click(); await p.evaluate(() => window.Radio.onCast(JSON.stringify({ devices: [{ host: 'x|1', name: 'Salon' }] }))); await p.locator('[data-ch]').click();
  const heard = () => p.evaluate(() => window.__plays.filter((x) => x !== 'stop').length), playing1 = await heard(); assert.deepStrictEqual(await p.evaluate(() => window.__cast[1][0]), 'x|1'); assert.ok((await p.locator('#player .st8').textContent()).includes('Salon'));
  await p.evaluate(() => { window.Radio.onPlayer('idle'); window.Radio.key('next'); }); await p.waitForTimeout(150); assert.strictEqual(await p.evaluate(() => window.__cast.filter(Array.isArray).length), 2); assert.strictEqual(await heard(), playing1);
  await p.evaluate(() => window.Radio.onCast('{"ended":1}')); assert.strictEqual(await p.locator('#player .st8').count(), 0);
  // wyszukiwanie głosowe
  assert.ok(await p.locator('#qm').isVisible()); await p.locator('#qm').click(); assert.deepStrictEqual(await p.evaluate(() => window.__voice), ['pl-PL', 'Powiedz nazwę stacji']);
  await p.evaluate(() => window.Radio.onVoice('listen', '[]')); assert.strictEqual(await p.locator('#q').getAttribute('placeholder'), 'Słucham…');
  await p.evaluate(() => window.Radio.onVoice('text', JSON.stringify(['Włącz radio Zet.', 'radio set']))); await p.waitForTimeout(600); assert.strictEqual(await p.locator('#q').inputValue(), 'radio Zet'); assert.ok(await p.locator('#grid .st').count());
  assert.strictEqual(await back(), 'ok'); assert.strictEqual(await p.locator('#q').inputValue(), ''); assert.strictEqual(await back(), 'none');
  // na telewizorze mikrofon jest też na klawiaturze pilota
  await p.evaluate(() => { window.PakerTv = true; window.__voice = null; window.PakerKlawiatura.open(document.querySelector('#q')); }); const mic = p.locator('[data-klawiatura=okno] [data-k=mic]'); await mic.click();
  await p.waitForTimeout(150); assert.deepStrictEqual(await p.evaluate(() => [!!window.__voice, window.PakerKlawiatura.active]), [true, false]);
  // nagrywanie na Androidzie: przycisk, informacja o własnym użytku, odtworzenie pliku
  await p.evaluate(() => { document.querySelectorAll('#grid .st')[1].click(); const l = window.__rec = []; Object.assign(window.PakerAndroid, { recStart: () => { l.push('start'); window.Radio.onRec('{"on":true,"file":"Music/Radio by Paker/a.mp3"}'); }, recStop: () => { l.push('stop'); window.Radio.onRec('{"on":false,"file":"Music/Radio by Paker/a.mp3","bytes":9}'); }, recPlay: () => l.push('play') }); });
  await p.waitForTimeout(200); await p.locator('#tl').click(); assert.ok(await p.locator('#dlg', { hasText: 'Nagrywaj tylko na własny użytek' }).count());
  if (process.env.SHOT) { await p.setViewportSize({ width: 400, height: 860 }); await p.locator('#rc').scrollIntoViewIfNeeded(); await p.screenshot({ path: process.env.SHOT }); }
  await p.locator('#rc').click(); assert.strictEqual(await p.locator('#rc').textContent(), 'Zatrzymaj nagrywanie'); await p.locator('#rc').click(); await p.locator('#rf').click();
  assert.deepStrictEqual(await p.evaluate(() => window.__rec), ['start', 'stop', 'play']);
  // program na komputerze: mikrofon przez okienko przeglądarki (desktop/mowa.js)
  const d = await (await b.newContext({ viewport: { width: 1280, height: 720 }, locale: 'pl-PL' })).newPage(); d.on('pageerror', (e) => errors.push(e.message));
  await d.route((u) => u.hostname !== 'localhost', (r) => /\/json\/stations/.test(r.request().url()) ? r.fulfill({ json: [st(1)], headers: { 'access-control-allow-origin': '*' } }) : r.abort());
  await d.addInitScript(() => { localStorage.setItem('paker-lang', 'pl'); localStorage.setItem('paker-radio-welcomed', 'true'); window.__v = []; window.paker = new Proxy({ version: () => '1.0.0', platform: () => 'win32', voice: (l, x) => { window.__v.push(l, x.say); return new Promise((ok) => { window.__ok = ok; }); }, voiceStop: () => { window.__v.push('stop'); window.__ok({ err: 'aborted' }); } }, { get: (o, k) => (k in o ? o[k] : k === 'then' ? undefined : () => null) }); });
  await d.goto(`http://localhost:${srv.address().port}/`); await d.waitForTimeout(500); await d.evaluate(() => document.querySelectorAll('dialog[open]').forEach((x) => x.close()));
  assert.ok(await d.locator('#qm').isVisible(), 'mikrofon w programie na komputerze'); await d.locator('#qm').click(); assert.deepStrictEqual(await d.evaluate(() => window.__v), ['pl-PL', 'Powiedz nazwę stacji']); assert.strictEqual(await d.locator('#q').getAttribute('placeholder'), 'Słucham…');
  await d.evaluate(() => window.__ok({ texts: ['Włącz radio Zet.'] })); await d.waitForTimeout(600); assert.match(await d.locator('#q').inputValue(), /zet/i); assert.strictEqual(await d.locator('#q').getAttribute('placeholder'), 'Szukaj stacji…');
  await d.locator('#qm').click(); await d.locator('#qm').click(); await d.waitForTimeout(100); assert.strictEqual(await d.evaluate(() => window.__v[window.__v.length - 1]), 'stop'); assert.strictEqual(await d.locator('#qm.on').count(), 0);
  await d.locator('#qm').click(); await d.evaluate(() => window.__ok({ err: 'missing' })); await d.waitForTimeout(150); assert.match(await d.evaluate(() => document.body.textContent), /potrzebna jest przeglądarka Chrome albo Edge/);
  assert.deepStrictEqual(errors, []); await b.close(); srv.close(); console.log('PASS stacje po kolei i powrót po błędzie');
})().catch((e) => { console.error(e); process.exit(1); });
