// Foldery w Ulubionych: propozycja według gatunku, układanie, zmiana nazwy, usuwanie, kolejność, kopia, pilot, wąski i niski ekran. NODE_PATH=…/playwright CHROME_BIN=…
const assert = require('assert'), http = require('http'), fs = require('fs'), path = require('path'), { chromium } = require('playwright');
const root = path.join(__dirname, '../shared');
const TAGS = ['rock,classic rock', 'news,talk', 'pop,hits', 'rock,metal', '', 'jazz', '80s,90s,pop', 'dance'];
const raw = Array.from({ length: 24 }, (_, i) => ({ stationuuid: 's' + i, name: 'Stacja ' + i, url: `https://x.invalid/${i}.mp3`, url_resolved: `https://x.invalid/${i}.mp3`, countrycode: 'PL', bitrate: 128, hls: 0, lastcheckok: 1, clickcount: 1000 - i, tags: TAGS[i % 8] }));
(async () => {
  const srv = http.createServer((q, r) => { try { const f = path.join(root, q.url.split('?')[0] === '/' ? 'index.html' : q.url.split('?')[0]); r.setHeader('content-type', { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }[path.extname(f)] || 'application/octet-stream'); r.end(fs.readFileSync(f)); } catch (e) { r.statusCode = 404; r.end(); } });
  await new Promise((ok) => srv.listen(0, 'localhost', ok)); const url = `http://localhost:${srv.address().port}/`;
  const b = await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined }), errors = [];
  const open = async (size, lang, userAgent) => {
    const p = await (await b.newContext({ viewport: size, locale: 'pl-PL', userAgent })).newPage(); p.on('pageerror', (e) => errors.push(e.message));
    await p.route((u) => u.hostname !== 'localhost', (r) => /\/json\/stations/.test(r.request().url()) ? r.fulfill({ json: raw, headers: { 'access-control-allow-origin': '*' } }) : r.abort());
    await p.addInitScript((l) => { if (localStorage.getItem('paker-lang')) return; localStorage.setItem('paker-lang', l); localStorage.setItem('paker-radio-welcomed', 'true'); localStorage.setItem('paker-radio-view', '"country"'); }, lang || 'pl');
    await p.goto(url); await p.locator('#grid .st').nth(3).waitFor({ timeout: 15000 }); await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close())); return p;
  };
  const p = await open({ width: 1280, height: 800 });
  const star = (i) => p.locator(`#grid .st[data-id="s${i}"] .fav`).click(), get = (k) => p.evaluate((x) => JSON.parse(localStorage.getItem('paker-radio-' + x)), k), shot = async (q, n) => { if (process.env.SHOTS) await q.screenshot({ path: `${process.env.SHOTS}/${n}.png` }); };
  // gwiazdka: stacja jest od razu w ulubionych, a pierwszy na liście jest folder według gatunku
  await star(0); assert.deepStrictEqual((await get('favs')).map((x) => x.id), ['s0']); assert.match(await p.locator('#dlg .ci').first().textContent(), /Rock i metal.*Proponowany/); await shot(p, 'propozycja');
  await p.locator('#dlg .ci').first().click(); assert.ok(await p.locator('#dlg').isHidden()); assert.strictEqual((await get('dirs')).of.s0, 'g-rock');
  // zamknięcie okna: stacja zostaje bez folderu; stacja bez gatunku nie ma propozycji
  await star(1); await p.keyboard.press('Escape'); assert.ok(!(await get('dirs')).of.s1); await star(4); assert.strictEqual(await p.locator('#dlg .ci.sug').count(), 0);
  await p.locator('#dn').fill('Do auta'); await p.keyboard.press('Enter'); const car = (await get('dirs')).of.s4; assert.ok(/^d-/.test(car));
  // drugi raz ten sam gatunek: bez drugiego folderu; wyłączenie pytania
  await star(3); await p.locator('#dask').uncheck(); await p.locator('#dlg .ci').first().click(); assert.strictEqual((await get('dirs')).list.length, 2); await star(5); await star(2); await star(6); await star(8); assert.ok(await p.locator('#dlg').isHidden());
  // lista folderów: liczby, filtr, następna stacja tylko z folderu
  await p.locator('#tabs [data-v="fav"]').click(); const chips = () => p.locator('#grid .dt').allTextContents(); assert.deepStrictEqual(await chips(), ['Rock i metal2', 'Do auta1', 'Bez folderu5', 'Wszystkie8']);
  const ids = () => p.evaluate(() => [...document.querySelectorAll('#grid .st')].map((e) => e.dataset.id)); await p.locator('#grid [data-dir="g-rock"]').click(); assert.deepStrictEqual(await ids(), ['s0', 's3']); assert.match(await p.locator('#crumbs').textContent(), /Foldery.*Rock i metal/);
  // folder zostaje otwarty po ponownym uruchomieniu
  await p.reload(); await p.locator('#grid .st').first().waitFor(); assert.deepStrictEqual(await ids(), ['s0', 's3']);
  // powrót: przycisk, zakładka i klawisz Wstecz (dopiero z listy folderów wychodzi się z programu); wszystkie stacje pod jednym przyciskiem
  const home = () => p.locator('#tabs [data-v="fav"]').click(); await p.locator('[data-home]').click(); assert.strictEqual((await ids()).length, 0); await p.locator('#grid [data-dir="*"]').click(); assert.strictEqual((await ids()).length, 8);
  assert.deepStrictEqual(await p.evaluate(() => [Radio.key('back'), document.querySelectorAll('#grid .dt').length, Radio.key('back')]), ['ok', 4, 'none']);
  // ostatnio słuchane nie zabierają miejsca w Ulubionych, są w Narzędziach
  await p.evaluate(() => localStorage.setItem('paker-radio-recent', localStorage.getItem('paker-radio-favs'))); await p.reload(); await p.locator('#grid .dt').first().waitFor(); assert.ok(await p.locator('#recent').isHidden());
  await p.locator('#tl').click(); assert.strictEqual(await p.locator('#rh .rc').count(), 8); await shot(p, 'narzedzia'); await p.keyboard.press('Escape');
  // reszta według gatunku; stacja bez gatunku i stacje ułożone ręcznie zostają na miejscu
  await p.locator('[data-dirs]').click(); await p.waitForTimeout(100); await shot(p, 'foldery'); await p.locator('#dauto').click(); { const d = await get('dirs'); assert.deepStrictEqual(d.of, { s0: 'g-rock', s3: 'g-rock', s8: 'g-rock', s4: car, s1: 'g-info', s5: 'g-jazz', s2: 'g-pop', s6: 'g-dawne' }); } assert.ok(!(await chips()).some((x) => /Bez folderu/.test(x))); await shot(p, 'ulubione');
  // zmiana nazwy nie psuje propozycji, zajęta nazwa odpada, usunięcie folderu zostawia stacje
  await p.locator('[data-dirs]').click(); const row = p.locator('.dre[data-d="g-rock"]'); await row.locator('input').fill('do AUTA'); await row.locator('button[type=submit]').click(); assert.strictEqual(await row.locator('input').inputValue(), 'Rock i metal');
  await row.locator('input').fill('<b>Ciężkie</b>'); await row.locator('button[type=submit]').click(); await p.locator('.dre[data-d="g-jazz"] [data-del]').click(); await p.keyboard.press('Escape');
  assert.ok((await chips()).includes('<b>Ciężkie</b>3')); assert.strictEqual((await get('favs')).length, 8); assert.ok(!(await get('dirs')).of.s5);
  await p.locator('#grid [data-dir="*"]').click(); await p.locator('#grid .st[data-id="s5"] .dirb').click(); assert.match(await p.locator('#dlg .ci').first().textContent(), /Jazz i blues/); await p.keyboard.press('Escape');
  // kolejność w folderze: sąsiad z folderu, a nie z całej listy
  await home(); await p.locator('#grid [data-dir="g-rock"]').click(); await p.locator('#tl').click(); await p.locator('#ro').click(); assert.deepStrictEqual(await ids(), ['s0', 's3', 's8']); await p.locator('#grid .st[data-id="s0"] [data-mv="1"]').click(); assert.deepStrictEqual(await ids(), ['s3', 's0', 's8']); await p.locator('#tl').click(); await p.locator('#ro').click();
  // usunięcie z ulubionych czyści folder; pusty folder ma wyjaśnienie
  await home(); await p.locator('#grid [data-dir="' + car + '"]').click(); await p.locator('#grid .st .fav').click(); assert.ok(!(car in (await get('dirs')).of) && !(await get('dirs')).of.s4); assert.match(await p.locator('#grid .empty').textContent(), /folder jest pusty/); await home(); await p.locator('#grid [data-dir="*"]').click(); assert.strictEqual((await ids()).length, 7);
  // kopia przenosi foldery na inne urządzenie, a stara kopia (sama lista) dalej działa
  await p.locator('#tl').click(); await p.locator('#bc').click(); const copy = await p.locator('#bk').inputValue(), q = await open({ width: 390, height: 780 }, 'de');
  const load = async (t) => { await q.locator('#tl').click(); await q.locator('#bk').fill(t); await q.locator('#bl').click(); }; await load(JSON.stringify([{ id: 'stara', name: 'Stara', url: 'https://x.invalid/st.mp3' }])); await load(copy);
  const got = await q.evaluate(() => ['favs', 'dirs'].map((k) => JSON.parse(localStorage.getItem('paker-radio-' + k)))); assert.strictEqual(got[0].length, 8); assert.strictEqual(got[1].of.s8, 'g-rock');
  // telefon: pasek przewija się w bok, przyciski na stacji nie nachodzą na siebie ani na nazwę
  await q.locator('#tabs [data-v="fav"]').click(); await shot(q, 'telefon'); await q.locator('#grid [data-dir="*"]').click();
  const fits = (x) => x.evaluate(() => { const r = (e) => e.getBoundingClientRect(), bad = []; document.querySelectorAll('#grid .st').forEach((s) => { const a = r(s.querySelector('.tx')), d = r(s.querySelector('.dirb')), f = r(s.querySelector('.fav')), o = r(s); if (a.right > d.left + 1 || d.right > f.left + 1 || f.right > o.right || d.left - a.left < 80) bad.push([s.dataset.id, a.width, a.right, d.left, d.right, f.left]); }); const c = document.querySelector('#crumbs'); return { bad, n: document.querySelectorAll('#grid .st').length, over: document.documentElement.scrollWidth - innerWidth, bar: r(c).height }; });
  for (const [width, height] of [[390, 780], [320, 640], [560, 800], [640, 296], [844, 390], [1024, 600], [1280, 720]]) { await q.setViewportSize({ width, height }); await q.waitForTimeout(350); const f = await fits(q); assert.deepStrictEqual(f.bad, [], width + 'x' + height); assert.ok(f.n > 0 && f.over <= 0, JSON.stringify([width, height, f])); await shot(q, `ekran-${width}x${height}`); }
  // 14 folderów: jeden pod drugim, 6 w kolumnie i obok następne; nic nie wystaje, a co się nie mieści, jest na następnej stronie
  await q.evaluate(() => { const d = JSON.parse(localStorage.getItem('paker-radio-dirs')); d.list = Array.from({ length: 14 }, (_, i) => ({ id: 'd-' + i, n: i === 3 ? 'Bardzo długa nazwa folderu z radiem' : 'Folder ' + (i + 1), g: '' })); d.of = { s0: 'd-0' }; localStorage.setItem('paker-radio-dirs', JSON.stringify(d)); localStorage.setItem('paker-radio-dir', '""'); }); await q.reload(); await q.locator('#grid .dt').first().waitFor();
  for (const [width, height] of [[390, 780], [320, 640], [560, 800], [640, 296], [844, 390], [800, 480], [1024, 600], [1280, 720], [1920, 1080]]) {
    await q.setViewportSize({ width, height }); await q.waitForTimeout(350); await shot(q, `foldery-${width}x${height}`);
    const f = await q.evaluate(() => { const g = document.querySelector('#grid').getBoundingClientRect(), a = [...document.querySelectorAll('#grid .dt')].map((e) => e.getBoundingClientRect()); return { n: a.length, col: a.filter((r) => Math.abs(r.left - a[0].left) < 2).length, cols: new Set(a.map((r) => Math.round(r.left))).size, out: a.filter((r) => (r.bottom > g.bottom + 1 && innerHeight > 420) || r.right > g.right + 1).length, w: Math.min(...a.map((r) => r.width)), next: document.querySelector('#pager').hidden ? 1 : +document.querySelector('#pn').textContent.split(/\D+/).filter(Boolean).pop() }; });
    console.log(width + 'x' + height, JSON.stringify(f)); assert.ok(f.out === 0 && f.n > 0 && f.cols > 1 && f.w >= 130 && f.n * f.next >= 16, width + 'x' + height); if (width === 390 || height >= 720) assert.ok(f.col >= 6);
  }
  // pilot: strzałkami do folderu, OK otwiera, Wstecz wraca na ten sam folder
  const tv = await open({ width: 1280, height: 720 }, 'pl', 'Mozilla/5.0 (Linux; Android 14; TV) AppleWebKit/537.36 Chrome/120.0 Safari/537.36'); await tv.evaluate((c) => { const o = JSON.parse(c); localStorage.setItem('paker-radio-favs', JSON.stringify(o.favs)); localStorage.setItem('paker-radio-dirs', JSON.stringify(o.dirs)); localStorage.setItem('paker-radio-view', '"fav"'); }, copy); await tv.reload(); await tv.locator('#crumbs .dirc').first().waitFor(); await tv.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
  const on = (f) => tv.evaluate(f), key = async (k) => { await tv.keyboard.press(k); await tv.waitForTimeout(120); };
  const at = () => tv.evaluate(() => document.activeElement.dataset.dir || '');
  await tv.locator('#tabs [data-v="fav"]').focus(); for (let i = 0; i < 5 && !(await at()); i++) await key('ArrowDown'); assert.ok(await at(), 'pilot dochodzi do folderów');
  for (let i = 0; i < 9 && (await at()) !== 'g-rock'; i++) await key(i < 5 ? 'ArrowUp' : 'ArrowDown'); assert.strictEqual(await at(), 'g-rock'); await shot(tv, 'telewizor');
  await key('Enter'); assert.strictEqual(await tv.locator('#grid .st').count(), 3); assert.ok(await on(() => document.activeElement.classList.contains('st')), 'ramka na stacji');
  await on(() => Radio.key('back')); assert.strictEqual(await at(), 'g-rock'); await key('Enter');
  await tv.locator('#grid .st .dirb').first().focus(); await key('Enter'); assert.ok(await on(() => document.activeElement.classList.contains('ci')), 'okno wyboru z pilota'); await key('ArrowDown'); await key('Enter'); assert.ok(await tv.locator('#dlg').isHidden()); assert.strictEqual(await tv.locator('#grid .st').count(), 2);
  assert.deepStrictEqual(errors, []); await b.close(); srv.close(); console.log('PASS foldery w ulubionych');
})().catch((e) => { console.error(e); process.exit(1); });
