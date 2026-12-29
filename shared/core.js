/* Radio by Paker — logika bez interfejsu: katalog Radio Browser, stacje, „teraz gra”.
   GPL-3.0, (C) 2026 PakerSoft (pakersoft.com) */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PakerRadio = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  /* Serwery katalogu Radio Browser (społeczna baza radia internetowego, aktualizowana na bieżąco). */
  const SERVERS = ['all.api.radio-browser.info', 'de1.api.radio-browser.info', 'de2.api.radio-browser.info', 'fi1.api.radio-browser.info'];

  /* Język interfejsu -> domyślny kraj, gdy system nie podaje regionu */
  const LANG_CC = { pl: 'PL', en: 'US', de: 'DE', fr: 'FR', es: 'ES', it: 'IT', pt: 'PT', nl: 'NL', cs: 'CZ', sk: 'SK', uk: 'UA', ru: 'RU', tr: 'TR', zh: 'CN' };

  function defaultCountry(langs, lang) {
    for (const t of [].concat(langs || [])) {
      const m = /^[a-z]{2,3}[-_]([A-Za-z]{2})$/.exec(String(t));
      if (m) return m[1].toUpperCase();
    }
    return LANG_CC[lang] || 'US';
  }

  // Desktop radio accepts explicitly selected public HTTP streams by default; keep an explicit opt-out.
  const httpEnabled = (desktop, android, saved) => (desktop || android) && saved !== false;

  const clean = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();

  function streamUrl(value, allowHttp = false) {
    if (typeof value !== 'string' || value.length > 8192 || /[\s\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069\\]/u.test(value)) return null;
    if (!/^https?:\/\//i.test(value)) return null;
    try {
      const u = new URL(value);
      if (!u.hostname || u.username || u.password || u.hash || (u.protocol !== 'https:' && !(allowHttp && u.protocol === 'http:'))) return null;
      const h = u.hostname.toLowerCase().replace(/\.$/, '');
      if (h === 'localhost' || h.endsWith('.localhost') || h === '0.0.0.0' || h.startsWith('127.') || h.startsWith('169.254.') || h === '[::]' || h === '[::1]' || h.startsWith('[::ffff:') || /^\[fe[89ab]/.test(h) || h.startsWith('[ff')) return null;
      return u.href;
    } catch { return null; }
  }

  /* Stacja z API -> zwięzły obiekt programu */
  function station(s) {
    if (!s || !s.stationuuid) return null;
    const url = streamUrl(clean(s.url_resolved) || clean(s.url), true);
    if (!url) return null;
    const tags = clean(s.tags).split(',').map(clean).filter(Boolean);
    return {
      id: s.stationuuid,
      name: clean(s.name) || '—',
      url,
      logo: /^https?:\/\//i.test(clean(s.favicon)) ? clean(s.favicon) : '',
      home: /^https?:\/\//i.test(clean(s.homepage)) ? clean(s.homepage) : '',
      cc: clean(s.countrycode).toUpperCase(),
      country: clean(s.country), state: clean(s.state),
      tags: tags.slice(0, 6),
      codec: clean(s.codec).toUpperCase(),
      br: +s.bitrate || 0,
      clicks: +s.clickcount || 0,
      lat: +s.geo_lat || 0, lng: +s.geo_long || 0,
      hls: String(s.hls) === '1' || s.hls === true || /\.m3u8(\?|$)/i.test(url),
      ok: s.lastcheckok === undefined ? true : String(s.lastcheckok) === '1' || s.lastcheckok === true,
    };
  }

  /* Usuwa duplikaty (ta sama nazwa i adres) i stacje bez strumienia */
  function stations(list) {
    const seen = new Set(), out = [];
    for (const raw of list || []) {
      const s = station(raw);
      if (!s) continue;
      const k = s.name.toLowerCase() + '|' + s.url.replace(/^https?:\/\//i, '').replace(/\/+$/, '').toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k); out.push(s);
    }
    return out;
  }

  const isHttps = (s) => /^https:\/\//i.test(s.url);

  /* Parametry wyszukiwania w katalogu */
  function query(o) {
    const p = new URLSearchParams();
    p.set('hidebroken', 'true');
    p.set('order', o.order || 'clickcount');
    p.set('reverse', 'true');
    p.set('limit', String(o.limit || 300));
    if (o.offset) p.set('offset', String(o.offset));
    if (o.cc) p.set('countrycode', o.cc);
    if (o.tag) { p.set('tag', o.tag); if (!o.loose) p.set('tagExact', 'true'); }
    if (o.name) p.set('name', o.name);
    if (o.state) p.set('state', o.state);
    if (o.lang) { p.set('language', o.lang); p.set('languageExact', 'true'); }
    if (o.br) p.set('bitrateMin', String(o.br));
    if (o.https) p.set('is_https', 'true');
    if (o.geo) { p.set('has_geo_info', 'true'); p.set('geo_lat', String(o.geo.lat)); p.set('geo_long', String(o.geo.lng)); p.set('geo_distance', String(Math.round(o.geo.m))); }
    return '/json/stations/search?' + p.toString();
  }

  /* „Melo radio” znajduje też „Meloradio”, a „radiofest” – „Radio Fest”. */
  function spellings(q) {
    const t = clean(q);
    return [...new Set([t, t.replace(/ /g, ''), t.replace(/^radio(?=\S{3})/i, 'radio ')])].filter(Boolean);
  }
  /* Powiedziane „Włącz radio Zet.” -> „radio Zet” */
  function spoken(t) {
    return clean(t).replace(/[.,!?。！？…]+$/, '').replace(/^(proszę |please )?(włącz|puść|zagraj|odtwórz|szukaj|wyszukaj|znajdź|otwórz|play|turn on|search for|search|find|open|spiele|spiel|suche|starte|mets|joue|cherche|pon|reproduce|busca|metti|riproduci|cerca|toca|procura|speel|zoek|zapni|pusť|přehraj|najdi|zahraj|увімкни|знайди|включи|найди|播放|搜索|打开)\s*(?=\S{2})/i, (m, a, b, i, s) => (/\s$/.test(m) || /[\u4e00-\u9fff]$/.test(m) ? '' : m)).trim();
  }
  /* Regiony. Polska: nazwa; szukane województwo w katalogu; szukane miasta w nazwach stacji; początki słów, po których poznajemy stację z regionu (bez polskich liter). */
  const REGIONS = { PL: [
    'Dolnośląskie;Dolno,Lower Silesia;Wroc,Legnic,Wałbrzych;dolnoslask,wroclaw,legnic,walbrzych,jelenia gora,lubin',
    'Kujawsko-pomorskie;Kujawsk,Kuyavi;Bydgoszcz,Toru;kujaw,kuyavi,bydgoszcz,torun,wloclaw,grudziadz,inowroclaw',
    'Lubelskie;Lubelsk,Lublin;Lublin,Zamo;lublin,lubelsk,zamosc,biala podlaska,pulawy',
    'Lubuskie;Lubusk,Lubusz;Zielona G,Gorz;lubusk,lubusz,zielona gora,gorzow',
    'Łódzkie;dzkie,Lodz;dź,Piotrk;lodz,piotrkow,belchatow,skierniewic,kutno',
    'Małopolskie;opolskie,Lesser Poland;Krak,Tarnów,Małopolska;malopolsk,lesser poland,krakow,tarnow ,zakopan,podhal,nowy sacz',
    'Mazowieckie;Mazow,Masovi;Warszaw,Radom,Mazowsze;mazow,masovi,warszaw,warsaw,radom ,plock,siedlc,ciechanow,ostrolek',
    'Opolskie;Opolsk,Opole;Opole,Nysa;opole,opolsk,nysa,kedzierzyn',
    'Podkarpackie;Podkarp,Subcarpath;Rzesz,Przemy;podkarpac,subcarpath,rzeszow,przemysl ,krosno',
    'Podlaskie;Podlask,Podlachi;Białystok,Suwa;podlask,podlachi,bialystok,suwal,lomza',
    'Pomorskie;Pomorsk,Pomerani;Gda,Trójmiasto,Pomorze;pomorsk,pomorze,pomerani,gdansk,gdynia,sopot,trojmiast,slupsk',
    'Śląskie;ląskie,Silesi;Śląsk,Katowic,Częstochow;slask,silesi,katowic,gliwic,czestochow,bielsk,sosnow,rybnik,zabrz,piekary,tarnowskie',
    'Świętokrzyskie;krzyskie,Holy Cross;Kielc,Ostrowiec;swietokrzysk,holy cross,kielc,ostrowiec',
    'Warmińsko-mazurskie;Warmi,Masuri;Olsztyn,Elbl;warmi,masuri,mazursk,mazury,olsztyn,elblag',
    'Wielkopolskie;Wielkopol,Greater Poland;Pozna,Kalisz,Wielkopolska;wielkopolsk,greater poland,poznan,kalisz,konin,leszno,gniezno',
    'Zachodniopomorskie;Zachodnio,West Pomerani;Szczecin,Koszalin;zachodniopomorsk,szczecin,koszalin,kolobrzeg',
  ].map((l) => { const [key, st, nm, w] = l.split(';'); return { key, states: st.split(','), names: nm.split(','), mine: w.split(',') }; }) };
  for (const r of REGIONS.PL) r.others = [].concat(...REGIONS.PL.filter((x) => x !== r).map((x) => x.mine));
  /* „Dolny Śląsk” nie jest Śląskiem, a „Pomorze Zachodnie” Pomorzem */
  const fold = (s) => ' ' + clean(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/gi, 'l').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
    .replace(/doln[a-z]* slask[a-z]*|dolno slask[a-z]*|lower silesia[a-z]*/g, 'dolnoslask').replace(/zachodni[a-z]* pomorz[a-z]*|pomorz[a-z]* zachodni[a-z]*|zachodnio pomorsk[a-z]*|west pomerani[a-z]*/g, 'zachodniopomorsk').replace(/kujawsko pomorsk[a-z]*/g, 'kujaw') + ' ';
  /* 0 – stacja z regionu, 1 – ogólnopolska, 2 – wersja dla innego regionu */
  function regionRank(s, r) {
    const hit = (t, l) => { const x = fold(t); return l.some((w) => x.includes(' ' + w)); };
    if (hit(s.name, r.mine)) return 0; if (hit(s.name, r.others || [])) return 2;
    return hit((s.state || '') + ' , ' + (s.tags || []).join(' , '), r.mine) ? 0 : 1;
  }
  const byRegion = (list, r) => list.map((s, i) => [regionRank(s, r), i, s]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2]);
  /* Region w kraju bez własnej listy: nazwa z katalogu */
  const regionOf = (name) => ({ key: name, states: [name], names: [name], mine: [fold(name).trim()], others: [] });

  /* Okładka płyty do „wykonawca - tytuł” z otwartej bazy MusicBrainz (na Androidzie to samo robi Covers.kt). */
  function song(t) {
    const s = clean(clean(t).replace(/\s*[[(][^\])]*[\])]/g, ' ')), i = s.indexOf(' - '); if (i < 1 || s.length > 160) return null;
    const artist = s.slice(0, i).trim(), title = s.slice(i + 3).trim(); return artist.length < 2 || title.length < 2 ? null : { artist, title };
  }
  const lead = (a) => a.split(/\s+(?:feat\.?|ft\.?|featuring|vs\.?|x|&|i|and)\s+|\s*[,;/]\s*/i)[0].trim(), tight = (s) => fold(s).replace(/ /g, '');
  function coverQuery(artist, title) { const w = (s) => '"' + s.replace(/["\\]/g, ' ').trim() + '"'; return 'https://musicbrainz.org/ws/2/recording?fmt=json&limit=15&query=' + encodeURIComponent('recording:' + w(title) + ' AND artist:' + w(lead(artist))); }
  /* Od najlepszej: płyta albo singiel wykonawcy, potem składanki; starsze przed nowszymi */
  function coverPick(j, artist, title) {
    const want = tight(lead(artist)), name = tight(title), out = new Map();
    for (const r of (j && j.recordings) || []) {
      const n = tight(r.title); if (!((+r.score || 0) >= 80) || !n || !(n.startsWith(name) || name.startsWith(n))) continue;
      if (!(r['artist-credit'] || []).some((a) => { const x = tight(a.name); return x && (x.includes(want) || want.includes(x)); })) continue;
      for (const x of r.releases || []) {
        const g = x['release-group']; if (!g || !/^[0-9a-f-]{36}$/.test(g.id)) continue;
        const k = ((g['secondary-types'] || []).length ? 4 : 0) + ((x.status || 'Official') !== 'Official' ? 2 : 0) + (g['primary-type'] === 'Album' ? 0 : 1) + (x.date || '9999');
        if (!out.has(g.id) || k < out.get(g.id)) out.set(g.id, k);
      }
    }
    return [...out].sort((a, b) => (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0)).slice(0, 4).map((x) => `https://coverartarchive.org/release-group/${x[0]}/front-250`);
  }

  /* Stacje dodane na prośbę słuchaczy. Gdy katalog już taką ma, zostaje ta z katalogu. */
  const EXTRA = [{ id: 'p-wama', name: 'Radio WaMa', url: 'https://stream.radio7.pl:8002/wama.mp3', logo: 'https://radiowama.pl/assets/radio-wama-logo.png', home: 'https://radiowama.pl/', cc: 'PL', country: 'Poland', state: 'Warmińsko-mazurskie', tags: [], codec: 'MP3', br: 0, clicks: 0, lat: 0, lng: 0, hls: false, ok: true, custom: true },
    { id: 'p-pr1', name: 'Polskie Radio Jedynka', url: 'https://stream11.polskieradio.pl/pr1/pr1.sdp/playlist.m3u8', logo: '', home: 'https://www.polskieradio.pl/', cc: 'PL', country: 'Poland', tags: ['news', 'talk'], codec: 'AAC', br: 192, clicks: 0, lat: 0, lng: 0, hls: true, ok: true, custom: true },
    { id: 'p-pr2', name: 'Polskie Radio Dwójka', url: 'https://stream12.polskieradio.pl/pr2/pr2.sdp/playlist.m3u8', logo: '', home: 'https://www.polskieradio.pl/', cc: 'PL', country: 'Poland', tags: ['classical', 'culture'], codec: 'AAC', br: 192, clicks: 0, lat: 0, lng: 0, hls: true, ok: true, custom: true },
    { id: 'p-pr24', name: 'Polskie Radio 24', url: 'https://stream15.polskieradio.pl/pr24/pr24.sdp/playlist.m3u8', logo: '', home: 'https://www.polskieradio.pl/', cc: 'PL', country: 'Poland', tags: ['news', 'talk'], codec: 'AAC', br: 192, clicks: 0, lat: 0, lng: 0, hls: true, ok: true, custom: true },
    { id: 'p-dewuradio', name: 'Dewuradio', url: 'https://stream4.nadaje.com:10185/radio', logo: 'https://dewuradio.pl/wp-content/uploads/2024/12/cropped-dr1-270x270.jpg', home: 'https://dewuradio.pl/', cc: 'PL', country: 'Poland', state: 'Dolnośląskie', tags: ['rock', 'indie', 'alternative'], codec: 'MP3', br: 160, clicks: 0, lat: 0, lng: 0, hls: false, ok: true, custom: true },
    { id: 'p-red7', name: 'Radio Red7', url: 'https://s.red7.pl/stream256', logo: 'https://red7.pl/img/R7.webp', home: 'https://red7.pl/', cc: 'PL', country: 'Poland', tags: ['club', 'dance'], codec: 'MP3', br: 256, clicks: 0, lat: 0, lng: 0, hls: false, ok: true, custom: true },
    { id: 'p-red7-vibe', name: 'Red7 Vibe', url: 'https://s.red7.pl/edm256', logo: 'https://red7.pl/img/R7.webp', home: 'https://red7.pl/', cc: 'PL', country: 'Poland', tags: ['edm', 'dance'], codec: 'MP3', br: 256, clicks: 0, lat: 0, lng: 0, hls: false, ok: true, custom: true },
    { id: 'p-red7-disco', name: 'Red7 Disco', url: 'https://s.red7.pl/disco256', logo: 'https://red7.pl/img/R7.webp', home: 'https://red7.pl/', cc: 'PL', country: 'Poland', tags: ['disco polo'], codec: 'MP3', br: 256, clicks: 0, lat: 0, lng: 0, hls: false, ok: true, custom: true },
    { id: 'p-red7-rap', name: 'Red7 Rap i Hip-Hop', url: 'https://s.red7.pl/rap256', logo: 'https://red7.pl/img/R7.webp', home: 'https://red7.pl/', cc: 'PL', country: 'Poland', tags: ['rap', 'hip hop'], codec: 'MP3', br: 256, clicks: 0, lat: 0, lng: 0, hls: false, ok: true, custom: true },
    { id: 'p-red7-club', name: 'Red7 Club Nights', url: 'https://s.red7.pl/mixes256', logo: 'https://red7.pl/img/R7.webp', home: 'https://red7.pl/', cc: 'PL', country: 'Poland', tags: ['club', 'mix'], codec: 'MP3', br: 256, clicks: 0, lat: 0, lng: 0, hls: false, ok: true, custom: true },
    { id: 'p-radio90', name: 'Radio 90 FM', url: 'https://srv1.streamradiowy.eu/radio90', logo: 'https://www.radio90.pl/favicon.ico', home: 'https://www.radio90.pl/', cc: 'PL', country: 'Poland', state: 'Śląskie', tags: ['pop', 'rybnik'], codec: 'MP3', br: 128, clicks: 0, lat: 0, lng: 0, hls: false, ok: true, custom: true },
    { id: 'p-eska2110', name: 'Radio ESKA Olsztyn', url: 'https://ic1.smcdn.pl/2110-1.mp3', logo: 'https://www.eska.pl/favicon.ico', home: 'https://www.eska.pl/', cc: 'PL', country: 'Poland', state: 'Warmińsko-mazurskie', tags: ['pop', 'top 40'], codec: 'MP3', br: 128, clicks: 0, lat: 0, lng: 0, hls: false, ok: true, custom: true },
    { id: 'p-eska2190', name: 'Radio ESKA Zielona Góra', url: 'https://ic1.smcdn.pl/2190-1.mp3', logo: 'https://www.eska.pl/favicon.ico', home: 'https://www.eska.pl/', cc: 'PL', country: 'Poland', state: 'Lubuskie', tags: ['pop', 'top 40'], codec: 'MP3', br: 128, clicks: 0, lat: 0, lng: 0, hls: false, ok: true, custom: true },
    { id: 'p-eska2150', name: 'Radio ESKA Toruń', url: 'https://ic1.smcdn.pl/2150-1.mp3', logo: 'https://www.eska.pl/favicon.ico', home: 'https://www.eska.pl/', cc: 'PL', country: 'Poland', state: 'Kujawsko-pomorskie', tags: ['pop', 'top 40'], codec: 'MP3', br: 128, clicks: 0, lat: 0, lng: 0, hls: false, ok: true, custom: true },
    { id: 'p-eska2450', name: 'Radio ESKA Grudziądz', url: 'https://ic1.smcdn.pl/2450-1.mp3', logo: 'https://www.eska.pl/favicon.ico', home: 'https://www.eska.pl/', cc: 'PL', country: 'Poland', state: 'Kujawsko-pomorskie', tags: ['pop', 'top 40'], codec: 'MP3', br: 128, clicks: 0, lat: 0, lng: 0, hls: false, ok: true, custom: true },
    { id: 'p-eska2270', name: 'Radio ESKA Koszalin', url: 'https://ic1.smcdn.pl/2270-1.mp3', logo: 'https://www.eska.pl/favicon.ico', home: 'https://www.eska.pl/', cc: 'PL', country: 'Poland', state: 'Zachodniopomorskie', tags: ['pop', 'top 40'], codec: 'MP3', br: 128, clicks: 0, lat: 0, lng: 0, hls: false, ok: true, custom: true },
    { id: 'p-eska2310', name: 'Radio ESKA Szczecinek', url: 'https://ic1.smcdn.pl/2310-1.mp3', logo: 'https://www.eska.pl/favicon.ico', home: 'https://www.eska.pl/', cc: 'PL', country: 'Poland', state: 'Zachodniopomorskie', tags: ['pop', 'top 40'], codec: 'MP3', br: 128, clicks: 0, lat: 0, lng: 0, hls: false, ok: true, custom: true },
    { id: 'p-eska2200', name: 'Radio ESKA Ostrów-Kalisz', url: 'https://ic1.smcdn.pl/2200-1.mp3', logo: 'https://www.eska.pl/favicon.ico', home: 'https://www.eska.pl/', cc: 'PL', country: 'Poland', state: 'Wielkopolskie', tags: ['pop', 'top 40'], codec: 'MP3', br: 128, clicks: 0, lat: 0, lng: 0, hls: false, ok: true, custom: true },
    { id: 'p-eska2010', name: 'Radio ESKA Bełchatów', url: 'https://ic1.smcdn.pl/2010-1.mp3', logo: 'https://www.eska.pl/favicon.ico', home: 'https://www.eska.pl/', cc: 'PL', country: 'Poland', state: 'Łódzkie', tags: ['pop', 'top 40'], codec: 'MP3', br: 128, clicks: 0, lat: 0, lng: 0, hls: false, ok: true, custom: true },
    { id: 'p-eska2460', name: 'Radio ESKA Łomża', url: 'https://ic1.smcdn.pl/2460-1.mp3', logo: 'https://www.eska.pl/favicon.ico', home: 'https://www.eska.pl/', cc: 'PL', country: 'Poland', state: 'Podlaskie', tags: ['pop', 'top 40'], codec: 'MP3', br: 128, clicks: 0, lat: 0, lng: 0, hls: false, ok: true, custom: true },
    { id: 'p-eska2570', name: 'Radio ESKA Południe', url: 'https://ic1.smcdn.pl/2570-1.mp3', logo: 'https://www.eska.pl/favicon.ico', home: 'https://www.eska.pl/', cc: 'PL', country: 'Poland', state: 'Śląskie', tags: ['pop', 'top 40'], codec: 'MP3', br: 128, clicks: 0, lat: 0, lng: 0, hls: false, ok: true, custom: true },
    { id: 'p-eska2300', name: 'Radio ESKA Beskidy', url: 'https://ic1.smcdn.pl/2300-1.mp3', logo: 'https://www.eska.pl/favicon.ico', home: 'https://www.eska.pl/', cc: 'PL', country: 'Poland', state: 'Śląskie', tags: ['pop', 'top 40'], codec: 'MP3', br: 128, clicks: 0, lat: 0, lng: 0, hls: false, ok: true, custom: true },
    { id: 'p-eska2330', name: 'Radio ESKA Małopolska', url: 'https://ic1.smcdn.pl/2330-1.mp3', logo: 'https://www.eska.pl/favicon.ico', home: 'https://www.eska.pl/', cc: 'PL', country: 'Poland', state: 'Małopolskie', tags: ['pop', 'top 40'], codec: 'MP3', br: 128, clicks: 0, lat: 0, lng: 0, hls: false, ok: true, custom: true },
    { id: 'p-radom', name: 'Radio Radom', url: 'https://stream6.nadaje.com:15293/radioradompl', logo: 'https://radioradom.pl/favicon.ico', home: 'https://radioradom.pl/', cc: 'PL', country: 'Poland', state: 'Mazowieckie', tags: ['local'], codec: 'MP3', br: 0, clicks: 0, lat: 0, lng: 0, hls: false, ok: true, custom: true },
    { id: 'p-rekord-radom', name: 'Radio Rekord Radom', url: 'https://stream3.nadaje.com:8007/radom2', logo: 'https://www.radiorekord.pl/img/icons/msapplication-icon-144x144.png', home: 'https://www.radiorekord.pl/', cc: 'PL', country: 'Poland', state: 'Mazowieckie', tags: ['pop', 'local'], codec: 'AAC+', br: 64, clicks: 0, lat: 0, lng: 0, hls: false, ok: true, custom: true },
    { id: 'p-krdp', name: 'KRDP Ciechanów', url: 'https://s1.slotex.pl/shoutcast/7762/stream?sid=1', logo: 'https://krdp.fm/wp-content/uploads/2021/02/cropped-cropped-LOGO_-1-270x270.png', home: 'https://www.krdp.fm/', cc: 'PL', country: 'Poland', state: 'Mazowieckie', tags: ['catholic', 'local'], codec: 'MP3', br: 192, clicks: 0, lat: 0, lng: 0, hls: false, ok: true, custom: true },
    { id: 'p-slonsky', name: 'Slonsky Radio', url: 'https://h2866159.stratoserver.net:8443/', logo: 'https://slonskyradio.eu/wp-content/uploads/2023/05/SlonskyRadio-logoA.png', home: 'https://slonskyradio.eu/', cc: 'PL', country: 'Poland', state: 'Śląskie', tags: ['schlager', 'śląskie'], codec: 'MP3', br: 128, clicks: 0, lat: 0, lng: 0, hls: false, ok: true, custom: true }];
  function withExtra(list, o) {
    const flat = (s) => clean(s).toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''), q = flat(o.q || '');
    // ta sama stacja z katalogu: ten sam kraj i nazwa („Radio 90 FM” z Izraela to inna stacja)
    const add = EXTRA.filter((e) => (q ? q.length >= 3 && flat(e.name).includes(q) && (!o.cc || e.cc === o.cc) : e.cc === o.cc) && !list.some((s) => (!s.cc || s.cc === e.cc) && flat(s.name).includes(flat(e.name))));
    const top = (e) => q && flat(e.name).startsWith(q); // szukana wprost: na początku wyników, a nie za stacjami z całego świata
    if (add.filter(top).length > 5) return list.concat(add); // cała sieć („radio eska”): najpierw główna stacja z katalogu
    return add.filter(top).concat(list, add.filter((e) => !top(e)));
  }

  /* „Teraz gra” z metadanych ICY (StreamTitle='…';) */
  function icyTitle(meta) {
    const m = /StreamTitle='([\s\S]*?)';/.exec(String(meta || ''));
    return m ? tidyTitle(m[1]) : '';
  }
  function tidyTitle(t) {
    t = clean(t).replace(/^[-–—\s]+|[-–—\s]+$/g, '');
    if (/^(unknown|n\/a|-|none|null|undefined|\.+)$/i.test(t)) return '';
    return t;
  }

  /* Icecast /status-json.xsl -> tytuł dla danego punktu montowania */
  function icecastTitle(json, streamUrl) {
    try {
      let src = json && json.icestats && json.icestats.source;
      if (!src) return '';
      if (!Array.isArray(src)) src = [src];
      const path = new URL(streamUrl).pathname.replace(/\/+$/, '');
      let hit = src.find((x) => x && x.listenurl && new URL(x.listenurl).pathname.replace(/\/+$/, '') === path);
      if (!hit && src.length === 1) hit = src[0];
      if (!hit) return '';
      const t = hit.title || (hit.artist && hit.title ? hit.artist + ' - ' + hit.title : '') || hit.yp_currently_playing || '';
      return tidyTitle(t);
    } catch (e) { return ''; }
  }

  /* Porównanie wersji 1.2.3 */
  function newer(a, b) {
    const pa = String(a).replace(/^v/, '').split('.').map((x) => +x || 0), pb = String(b).replace(/^v/, '').split('.').map((x) => +x || 0);
    for (let i = 0; i < 3; i++) { if ((pa[i] || 0) > (pb[i] || 0)) return true; if ((pa[i] || 0) < (pb[i] || 0)) return false; }
    return false;
  }

  return { streamUrl, httpEnabled, SERVERS, LANG_CC, defaultCountry, station, stations, isHttps, query, spellings, spoken, REGIONS, regionRank, byRegion, regionOf, song, coverQuery, coverPick, withExtra, icyTitle, tidyTitle, icecastTitle, newer };
});
