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
  /* Loga polskich sieci dla stacji, którym katalog nie podał logo albo podał nieistniejące. Kolejność ma znaczenie: „ESKA ROCK” przed „ESKA”. Ta sama lista jest w Catalog.kt. */
  const BRANDS = [
    [' chilli ?zet | zet chilli | chillizet ', 'https://gfx-player.chillizet.pl/design/player_chillizet/images/favicon/apple-touch-icon.png'],
    [' anty ?radio ', 'https://gfx.antyradio.pl/design/antyradio/src/images/favicon/favicon_180x180.png'],
    [' melo ?radio ', 'https://gfx.meloradio.pl/extension/meloradio/design/standard/images/favicon/apple-touch-icon.png'],
    [' zlote ?prze?boje ', 'https://gfx.zloteprzeboje.pl/extension/zloteprzeboje/design/standard/images/favicon/apple-touch-icon.png'],
    [' radio pogoda ', 'https://gfx.radiopogoda.pl/extension/radiopogoda/design/standard/images/favicon/apple-touch-icon.png'],
    [' radio nowy swiat ', 'https://nowyswiat.online/assets/favicons/android-icon-192x192.png'],
    ['^ (radio )?357 ', 'https://radio357.pl/wp-content/uploads/2022/04/c5399c0d-1b8e-43d5-b23b-e5cef1857856.png'],
    [' rmf ?24 ', 'https://www.rmf24.pl/i/2022/favicon/apple-icon-120x120.png'],
    [' rmf ?maxx* ', 'https://www.rmfmaxx.pl/assets-22/images/favicons/apple-touch-icon.png'],
    [' rmf fm |^ (radio )?rmf $', 'https://www.rmf.fm/assets/images/favicon/apple-icon-120x120.png?3'],
    [' rmf ', 'https://www.rmfon.pl/assets/images/favicon/apple-touch-icon.png'],
    [' radio zet |^ zet ', 'https://gfx.radiozet.pl/extension/radiozet/design/standard/images/favicon/apple-touch-icon.png'],
    [' vox fm | radio vox ', 'https://www.voxfm.pl/apple-touch-icon.png'],
    [' eska rock ', 'https://cdn.radios.smcloud.net/t/radios/ESKA_ROCK500_rp-ew5e-TH25-89A9_500x500.jpg'],
    [' eska ?2 ', 'https://player2.eska.pl/apple-touch-icon.png'],
    [' eska ', 'https://www.eska.pl/apple-touch-icon.png'],
    [' tok ?fm ', 'https://static.tokfm.pl/prodstatic360/img/logo_tokfm_fb.png'],
    [' (polskie radio|pr|radio) (program )?(trojka|3|iii) ', 'https://static2.mytuner.mobi/media/tvos_radios/260/polskie-radio-program-iii-pr3-trojka.00c2edf5.png'],
    [' polskie radio ($|program |[1-4] |24 |jedynka |dwojka |czworka |chopin |kierowcow )| polskiego radia |^ (radio |pr )?(jedynka|dwojka|czworka|kierowcow) ', 'https://www.polskieradio.pl/favicon.ico'],
    [' radio maryja ', 'https://www.radiomaryja.pl/wp-content/uploads/2021/08/radio-logo.jpg'],
    [' radio plus ', 'https://www.radioplus.pl/apple-touch-icon.png'],
    ['^ rock radio ', 'https://covers.tuba.pl/tuba3/_js/player_2020/assets/img/brands/rr/logo-rr.svg'],
    ['^ radio gdansk ', 'https://radiogdansk.pl/wp-content/uploads/2020/12/radio-gdansk-logo.svg'],
    [' disco party ', 'https://discoparty.pl/wp-content/uploads/2023/01/cropped-logotyp-180x180.png'],
    ['^ (radio )?italo4you ', 'https://cdn-radiotime-logos.tunein.com/s98663q.png'],
  ].map(([re, u]) => [new RegExp(re), u]);
  function brandLogo(s) { if (s.cc && s.cc !== 'PL') return ''; const n = fold(s.name); for (const [re, u] of BRANDS) if (re.test(n)) return u; return ''; }
  /* Strony, których ikona nie jest logo stacji: portale, spisy stacji i firmy od nadawania. */
  const NOT_HOME = /(^|\.)(facebook|google|youtube|youtu|twitch|instagram|twitter|x|tiktok|t|discord|linktr|tunein|radio-polska|onlineradiobox|mytuner|mytuner-radio|zeno|streema|radio|radio-browser|wordpress|blogspot|wixsite|weebly|github|radiojar|caster|shoutcast|icecast|slotex|nadaje|radionomy|laut|live365|supernova|supernowa)\.[a-z.]{2,7}$/i;
  /* Skąd wziąć logo, po kolei: [adres, najmniejsza szerokość]. */
  function logos(s, https) {
    const out = [], add = (u, w) => { if (/^https?:\/\//i.test(u || '') && !(https && !/^https:/i.test(u)) && !out.some((x) => x[0] === u)) out.push([u, w]); };
    add(s.logo, 8); add(brandLogo(s), 8);
    try { const h = new URL(s.home); if (h.port === '' && !NOT_HOME.test(h.hostname)) { const o = 'https://' + h.hostname; add(o + '/apple-touch-icon.png', 32); add(o + '/favicon.ico', 32); } } catch (e) { /* bez strony */ }
    return out;
  }

  /* Region w kraju bez własnej listy: nazwa z katalogu */
  const regionOf = (name) => ({ key: name, states: [name], names: [name], mine: [fold(name).trim()], others: [] });

  /* Okładka płyty do „wykonawca - tytuł” z otwartej bazy MusicBrainz (na Androidzie to samo robi Covers.kt). */
  function song(t) {
    const s = clean(clean(t).replace(/\s*[[(][^\])]*[\])]/g, ' ')), i = s.indexOf(' - '); if (i < 1 || s.length > 160) return null;
    const artist = s.slice(0, i).trim(), title = s.slice(i + 3).trim(); return artist.length < 2 || title.length < 2 ? null : { artist, title };
  }
  /* Czy z opisu stacji wynika, że leci piosenka: „wykonawca - tytuł”, a nie reklama, serwis, adres strony ani nazwa stacji. To samo w SongTitles.kt; wspólne przykłady: tests/piosenki.txt */
  const AD = /^(?:reklam.*|reclame.*|adverti.*|adverts?|werbung.*|werbe.*|publicite.*|publicidad.*|pubblicita.*|anuncios?|реклам.*|广告.*)$/u;
  const TALK = /^(?:ads?|spoty?|spot reklamowy|promo|jingle|jingiel|news|wiadomosci|serwis|serwis informacyjny|fakty|nachrichten|verkehr|wetter|weather|traffic|pogoda|noticias|notizie|zpravy|spravy|новини|новости|live|na zywo|audycja)$/u;
  function isSong(t, station) {
    const s = song(t); if (!s || /https?:|www\.|[a-z0-9-]+\.(?:pl|com|fm|net|eu|de|org|cz|sk)(?![a-z])/i.test(t)) return false;
    const all = fold(t).trim(), parts = [s.artist, s.title].map((x) => fold(x).trim()), name = tight(station || '');
    if (!parts[0] || !parts[1] || !/[^\d ]/.test(all) || all.split(' ').some((w) => AD.test(w)) || parts.some((x) => TALK.test(x))) return false;
    const p = parts.map((x) => x.replace(/ /g, '')); return !name || !(p[0] === name || p[1] === name || name.length > 3 && p[0].includes(name));
  }
  /* Stacje do ucieczki od reklam: ulubione bez granej, od następnej po tej, na którą uciekliśmy ostatnio */
  function dodgeList(favs, now, last) { const i = favs.findIndex((x) => x.id === last); return favs.slice(i + 1).concat(favs.slice(0, i + 1)).filter((x) => x.id !== now && !x.gone && !x.hls).slice(0, 24); }
  /* Pierwsza stacja, która odpowie piosenką; naraz pytamy cztery */
  function firstSong(list, peek, ms) {
    return new Promise((done) => {
      let at = 0, busy = 0, over = false; const end = (s) => { if (!over) { over = true; clearTimeout(t); done(s); } }, t = setTimeout(() => end(null), ms);
      const next = () => { while (!over && busy < 4 && at < list.length) { const s = list[at++]; busy++; Promise.resolve().then(() => peek(s)).then((x) => isSong(x, s.name), () => false).then((ok) => { busy--; if (ok) end(s); else next(); }); } if (!busy && at >= list.length) end(null); };
      next();
    });
  }
  /* Statystyki słuchania: {d: {'2027-01-31': {id stacji: sekundy}}, n: {id: [nazwa, logo]}}; trzymamy rok. Ten sam zapis w Stats.kt. */
  const dayShift = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  function statAdd(o, day, s, sec) {
    const d = Object.assign({}, o && o.d), n = Object.assign({}, o && o.n); if (!(sec > 0) || !s || !s.id) return { d, n };
    d[day] = Object.assign({}, d[day]); d[day][s.id] = (d[day][s.id] || 0) + Math.round(sec); n[s.id] = [s.name, s.logo || ''];
    const from = dayShift(day, -365); Object.keys(d).forEach((k) => { if (k < from) delete d[k]; });
    const used = new Set([].concat(...Object.values(d).map(Object.keys))); Object.keys(n).forEach((k) => { if (!used.has(k)) delete n[k]; });
    return { d, n };
  }
  /* Podsumowanie ostatnich [days] dni: razem, stacje od najdłużej słuchanej i słupki (dni, a dla roku miesiące) */
  function statSum(o, today, days) {
    const d = (o && o.d) || {}, n = (o && o.n) || {}, by = {}, bars = []; let sec = 0;
    if (days > 31) { const y = +today.slice(0, 4), m = +today.slice(5, 7); for (let i = 11; i >= 0; i--) { const t = new Date(Date.UTC(y, m - 1 - i, 1)).toISOString().slice(0, 10); bars.push({ from: t, sec: 0 }); } } else for (let i = days - 1; i >= 0; i--) bars.push({ from: dayShift(today, -i), sec: 0 });
    Object.keys(d).forEach((k) => { if (k < bars[0].from || k > today) return; let s = 0; Object.keys(d[k]).forEach((id) => { const v = +d[k][id] || 0; by[id] = (by[id] || 0) + v; s += v; }); sec += s; bars[bars.findIndex((b, i) => k >= b.from && (!bars[i + 1] || k < bars[i + 1].from))].sec += s; });
    return { sec, bars, any: Object.keys(d).length > 0, list: Object.keys(by).map((id) => ({ id, name: (n[id] && n[id][0]) || '?', logo: (n[id] && n[id][1]) || '', sec: by[id] })).sort((a, b) => b.sec - a.sec) };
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
    { id: 'p-meteor', name: 'Radio Meteor UAM', url: 'http://icecast.meteor.amu.edu.pl:8000/meteor.mp3', logo: '', home: 'https://meteor.amu.edu.pl/', cc: 'PL', country: 'Poland', state: 'Wielkopolskie', tags: ['student', 'alternative'], codec: 'MP3', br: 128, clicks: 0, lat: 0, lng: 0, hls: false, ok: true, custom: true },
    { id: 'p-slonsky', name: 'Slonsky Radio', url: 'https://h2866159.stratoserver.net:8443/', logo: 'https://slonskyradio.eu/wp-content/uploads/2023/05/SlonskyRadio-logoA.png', home: 'https://slonskyradio.eu/', cc: 'PL', country: 'Poland', state: 'Śląskie', tags: ['schlager', 'śląskie'], codec: 'MP3', br: 128, clicks: 0, lat: 0, lng: 0, hls: false, ok: true, custom: true }];
  function withExtra(list, o) {
    const flat = (s) => clean(s).toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''), q = flat(o.q || '');
    // ta sama stacja z katalogu: ten sam kraj i nazwa („Radio 90 FM” z Izraela to inna stacja)
    const add = EXTRA.filter((e) => (q ? q.length >= 3 && flat(e.name).includes(q) && (!o.cc || e.cc === o.cc) : e.cc === o.cc) && !list.some((s) => (!s.cc || s.cc === e.cc) && flat(s.name).includes(flat(e.name))));
    const top = (e) => q && flat(e.name).startsWith(q); // szukana wprost: na początku wyników, a nie za stacjami z całego świata
    if (add.filter(top).length > 5) return list.concat(add); // cała sieć („radio eska”): najpierw główna stacja z katalogu
    return add.filter(top).concat(list, add.filter((e) => !top(e)));
  }

  /* Położenie na mapie. Większość stacji w katalogu nie ma współrzędnych, ale ma miasto w nazwie, regionie albo adresie strony („Eska Poznań”, eska.pl/poznan):
     wtedy leży w tym mieście (miasta.js), a polska stacja ze znanym województwem w jego stolicy. Bez żadnej wskazówki nie zgadujemy. */
const ALIAS = { PL: 'warsaw=Warszawa,trojmiasto=Gdańsk', DE: 'munich=München,nuremberg=Nürnberg,hanover=Hannover,cologne=Köln,frankfurt=Frankfurt am Main', AT: 'vienna=Wien', CZ: 'prague=Praha', IT: 'rome=Roma,milan=Milano,naples=Napoli,turin=Torino,florence=Firenze,venice=Venezia,genoa=Genova', PT: 'lisbon=Lisboa', ES: 'seville=Sevilla', DK: 'copenhagen=København', BE: 'brussels=Bruxelles,brussel=Bruxelles,antwerp=Antwerpen,ghent=Gent', NL: 'the hague=Den Haag', RO: 'bucharest=București', RS: 'belgrade=Beograd', SE: 'gothenburg=Göteborg', GR: 'αθηνα=Athens,athina=Athens', RU: 'москва=Moscow,moskva=Moscow,санкт петербург=Saint Petersburg,екатеринбург=Yekaterinburg,новосибирск=Novosibirsk,казань=Kazan', UA: 'київ=Kyiv,киев=Kyiv,kiev=Kyiv,львів=Lviv,харків=Kharkiv,одеса=Odessa,odesa=Odessa', CH: 'geneva=Genève', MX: 'cdmx=Mexico City,ciudad de mexico=Mexico City', US: 'nyc=New York City,new york=New York City,washington dc=Washington' };
  /* miasta, których nazwy są też zwykłymi słowami w nazwach stacji */
  const COMMON = new Set('radio|nowe|nowa|nowy|dobra|dobre|most|police|best|love|mobile|orange|paradise|hope|star|central|union|energy|reading|bath|sale|bar|nova|victoria|independence|liberty|surprise|enterprise|concord|aurora|melody|classic|hits|gold|international|national|city|music|live|rock|jazz|dance|club|euro|europa|maria|media|world|global|sport|sports|alternative|american|santa|san|college|university|country|folk|opera|campus|zone|power|magic|kiss|virgin|heart|smooth|capital|metro|planet|channel|power|fresno fm|hit|max|sun|moon|eden|normal|gospel|christian|salem|zion|bethel|jordan|rio|plus|zet|melo|wave|sea|beach|river|valley|lake|park|hill|spring|summer|winter|gold coast|temple|mission|bell|cross|marl|unna|male|same|nice fm|chill|deep|house|trance|lounge|mix|top|one|first|unity|pioneer|garden|centro|colon|bravo|alba|progreso|libertad|esperanza|america|estrella|la union|nacional|universal|juventud'.split('|'));
  const MIDDLE = { PL: [51.92, 19.15] }; // środek kraju wpisany zamiast położenia
  const CAPITAL = { 'Dolnośląskie': 'Wrocław', 'Kujawsko-pomorskie': 'Bydgoszcz', 'Lubelskie': 'Lublin', 'Lubuskie': 'Zielona Góra', 'Łódzkie': 'Łódź', 'Małopolskie': 'Kraków', 'Mazowieckie': 'Warszawa', 'Opolskie': 'Opole', 'Podkarpackie': 'Rzeszów', 'Podlaskie': 'Białystok', 'Pomorskie': 'Gdańsk', 'Śląskie': 'Katowice', 'Świętokrzyskie': 'Kielce', 'Warmińsko-mazurskie': 'Olsztyn', 'Wielkopolskie': 'Poznań', 'Zachodniopomorskie': 'Szczecin' };
  const cityMaps = new Map(), plain = (s) => clean(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/gi, 'l').replace(/ß/g, 'ss').replace(/ø/gi, 'o').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  function cities(cc) { // nazwa bez znaków -> [szerokość, długość, nazwa]
    let m = cityMaps.get(cc); if (m) return m; m = new Map(); const src = (typeof self !== 'undefined' && self.PakerMiasta) || (typeof globalThis !== 'undefined' && globalThis.PakerMiasta) || {}, by = new Map();
    for (const x of (src[cc] || '').split(';')) { const [n, a, o] = x.split('|'); if (!o) continue; const c = [a / 100, o / 100, n], k = plain(n); by.set(n, c); if (k.length > 3 && !COMMON.has(k) && !m.has(k)) m.set(k, c); }
    for (const x of (ALIAS[cc] || '').split(',')) { const [k, n] = x.split('='); if (by.has(n)) m.set(plain(k), by.get(n)); }
    m.by = by; cityMaps.set(cc, m); return m;
  }
  function cityIn(text, m) { // najdłuższa nazwa miasta w tekście
    const w = plain(text).split(' '); for (let n = Math.min(4, w.length); n; n--) for (let i = 0; i + n <= w.length; i++) { const c = m.get(w.slice(i, i + n).join(' ')); if (c) return c; } return null;
  }
  function place(s) { // [szerokość, długość, miasto albo ''] albo null
    const mid = MIDDLE[s.cc]; if ((s.lat || s.lng) && !(mid && Math.abs(s.lat - mid[0]) < .02 && Math.abs(s.lng - mid[1]) < .02)) return [s.lat, s.lng, ''];
    const m = cities(s.cc); if (!m.size) return null; let path = ''; try { path = decodeURIComponent(new URL(s.home).pathname).replace(/[-_/.]+/g, ' '); } catch (e) { /* bez strony */ }
    const c = cityIn(s.name, m) || cityIn(s.state || '', m) || cityIn(path, m) || cityIn((s.tags || []).join(' , '), m); if (c) return c;
    if (s.cc === 'PL') { const r = REGIONS.PL.find((x) => regionRank(s, x) === 0); if (r) return m.by.get(CAPITAL[r.key]) || null; }
    return null;
  }
  /* Kraje widoczne na mapie, od najbliższego środka: tyle ich stacji dociągamy */
  function countriesIn(b, n) { // b: [południe, zachód, północ, wschód]
    const src = (typeof self !== 'undefined' && self.PakerMiasta) || {}, la = (b[0] + b[2]) / 2, lo = (b[1] + b[3]) / 2, out = [];
    for (const cc in src) { let low = Infinity; for (const c of cities(cc).by.values()) if (c[0] > b[0] && c[0] < b[2] && c[1] > b[1] && c[1] < b[3]) low = Math.min(low, Math.hypot(c[0] - la, (c[1] - lo) * Math.cos(la / 57.3))); if (low < Infinity) out.push([low, cc]); }
    return out.sort((x, y) => x[0] - y[0]).slice(0, n).map((x) => x[1]);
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

  /* Gatunek stacji do propozycji folderu w Ulubionych. Od najdokładniejszych do ogólnych; nazwa stacji liczy się bardziej niż tagi katalogu. */
  const GENRES = [
    ['religia', /relig|christ(?!mas)|chrze[sś]cija|cathol|katol|gospel|worship|maryja|kirche|islam|quran|koran|bible/],
    ['dzieci', /\b(kids?|children|dzieci\w*|kinder\w*|bajki|bajka|enfants|bambini|infantil)\b/],
    ['sport', /\bsports?\b|football|soccer|deporte|fu[sß]ball/],
    ['discopolo', /disco ?polo|vox ?fm/],
    ['info', /\b(news\w*|talk\w*|informac\w*|information\w*|info|publicyst\w*|nachrichten|noticias|notizie|actualit\w*|wiadomo\w*|current affairs|speech|business|rmf ?24|tok ?fm|polskie radio 24)\b/],
    ['klasyka', /\bclassical\b|\bclassic music\b|klassik|klasyczn|muzyka powa|\bopera\b|baroque|symphon|classique|clasica|rmf classic|\bchopin\b/],
    ['jazz', /\bjazz|\bblues\b|\bswing\b|bossa/],
    ['hiphop', /hip ?hop|\brap\b|\br ?n ?b\b|\br ?& ?b\b|\btrap\b|urban/],
    ['reggae', /reggae|\bska\b|\bdub\b|dancehall/],
    ['latino', /latin|salsa|bachata|reggaeton|cumbia|merengue/],
    ['folk', /\bfolk\b|country|ludow|biesiad|schlager|szlagier|\bvolks/],
    ['rock', /rock\b|rock ?fm|metal\b|\bpunk\b|grunge|alternativ|\bindie\b/],
    ['dance', /\bdance\b|electro|elektro|techno|\btrance\b|\bhouse\b|\bedm\b|\bclub\b|drum and bass|\bdnb\b|\brmf maxx/],
    ['spokojna', /chill|lounge|ambient|relax|\beasy listening\b|smooth|medita|\bslow\b/],
    ['dawne', /oldies|\b(50|60|70|80|90)( ?s| ?er|'s)?\b|z[lł]ote ?prze|retro|classic hits|gold\b/],
    ['pop', /\bpop\b|\bhits?\b|top ?40|przeboje|adult contemporary|charts?\b|\brmf fm\b|\bradio zet\b|\beska\b/],
  ];
  const plainG = (s) => clean(s).toLowerCase().replace(/[-_/]+/g, ' ');
  function genre(s) {
    if (!s) return '';
    const name = plainG(s.name), hit = GENRES.find((g) => g[0] !== 'pop' && g[0] !== 'info' && g[1].test(name));
    if (hit) return hit[0];
    let best = '', top = 0; const tags = (s.tags || []).map(plainG);
    GENRES.forEach((g) => { let n = 0; tags.forEach((t) => { if (g[1].test(t)) n++; }); if (n > top) { top = n; best = g[0]; } });
    if (best) return best;
    const last = GENRES.find((g) => g[1].test(name)); return last ? last[0] : '';
  }

  /* Foldery Ulubionych: { list: [{ id, n (nazwa), g (gatunek) }], of: { id stacji: id folderu } }. Dane z kopii i z synchronizacji bywają cudze, więc zawsze przechodzą przez to sito. */
  function folders(o) {
    const list = [], of = {}, ids = new Set();
    (o && Array.isArray(o.list) ? o.list : []).forEach((d) => {
      const id = clean(d && d.id).slice(0, 40), n = clean(d && d.n).slice(0, 40);
      if (id && n && !ids.has(id) && list.length < 60) { ids.add(id); list.push({ id, n, g: clean(d.g).slice(0, 20) }); }
    });
    const src = o && o.of && typeof o.of === 'object' ? o.of : {};
    Object.keys(src).forEach((k) => { if (k !== '__proto__' && typeof src[k] === 'string' && ids.has(src[k])) of[k] = src[k]; });
    return { list, of };
  }
  /* Połączenie dwóch zestawów folderów; przy sporze wygrywa pierwszy. */
  function joinFolders(a, b) { const x = folders(a), y = folders(b); return folders({ list: x.list.concat(y.list), of: Object.assign({}, y.of, x.of) }); }

  /* Porównanie wersji 1.2.3 */
  function newer(a, b) {
    const pa = String(a).replace(/^v/, '').split('.').map((x) => +x || 0), pb = String(b).replace(/^v/, '').split('.').map((x) => +x || 0);
    for (let i = 0; i < 3; i++) { if ((pa[i] || 0) > (pb[i] || 0)) return true; if ((pa[i] || 0) < (pb[i] || 0)) return false; }
    return false;
  }

  return { logos, brandLogo, streamUrl, httpEnabled, SERVERS, LANG_CC, defaultCountry, station, stations, isHttps, query, spellings, spoken, REGIONS, regionRank, byRegion, regionOf, song, isSong, dodgeList, firstSong, statAdd, statSum, coverQuery, coverPick, withExtra, place, countriesIn, icyTitle, tidyTitle, icecastTitle, newer, GENRES: GENRES.map((g) => g[0]), genre, folders, joinFolders };
});
