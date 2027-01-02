// Pasek nad mapą: zablokowana zgoda Androida, instrukcja odblokowania. NODE_PATH=…/node_modules CHROME_BIN=… SHOTS=folder
const assert = require('assert'), http = require('http'), fs = require('fs'), path = require('path'), { chromium } = require('playwright'), root = path.join(__dirname, '../shared');
(async () => {
  const srv = http.createServer((q, r) => { try { const f = path.join(root, q.url.split('?')[0] === '/' ? 'index.html' : q.url.split('?')[0]); r.setHeader('content-type', { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp' }[path.extname(f)] || 'application/octet-stream'); r.end(fs.readFileSync(f)); } catch (e) { r.statusCode = 404; r.end(); } });
  await new Promise((ok) => srv.listen(0, 'localhost', ok)); const url = `http://localhost:${srv.address().port}/`, b = await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined }), errors = [], bad = [];
  for (const lang of ['pl', 'en', 'de', 'fr', 'es', 'it', 'pt', 'nl', 'cs', 'sk', 'uk', 'ru', 'tr', 'zh']) for (const [width, height] of [[390, 780], [320, 640], [844, 390], [800, 480], [1280, 480]]) {
    const p = await (await b.newContext({ viewport: { width, height }, colorScheme: width === 390 ? 'light' : 'dark' })).newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.route((u) => u.hostname !== 'localhost', (r) => r.abort());
    await p.addInitScript((l) => { localStorage.setItem('paker-lang', l); localStorage.setItem('paker-radio-welcomed', 'true'); window.calls = []; window.st = 'off';
      const own = { floatState: () => window.st, floatAllowed: () => false, setFloat: (v) => window.calls.push('set ' + v), floatUnlock: () => window.calls.push('unlock') };
      window.PakerAndroid = new Proxy(own, { get: (o, k) => o[k] || (() => ''), has: () => true }); }, lang);
    await p.goto(url); await p.locator('#tl').waitFor(); await p.waitForTimeout(150); await p.evaluate(() => document.querySelector('#tl').click()); await p.locator('#flo').waitFor({ state: 'attached' });
    await p.evaluate(() => document.querySelector('#flo').click()); assert.deepEqual(await p.evaluate(() => window.calls), ['set true']);
    // starszy Android (bez blokady): tylko odznaczone pole
    await p.evaluate(() => Radio.onFloat(false, false)); assert.equal(await p.locator('#fli').count(), 0); assert.equal(await p.locator('#flo').isChecked(), false);
    await p.evaluate(() => Radio.onFloat(false, true)); await p.locator('#fli').waitFor(); assert.equal(await p.locator('.unlock li').count(), 3);
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/zg-${lang}-${width}.png` });
    const out = await p.evaluate(() => { const x = document.querySelector('.box').getBoundingClientRect(), o = []; document.querySelectorAll('.unlock *').forEach((e) => { const q = e.getBoundingClientRect(); if (q.right > x.right + 1 || q.left < x.left - 1) o.push(e.tagName); }); const f = document.querySelector('#fli'); f.scrollIntoView(); const q = f.getBoundingClientRect(); if (q.bottom > innerHeight + 1 || q.top < -1) o.push('przycisk poza ekranem'); return o; }); if (out.length) bad.push([lang, width, ...out].join(' '));
    await p.locator('#fli').click(); assert.equal(await p.evaluate(() => window.calls.pop()), 'unlock');
    await p.evaluate(() => { window.st = 'on'; Radio.onFloat(true); }); await p.locator('#flo').waitFor({ state: 'attached' }); assert.equal(await p.locator('#flo').isChecked(), true); assert.equal(await p.locator('#fli').count(), 0);
    await p.evaluate(() => Radio.onFloat(false, true)); await p.locator('#fll').click(); assert.equal(await p.locator('#fli').count(), 0); await p.context().close();
  }
  assert.deepStrictEqual(bad, []); assert.deepStrictEqual(errors, []); await b.close(); srv.close(); console.log('zgoda: OK');
})().catch((e) => { console.error(e); process.exit(1); });
