// Prawdziwe Edge albo Chrome i prawdziwe rozpoznawanie mowy: node tests/mowa-przegladarka.cjs folder-z-nagraniami (pliki „Nazwa stacji.wav”). Nagranie zastępuje mikrofon.
const M = require('../desktop/mowa.js'), fs = require('fs'), os = require('os'), path = require('path'), dir = path.resolve(process.argv[2]);
const flat = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
(async () => {
  const list = M.browsers(); console.log('przeglądarki', JSON.stringify(list)); let all = 0;
  for (const b of list) { let ok = 0, n = 0, t = 0; const bad = [];
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.wav'))) { const want = f.replace(/( ~.*)?\.wav$/, ''), a = Date.now(), r = await M.listen({ use: [b], lang: 'pl-PL', text: { say: 'Powiedz nazwę stacji', listen: 'Słucham…', allow: 'Zezwól', track: true }, profile: fs.mkdtempSync(path.join(os.tmpdir(), 'mowa-')), extra: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-audio-capture=' + path.join(dir, f) + '%noloop'] }); n++; t += Date.now() - a;
      const g = (r.texts || []).some((x) => flat(x) === flat(want)); if (g) ok++; else bad.push(want + ' → ' + JSON.stringify(r)); if (n === 3 && !ok && /network|service|missing|start/.test(JSON.stringify(bad))) break; }
    console.log(`${b[1]}: ${ok}/${n} ${(t / n / 1000).toFixed(1)} s`); console.log(bad.join('\n')); all += ok; }
  process.exit(all ? 0 : 1);
})();
