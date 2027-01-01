// Testy bez zależności: stacje z katalogu, „teraz gra”, tłumaczenia.
globalThis.self = globalThis;
const assert = require('assert');
const C = require('../shared/core.js');
const I = require('../shared/i18n.js');
const raw = [
  { stationuuid: 'a', name: ' RMF  FM ', url: 'http://x/a', url_resolved: 'https://x/a.mp3', favicon: 'https://x/a.png', tags: 'pop, hits,', countrycode: 'pl', bitrate: 128, hls: 0, lastcheckok: 1 },
  { stationuuid: 'b', name: 'RMF FM', url: 'https://x/a.mp3', url_resolved: '', tags: '' },
  { stationuuid: 'c', name: 'Bez adresu', url: 'rtsp://x', url_resolved: '' },
  { stationuuid: 'd', name: 'HLS', url: 'http://y/live.m3u8', favicon: 'data:x', hls: 0 },
];
const s = C.stations(raw);
assert.strictEqual(s.length, 2);
assert.strictEqual(s[0].name, 'RMF FM');
assert.strictEqual(s[0].cc, 'PL');
assert.deepStrictEqual(s[0].tags, ['pop', 'hits']);
assert.strictEqual(s[1].hls, true);
assert.strictEqual(s[1].logo, '');
assert.ok(C.isHttps(s[0]) && !C.isHttps(s[1]));
assert.strictEqual(C.icyTitle("StreamTitle='Artysta - Utwór';StreamUrl='';"), 'Artysta - Utwór');
assert.strictEqual(C.icyTitle("StreamTitle='';"), '');
assert.strictEqual(C.tidyTitle(' - Unknown - '), '');
assert.strictEqual(C.icecastTitle({ icestats: { source: [{ listenurl: 'http://h:8000/a', title: 'X' }, { listenurl: 'http://h:8000/b', title: 'Y' }] } }, 'https://h/b'), 'Y');
assert.strictEqual(C.defaultCountry(['pl-PL'], 'pl'), 'PL');
assert.strictEqual(C.defaultCountry(['de'], 'de'), 'DE');
assert.ok(C.newer('1.0.10', '1.0.9') && !C.newer('1.0.0', '1.0.0'));
assert.ok(/countrycode=PL/.test(C.query({ cc: 'PL' })) && /hidebroken=true/.test(C.query({})));
assert.strictEqual(I.pick('', ['cs-CZ']), 'cs');
assert.strictEqual(I.pick('', ['ja-JP']), 'en');
assert.strictEqual(I.translator('de')('Ulubione'), 'Favoriten');
assert.strictEqual(I.translator('en')('Strona {a} z {b}', { a: 1, b: 3 }), 'Page 1 of 3');
assert.equal(C.httpEnabled(true, false, undefined), true);
assert.equal(C.httpEnabled(true, false, false), false);
assert.equal(C.httpEnabled(true, false, true), true);
assert.equal(C.httpEnabled(false, true, undefined), true);
assert.equal(C.httpEnabled(false, true, false), false);
assert.equal(C.httpEnabled(false, true, true), true);
assert.equal(C.httpEnabled(false, false, true), false);
assert.deepStrictEqual(C.spellings(' Melo  radio '), ['Melo radio', 'Meloradio']);
assert.deepStrictEqual(C.spellings('radiofest'), ['radiofest', 'radio fest']);
assert.strictEqual(C.withExtra([], { q: 'wama' })[0].name, 'Radio WaMa');
assert.strictEqual(C.withExtra([], { q: 'zet' }).length, 0);
assert.strictEqual(C.withExtra([], { q: 'dewu radio' })[0].name, 'Dewuradio');
assert.strictEqual(C.withExtra([], { q: 'Red 7' }).length, 5);
assert.strictEqual(C.withExtra([], { cc: 'DE' }).length, 0);
assert.strictEqual(C.withExtra([], { q: 'wama', cc: 'DE' }).length, 0); // szukanie w Niemczech nie dokłada polskich stacji
assert.strictEqual(C.withExtra([], { q: 'wama', cc: 'PL' }).length, 1);
assert.strictEqual(C.withExtra([{ name: 'Radio ESKA Warszawa', cc: 'PL' }], { q: 'radio eska', cc: 'PL' })[0].name, 'Radio ESKA Warszawa');
assert.strictEqual(C.withExtra([], { q: 'eska olsztyn', cc: 'PL' }).length, 1);
assert.deepStrictEqual(C.withExtra([{ name: 'Radio 90FM', cc: 'IL' }, { name: 'Radio 90s', cc: 'DE' }], { q: 'Radio 90' }).map((s) => s.name), ['Radio 90 FM', 'Radio 90FM', 'Radio 90s']);
assert.strictEqual(C.withExtra([{ name: 'Radio 90 FM Rybnik', cc: 'PL' }], { q: 'radio 90' }).length, 1);
assert.strictEqual(C.withExtra([{ name: 'Radio WAMA 102.2' }], { cc: 'PL' }).length, 28);
assert.strictEqual(C.withExtra([], { q: 'polskie radio jedynka', cc: 'PL' })[0].hls, true); // w przeglądarce katalog ma Jedynkę tylko po http
assert.strictEqual(C.spoken('Włącz radio Zet.'), 'radio Zet');
assert.strictEqual(C.spoken('play Rock Antenne'), 'Rock Antenne');
assert.strictEqual(C.spoken('Playlista FM'), 'Playlista FM');
assert.strictEqual(C.spoken('Radio Findus'), 'Radio Findus');
assert.strictEqual(C.spoken('播放音乐之声'), '音乐之声');
const reg = (k) => C.REGIONS.PL.find((r) => r.key === k), rk = (name, k, state) => C.regionRank({ name, state, tags: [] }, reg(k));
assert.strictEqual(C.REGIONS.PL.length, 16);
assert.strictEqual(rk('RMF MAXX Pomorze', 'Mazowieckie'), 2); assert.strictEqual(rk('RMF MAXX Pomorze', 'Pomorskie'), 0);
assert.strictEqual(rk('ESKA Warszawa', 'Mazowieckie'), 0); assert.strictEqual(rk('Radio ZET', 'Śląskie'), 1); assert.strictEqual(rk('RMF FM', 'Małopolskie', 'Małopolskie'), 0);
assert.strictEqual(rk('Radio Dolny Śląsk', 'Śląskie'), 2); assert.strictEqual(rk('Radio Dolny Śląsk', 'Dolnośląskie'), 0); assert.strictEqual(rk('Radio Śląsk', 'Śląskie'), 0);
assert.strictEqual(rk('Pomorze Zachodnie', 'Pomorskie'), 2); assert.strictEqual(rk('X', 'Pomorskie', 'Zachodniopomorskie'), 1); assert.strictEqual(rk('X', 'Łódzkie', 'Łódź'), 0); assert.strictEqual(rk('X', 'Opolskie', 'Małopolskie'), 1); assert.strictEqual(rk('X', 'Pomorskie', 'Kujawsko-Pomorskie'), 1);
for (const r of C.REGIONS.PL) { assert.strictEqual(rk('X', r.key, r.key), 0, r.key); assert.strictEqual(C.REGIONS.PL.filter((o) => rk('X', o.key, r.key) === 0).length, 1, r.key); }
assert.deepStrictEqual(C.byRegion([{ name: 'Eska Gdańsk' }, { name: 'RMF' }, { name: 'Eska Łódź' }], reg('Łódzkie')).map((s) => s.name), ['Eska Łódź', 'RMF', 'Eska Gdańsk']);
assert.deepStrictEqual(C.song('Myslovitz - Długość dźwięku samotności (Radio Edit)'), { artist: 'Myslovitz', title: 'Długość dźwięku samotności' });
assert.strictEqual(C.song('Wiadomości'), null); assert.ok(decodeURIComponent(C.coverQuery('A "B" feat. C', 'T')).endsWith('recording:"T" AND artist:"A  B"'));
const id = (n) => String(n).repeat(8) + '-0000-0000-0000-000000000000', rel = (n, t, sec, date) => ({ status: 'Official', date, 'release-group': { id: id(n), 'primary-type': t, 'secondary-types': sec } });
assert.deepStrictEqual(C.coverPick({ recordings: [{ score: 100, title: 'Dlugosc dzwieku samotnosci', 'artist-credit': [{ name: 'Myslovitz' }], releases: [rel(1, 'Album', ['Compilation'], '1998'), rel(2, 'Single', [], '1999'), rel(3, 'Album', [], '1999')] }, { score: 100, title: 'Długość dźwięku samotności', 'artist-credit': [{ name: 'Ktoś Inny' }], releases: [rel(4, 'Album', [], '1990')] }] }, 'Myslovitz', 'Długość dźwięku samotności').map((u) => u[45]), ['3', '2', '1']);
globalThis.PakerMiasta = require('../shared/miasta.js');
const at = (name, o) => { const p = C.place(Object.assign({ name, cc: 'PL', tags: [], lat: 0, lng: 0 }, o)); return p && (p[2] || p.slice(0, 2).join()); };
assert.strictEqual(at('ESKA POZNAŃ '), 'Poznań'); assert.strictEqual(at('Radio Afera', { state: 'Wielkopolskie' }), 'Poznań'); assert.strictEqual(at('Eska', { home: 'https://www.eska.pl/zielona-gora/' }), 'Zielona Góra'); assert.strictEqual(at('Radio Warsaw'), 'Warszawa');
assert.strictEqual(at('RMF FM'), null); assert.strictEqual(at('Radio Police'), null); assert.strictEqual(at('Radio Mors', { lat: 51.9194, lng: 19.1451 }), null); assert.strictEqual(at('X', { lat: 50, lng: 20 }), '50,20'); assert.strictEqual(at('Bayern 1', { cc: 'DE', state: 'Munich' }), 'München'); assert.strictEqual(at('Радио Москва', { cc: 'RU' }), 'Moscow'); assert.strictEqual(at('Radio Poznań', { cc: 'XX' }), null);
assert.strictEqual(C.countriesIn([49, 14, 55, 24], 6)[0], 'PL');
/* Loga: marka, gdy katalog nie ma swojego; potem ikona strony stacji; ta sama lista w Catalog.kt */
{
  const b = (name, cc = 'PL') => (C.brandLogo({ name, cc }).match(/^https:\/\/([^/]+)/) || [])[1] || '';
  for (const [n, h] of [['Radio ZET', 'gfx.radiozet.pl'], [' Radio ZET Chilli ', 'gfx-player.chillizet.pl'], ['radio złote przeboje', 'gfx.zloteprzeboje.pl'], ['Zloteprzeboje', 'gfx.zloteprzeboje.pl'], ['Radio Nowy Świat', 'nowyswiat.online'], ['357', 'radio357.pl'], ['RMF Classic', 'www.rmfon.pl'], ['Radio RMF MAXX Warszawa', 'www.rmfmaxx.pl'], ['RMF MAXXX Szczecin', 'www.rmfmaxx.pl'], ['Radio RMF24.pl', 'www.rmf24.pl'], ['rmf', 'www.rmf.fm'], ['ESKA ROCK', 'cdn.radios.smcloud.net'], ['Radio Eska 2 Kultowe Polskie', 'player2.eska.pl'], ['ESKA POZNAŃ ', 'www.eska.pl'], ['PR TRÓJKA', 'static2.mytuner.mobi'], ['Polskie Radio 24', 'www.polskieradio.pl'], ['Polskie Radio Program 2', 'www.polskieradio.pl'], ['JEDYNKA ', 'www.polskieradio.pl'], ['Melo Radio Śląsk (Katowice)', 'gfx.meloradio.pl'],
    ['Polskie Radio Poznań', ''], ['Radio Afera', ''], ['Radio Pluszak', ''], ['Radio Zetor', '']]) assert.strictEqual(b(n), h, n);
  assert.strictEqual(b('Radio Plus', 'FR'), '');
  const l = C.logos({ name: 'Radio Afera', cc: 'PL', logo: 'http://x/a.png', home: 'http://www.afera.com.pl/x' }).map((x) => x[0]); assert.deepStrictEqual(l, ['http://x/a.png', 'https://www.afera.com.pl/apple-touch-icon.png', 'https://www.afera.com.pl/favicon.ico']);
  assert.deepStrictEqual(C.logos({ name: 'X', cc: 'PL', logo: 'http://x/a.png', home: 'https://www.facebook.com/x' }, true), []);
  const src = (f) => require('fs').readFileSync(require('path').join(__dirname, '..', f), 'utf8'), js = [...src('shared/core.js').matchAll(/^    \['(.*)', '(https:.*)'\],$/gm)].map((m) => m[1] + m[2]), kt = [...src('android/app/src/main/java/io/github/jkusa87art/radio/Catalog.kt').matchAll(/^        \"{3}(.*)\"{3} to "(https:.*)",$/gm)].map((m) => m[1].replace(/\$\{'\$'\}/g, '$') + m[2]);
  assert.ok(js.length > 20); assert.deepStrictEqual(kt, js);
}
/* Ucieczka od reklam: co jest piosenką, kolejność stacji i wybór pierwszej z piosenką */
for (const l of require('fs').readFileSync(require('path').join(__dirname, 'piosenki.txt'), 'utf8').split('\n')) { if (!l || l[0] === '#') continue; const [ok, st, ...t] = l.split('|'); assert.strictEqual(C.isSong(t.join('|'), st), ok === '1', l); }
{
  const l = ['a', 'b', 'c', 'd', 'e'].map((x) => ({ id: x, name: 'Stacja ' + x })); l[3].gone = true; l[4].hls = true; const ids = (x) => x.map((s) => s.id).join('');
  assert.strictEqual(ids(C.dodgeList(l, 'a', '')), 'bc'); assert.strictEqual(ids(C.dodgeList(l, 'a', 'b')), 'cb'); assert.strictEqual(ids(C.dodgeList(l, 'x', 'c')), 'abc'); assert.strictEqual(C.dodgeList([], 'a', '').length, 0);
  const many = Array.from({ length: 9 }, (_, i) => ({ id: 's' + i, name: 'S' + i })); let at = 0, top = 0;
  const peek = (title, wait) => async (s) => { top = Math.max(top, ++at); await new Promise((r) => setTimeout(r, wait)); at--; if (s.id === 's1') throw new Error('nie odpowiada'); return s.id === 's6' ? title : 'Reklama'; };
  (async () => {
    assert.strictEqual((await C.firstSong(many, peek('A-ha - Take On Me', 5), 2000)).id, 's6'); assert.strictEqual(top, 4);
    assert.strictEqual(await C.firstSong(many, peek('Reklama', 5), 2000), null); assert.strictEqual(await C.firstSong([], peek('', 5), 2000), null); assert.strictEqual(await C.firstSong(many, () => new Promise(() => {}), 40), null);
    console.log('testy OK');
  })().catch((e) => { console.error(e); process.exit(1); });
}
