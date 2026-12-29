// Szukanie głosem na komputerze: serwer z kluczem, strona okienka (prawdziwa przeglądarka, podstawione rozpoznawanie mowy), przechodzenie do następnej przeglądarki.
const assert = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), M = require('../desktop/mowa.js');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mowa-')), text = { say: 'Powiedz </script><b>nazwę', listen: 'Słucham…', allow: 'Zezwól' };
const exe = (n, body) => { const f = path.join(dir, n); fs.writeFileSync(f, `#!${process.execPath}\nconst a=process.argv.slice(2),u=a.find(x=>x.startsWith('--app=')).slice(6);${body}\nsetInterval(()=>{},1000);`, { mode: 0o755 }); return f; };
const post = (v) => `fetch(u,{method:'POST',body:${JSON.stringify(JSON.stringify(v))}});`;
const go = (use, more) => M.listen({ use, lang: 'pl-PL', text, profile: dir, ...more });
const get = (u, o = {}) => new Promise((ok, no) => { const q = http.request(u, o, (r) => { let b = ''; r.on('data', (c) => { b += c; }); r.on('end', () => ok({ s: r.statusCode, b, h: r.headers })); }); q.on('error', no); q.end(o.body); });
(async () => {
  assert.deepEqual(await go([[exe('ok', post({ texts: ['radio zet', 'radio set'] })), 'chrome']]), { texts: ['radio zet', 'radio set'] });
  assert.deepEqual(await go([[exe('net', post({ err: 'network' })), 'chrome'], [exe('ok2', post({ texts: ['eska'] })), 'edge']]), { texts: ['eska'] }, 'usługa nie działa: następna przeglądarka');
  assert.deepEqual(await go([[exe('no', post({ err: 'not-allowed' })), 'chrome'], [exe('ok3', post({ texts: ['eska'] })), 'edge']]), { err: 'not-allowed' }, 'odmowa mikrofonu kończy szukanie');
  assert.deepEqual(await go([]), { err: 'missing' }); assert.deepEqual(await go([[path.join(dir, 'nie-ma'), 'chrome']]), { err: 'start' });
  const w = go([[exe('czeka', `require('fs').writeFileSync(${JSON.stringify(path.join(dir, 'u'))},u);`), 'chrome']]); while (!fs.existsSync(path.join(dir, 'u')) || !fs.readFileSync(path.join(dir, 'u'), 'utf8')) await new Promise((r) => setTimeout(r, 50));
  const u = fs.readFileSync(path.join(dir, 'u'), 'utf8'); assert.match(u, /^http:\/\/127\.0\.0\.1:\d+\/[0-9a-f]{48}$/);
  assert.equal((await get(new URL('/', u))).s, 404, 'bez klucza nic nie oddaje'); assert.equal((await get(new URL('/zly', u), { method: 'POST', body: '{"texts":["x"]}' })).s, 404);
  assert.equal((await get(u, { headers: { Host: 'zla-strona.example' } })).s, 404, 'obca nazwa hosta'); const pg = await get(u); assert.equal(pg.s, 200); assert.match(pg.h['content-security-policy'], /default-src 'none'/); assert.ok(!pg.b.includes('</script><b>'));
  M.stop(); assert.deepEqual(await w, { err: 'aborted' });
  // prawdziwa przeglądarka z podstawionym rozpoznawaniem
  const { chromium } = require('playwright-core'), b = await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined, args: ['--no-sandbox'] });
  const run = async (plan) => { const F = path.join(dir, 'u' + Math.random()), r = go([[exe('p' + Math.random(), `require('fs').writeFileSync(${JSON.stringify(F)},u);`), 'chrome']]); while (!fs.existsSync(F) || !fs.readFileSync(F, 'utf8')) await new Promise((x) => setTimeout(x, 50));
    const p = await b.newPage(); await p.addInitScript((s) => { let n = 0; window.webkitSpeechRecognition = window.SpeechRecognition = function () { this.start = () => { const st = s[Math.min(n++, s.length - 1)]; setTimeout(() => { this.onstart(); if (st.err) this.onerror({ error: st.err }); if (st.t) { const x = st.t.map((q) => ({ transcript: q })); x.isFinal = st.f !== false; this.onresult({ results: [x] }); } this.onend(); }, 20); }; }; }, plan);
    await p.goto(fs.readFileSync(F, 'utf8')); const v = await r; await p.close().catch(() => {}); return v; };
  assert.deepEqual(await run([{ t: ['RMF FM', 'rmf'] }]), { texts: ['RMF FM', 'rmf'] });
  assert.deepEqual(await run([{ err: 'no-speech' }, { t: [''] }, { t: ['Radio Eska'] }]), { texts: ['Radio Eska'] }, 'cisza i puste wyniki: słucha dalej');
  assert.deepEqual(await run([{ t: ['Trójka'], f: false }]), { texts: ['Trójka'] }, 'urwany nasłuch oddaje to, co usłyszał');
  assert.deepEqual(await run([{ err: 'not-allowed' }]), { err: 'not-allowed' }); assert.deepEqual(await run([{ err: 'audio-capture' }]), { err: 'audio-capture' });
  assert.deepEqual(await go([[exe('pada', 'process.exit(3);'), 'chrome']]), { err: 'start' }, 'przeglądarka się nie uruchamia');
  await b.close(); M.quit(); console.log('mowa: OK'); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
