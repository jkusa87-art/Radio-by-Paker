/* Radio by Paker — interfejs (komputer: Electron, Android: WebView + odtwarzacz w tle, przeglądarka)
   GPL-3.0, (C) 2026 PakerSoft (pakersoft.com) */
(function () {
  'use strict';
  const C = window.PakerRadio, I = window.PakerI18n;
  const A = window.PakerAndroid || null, D = window.paker || null;
  const TV = window.PakerTvApp || null; // program na telewizor Samsung albo LG (tv/)
  const android = !!A, desktop = !!D, web = !android && !desktop && !TV;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {
    get(k, d) { try { const v = localStorage.getItem('paker-radio-' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('paker-radio-' + k, JSON.stringify(v)); } catch (e) { /* brak miejsca */ } if (k === 'favs' || k === 'recent' || k === 'line') { if (A && A.lists) { try { A.lists(k, JSON.stringify(v.slice(0, 300).map((x) => ({ id: x.id, name: x.name, url: x.url, logo: x.logo || '', cc: x.cc || '' })))); } catch (e) { /* ignoruj */ } } if (store.onChange && k !== 'line') store.onChange(); } if (k === 'dirs') { if (A && A.lists) { try { A.lists(k, JSON.stringify(v)); } catch (e) { /* ignoruj */ } } if (store.onChange) store.onChange(); } },
  };
  const VERSION = (D && D.version && D.version()) || (A && A.version && A.version()) || (TV && TV.version) || '1.9.26';
  const REPO = 'jkusa87-art/Radio-by-Paker';
  const SITE = 'https://jkusa87-art.github.io/';
  if (android) document.documentElement.classList.add('and');
  if (web) document.documentElement.classList.add('web');

  /* ====================== język ====================== */
  const sysLangs = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || 'en'];
  const LANG = I.pick((function () { try { return localStorage.getItem('paker-lang') || ''; } catch (e) { return ''; } })(), sysLangs);
  const T = I.translator(LANG);
  const NAME = I.APP_NAMES[LANG] || I.APP_NAMES.en;
  document.documentElement.lang = LANG;
  document.title = NAME;
  if (A && A.setLang) A.setLang(LANG);
  if (D && D.setLang) D.setLang(LANG);
  let regionName = (cc) => cc;
  try { const dn = new Intl.DisplayNames([LANG], { type: 'region' }); regionName = (cc) => { try { return dn.of(cc) || cc; } catch (e) { return cc; } }; } catch (e) { /* stara przeglądarka */ }
  const num = new Intl.NumberFormat(LANG);

  /* ====================== stan ====================== */
  let cc = store.get('cc', '') || C.defaultCountry(sysLangs, LANG);
  let favs = store.get('favs', []); // [stacja]
  let recent = store.get('recent', []); // [stacja], najnowsze pierwsze
  let dirs = C.folders(store.get('dirs', null)); // foldery w Ulubionych
  let dir = store.get('dir', ''); // otwarty folder: '' lista folderów (a bez folderów wszystkie stacje), '*' wszystkie, '-' stacje bez folderu
  let volume = store.get('volume', 0.8);
  let size = store.get('size', 1); setSize(size);
  let lay = 1; setLay(store.get('lay', 1));
  let view = store.get('view', '') || (favs.length ? 'fav' : 'country');
  let tag = '', reorder = false;
  let q = '';
  let page = 0;
  let items = []; // stacje bieżącego widoku
  let more = false; // katalog ma jeszcze stacje dla tego widoku
  let loading = false, failed = false, stale = false;
  let cur = store.get('current', null); // ostatnio odtwarzana stacja
  let playing = false, buffering = false, nowTitle = '', titleAt = 0;
  const favSet = () => new Set(favs.map((s) => s.id));
  const saveFavs = () => store.set('favs', favs);
  const saveDirs = () => store.set('dirs', dirs);
  const inDir = (d) => (d === '' || d === '*' ? favs : favs.filter((s) => (dirs.of[s.id] || '-') === d));
  /* Stacje do pokazania w Ulubionych: z otwartego folderu, a gdy go już nie ma – wszystkie. */
  function favItems() {
    if (dir && !(dir === '*' ? dirs.list.length : dir === '-' ? dirs.list.length && inDir('-').length : dirs.list.some((d) => d.id === dir))) openDir('');
    return inDir(dir).slice();
  }
  function openDir(d) { dir = d; store.set('dir', d); }
  /* Ulubione z folderami otwierają się na samej liście folderów. */
  const onDirs = () => view === 'fav' && dir === '' && !!favs.length && !!dirs.list.length;
  const dirTiles = () => dirs.list.map((d) => ({ id: d.id, n: d.n })).concat(inDir('-').length ? { id: '-', n: T('Bez folderu') } : [], { id: '*', n: T('Wszystkie') });
  /* Stacje włączone w samochodzie (Android Auto), gdy program nie był otwarty, też trafiają do ostatnio słuchanych. */
  const full = (s) => Object.assign({ logo: '', home: '', cc: '', country: '', tags: [], codec: '', br: 0, clicks: 0 }, s); // samochód zna tylko nazwę i adres stacji
  function carPlayed() {
    let l = []; try { l = JSON.parse((A && A.carPlayed && A.carPlayed()) || '[]'); } catch (e) { /* brak */ }
    for (const s of l) if (s && s.id && s.url) recent = [recent.find((x) => x.id === s.id) || favs.find((x) => x.id === s.id) || full(s)].concat(recent.filter((x) => x.id !== s.id)).slice(0, 12);
  }
  carPlayed();
  store.set('dirs', dirs); store.set('favs', favs); store.set('recent', recent);
  /* Region w wybranym kraju: jego stacje są pierwsze, a wersje dla innych regionów ostatnie. */
  let reg = store.get('region', null); if (reg && (reg.cc !== cc || !Array.isArray(reg.mine))) reg = null;
  if (reg && C.REGIONS[cc]) { const r = C.REGIONS[cc].find((x) => x.key === reg.key); reg = r ? Object.assign({ cc }, r) : null; }
  const tellRegion = () => { if (A && A.region) A.region(reg ? JSON.stringify(reg) : ''); };
  if (A && A.country) A.country(cc);
  tellRegion();

  /* ====================== katalog (Radio Browser) ====================== */
  let server = store.get('server', '');
  if (!C.SERVERS.includes(server)) server = '';
  async function api(path, timeout) {
    const list = [server].concat(C.SERVERS).filter((v, i, a) => v && a.indexOf(v) === i);
    let err;
    for (const h of list) {
      const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), timeout || 12000);
      try {
        const r = await fetch('https://' + h + path, { signal: ctl.signal, cache: 'no-store', credentials: 'omit' });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const j = await r.json(); clearTimeout(tm);
        if (h !== server) { server = h; store.set('server', h); }
        return j;
      } catch (e) { clearTimeout(tm); err = e; }
    }
    throw err || new Error('offline');
  }
  /* Pamięć podręczna: od razu pokazuje ostatnie dane, a w tle pobiera świeże (stacje same się aktualizują). */
  const memo = new Map();
  function cacheGet(k) { if (memo.has(k)) return memo.get(k); const v = store.get('c:' + k, null); if (v) memo.set(k, v); return v; }
  function cachePut(k, data) {
    const v = { at: Date.now(), data }; memo.set(k, v);
    try { localStorage.setItem('paker-radio-c:' + k, JSON.stringify(v)); }
    catch (e) { /* brak miejsca: czyścimy starą pamięć stacji */ for (const key of Object.keys(localStorage)) if (key.startsWith('paker-radio-c:')) localStorage.removeItem(key); }
  }
  const FRESH = 60 * 60 * 1000; // godzina

  /* ====================== widoki ====================== */
  let flt = store.get('flt', { lang: '', br: 0 });
  const fk = () => '|' + flt.lang + flt.br;
  /* Wyszukiwanie trzyma się zakładki wybranej u góry: kraj albo cały świat */
  let scope = store.get('scope', store.get('view', 'country') === 'world' ? 'world' : 'country');
  const inCountry = () => scope !== 'world';
  function setScope(v) { scope = v === 'world' ? 'world' : 'country'; store.set('scope', scope); }
  function viewKey() { return (view === 'search' ? 's:' + (inCountry() ? cc : '') + ':' + q.toLowerCase() + ':' + tag : view === 'world' ? 'w:' + tag : 'c:' + cc + (reg ? '/' + reg.key : '') + ':' + tag) + fk(); }
  const tagLabel = (t) => String(t || '').split('|')[0];
  function viewQuery(offset, t, name) {
    const o = { offset, limit: 300, tag: t === undefined ? tag : t, https: web, lang: flt.lang, br: flt.br };
    if (view === 'country') o.cc = cc;
    if (view === 'search') { o.name = name || q; o.limit = 200; if (inCountry()) o.cc = cc; }
    return C.query(o);
  }
  /* Pobranie stacji dla widoku: warianty gatunku (np. hiphop | hip-hop | hip hop) łączone, a w wyszukiwaniu dochodzą stacje z pasującym gatunkiem */
  async function fetchView(offset) {
    if (tag.includes('|')) {
      const parts = await Promise.all(tag.split('|').map((t) => api(viewQuery(offset, t)).catch(() => [])));
      return C.stations([].concat(...parts)).sort((a, b) => b.clicks - a.clicks);
    }
    if (view === 'search' && !tag && !offset && q.length >= 3) {
      const [b, ...a] = await Promise.all([api(C.query({ limit: 150, https: web, lang: flt.lang, br: flt.br, tag: q, loose: true, cc: inCountry() ? cc : '' })).catch(() => []), ...C.spellings(q).map((name, i) => { const r = api(viewQuery(0, undefined, name)); return i ? r.catch(() => []) : r; })]);
      return C.withExtra(C.stations([].concat(...a, b)), { q, cc: inCountry() ? cc : '' });
    }
    const r = view === 'country' ? reg : null, near = { cc, tag, https: web, lang: flt.lang, br: flt.br, limit: 100 };
    const [main, ...local] = await Promise.all([api(viewQuery(offset))].concat(r && !offset ? r.states.map((state) => Object.assign({ state }, near)).concat(r.names.map((name) => Object.assign({ name }, near))).map((o) => api(C.query(o)).catch(() => [])) : []));
    let list = C.stations(main);
    if (view === 'country' && !tag && !offset && !flt.lang && !flt.br) list = C.withExtra(list, { cc });
    if (!r) return list;
    const ids = new Set(list.map((s) => s.id)); // stacje regionu spoza pierwszej strony katalogu (x: nie liczą się do dalszych stron)
    for (const s of C.stations([].concat(...local))) if (!ids.has(s.id) && C.regionRank(s, r) === 0) list.push(Object.assign(s, { x: 1 }));
    return C.byRegion(offset ? list : list.sort((a, b) => b.clicks - a.clicks), r);
  }
  const playable = (list) => (web ? list.filter(C.isHttps) : list);
  let loadSeq = 0;
  async function load(force) {
    const seq = ++loadSeq; loading = false; stale = false;
    if (view === 'map') { items = []; more = false; failed = false; loading = false; render(); return; }
    if (view === 'fav') { items = favItems(); more = false; failed = false; loading = false; render(); return; }
    const key = viewKey();
    const c = cacheGet(key);
    if (c) { stale = Date.now() - c.at >= FRESH; items = playable(c.data); more = !tag.includes('|') && c.data.length >= 200; failed = false; render(); }
    if (c && !force && Date.now() - c.at < FRESH) return;
    if (!c) { items = []; loading = true; failed = false; render(); }
    try {
      const data = await fetchView(0);
      if (seq !== loadSeq) return;
      cachePut(key, data); stale = false;
      items = playable(data); more = !tag.includes('|') && data.length >= (view === 'search' ? 200 : 300);
      loading = false; failed = false; render();
    } catch (e) {
      if (seq !== loadSeq) return;
      loading = false; if (!c) failed = true; else stale = true; render();
    }
  }
  async function loadMore() {
    if (!more || loading || view === 'fav') return;
    loading = true; const seq = loadSeq; const key = viewKey();
    try {
      const c = cacheGet(key); const have = c ? c.data : [];
      const data = await fetchView(have.filter((s) => !s.custom && !s.x).length);
      if (seq !== loadSeq) return;
      const ids = new Set(have.map((s) => s.id));
      const all = have.concat(data.filter((s) => !ids.has(s.id)));
      cachePut(key, all); items = playable(all); more = data.length >= 300;
    } catch (e) { /* spróbujemy przy następnej stronie */ }
    loading = false; render();
  }
  function setView(v) {
    if (v !== 'search') { q = ''; const si = $('#q'); if (si) si.value = ''; const sx = $('#qx'); if (sx) sx.hidden = true; }
    view = v; page = 0; if (v !== 'search') store.set('view', v);
    if (v === 'country' || v === 'world') setScope(v);
    load(false);
  }

  /* Ulubione i ostatnio słuchane same się odświeżają: nowy adres strumienia, logo, nazwa. */
  async function refreshSaved() {
    const own = (s) => s.custom;
    const ids = [...new Set(favs.concat(recent).filter((s) => !own(s)).map((s) => s.id))];
    if (!ids.length) return;
    const fresh = new Map();
    try {
      for (let i = 0; i < ids.length; i += 80) {
        const part = C.stations(await api('/json/stations/byuuid?uuids=' + ids.slice(i, i + 80).join(',')));
        for (const s of part) fresh.set(s.id, s);
      }
    } catch (e) { return; }
    const upd = (s) => { if (s.custom) return s; const f = fresh.get(s.id); return f ? f : Object.assign({}, s, { gone: true }); };
    favs = favs.map(upd); saveFavs();
    recent = recent.map(upd).filter((s) => !s.gone); store.set('recent', recent);
    if (cur && fresh.get(cur.id)) { cur = Object.assign({}, fresh.get(cur.id)); store.set('current', cur); }
    store.set('savedAt', Date.now());
    if (view === 'fav') { items = favItems(); }
    render(); renderPlayer();
  }

  /* ====================== odtwarzacz ====================== */
  let audio = android ? null : new Audio(), ghost = null, ghostT = 0; // „ghost” to poprzednia stacja, która gra, dopóki nowa się nie połączy
  let hls = null, titleTimer = null, retried = false, weak = false, heard = false, tries = 0, sinceLost = 0, againT = 0, stallT = 0, playSeq = 0, titleSeq = 0, active = false;
  let allowHttp = C.httpEnabled(desktop || !!TV, android, store.get('allowHttpStreams', undefined));
  if (A && A.setHttpAllowed) A.setHttpAllowed(allowHttp);
  let sleepGain = 1; // timer snu ścisza radio w ostatniej minucie
  const loud = () => volume * sleepGain;
  function wire(el) {
    const on = (n, f) => el.addEventListener(n, () => { if (el === audio) f(); }); // cichnąca stacja nie steruje programem
    el.preload = 'none';
    if (desktop) el.crossOrigin = 'anonymous';
    el.volume = loud();
    on('playing', () => { okNow(); if (ghost) { fadeGhost(); applySound(); } renderPlayer(); });
    on('waiting', () => { if (heard) { playing = false; weak = true; } buffering = true; renderPlayer(); clearTimeout(stallT); stallT = setTimeout(() => { if (active && heard && buffering) reconnect(); }, 15000); });
    on('ended', () => { if (active && heard) reconnect(); });
    on('pause', () => { if (!audio.ended) { playing = false; buffering = false; renderPlayer(); } });
    on('error', () => onError());
    return el;
  }
  if (audio) wire(audio);
  /* Płynna zmiana stacji (komputer): stara gra dalej, aż nowa się połączy, a potem szybko cichnie. */
  let smooth = store.get('smooth', true);
  function handOver() {
    dropGhost(); if (!desktop || !smooth || !audio || !playing || hls || castTo || tsCan() || !audio.src) return;
    ghost = audio; audio = wire(new Audio()); ghostT = setTimeout(fadeGhost, 10000);
  }
  function fadeGhost() {
    clearTimeout(ghostT); const g = ghost; if (!g) return; const from = g.volume; let n = 0;
    ghostT = setInterval(() => { if (g !== ghost) return; if (++n >= 12) dropGhost(); else g.volume = from * (1 - n / 12); }, 50);
  }
  function dropGhost() { clearTimeout(ghostT); clearInterval(ghostT); const g = ghost; ghost = null; if (!g) return; g.pause(); g.removeAttribute('src'); try { g.load(); } catch (e) { /* ignoruj */ } if (chain) chain.drop(g); }
  /* Słaby zasięg: stacja, która już grała, wraca sama. Na Androidzie robi to usługa odtwarzania, tu komputer i przeglądarka. */
  let lostT = 0;
  /* Android: usługa łączy się sama; po pół minuty ciszy sprawdzamy jeszcze, czy stacja nie zmieniła adresu. */
  function lost() {
    if (lostT || !heard || !cur) return; const seq = playSeq;
    lostT = setTimeout(async () => { lostT = 0; if (seq !== playSeq || !active || !weak || !cur) return; const u = await freshUrl(cur); if (seq !== playSeq || !active || !weak || !cur) return; if (u !== cur.url) { cur.url = u; store.set('current', cur); start(u); } else lost(); }, 30000);
  }
  function okNow() { clearTimeout(lostT); lostT = 0; playing = true; buffering = false; retried = false; weak = false; heard = true; tries = 0; sinceLost = 0; clearTimeout(againT); clearTimeout(stallT); }
  function calm() { clearTimeout(lostT); lostT = 0; weak = false; heard = false; tries = 0; sinceLost = 0; clearTimeout(againT); clearTimeout(stallT); }
  function reconnect() {
    clearTimeout(stallT); clearTimeout(againT); if (!cur || !active) return; if (!sinceLost) sinceLost = Date.now();
    if (Date.now() - sinceLost > 30 * 60000) { stop(); toast(T('Stacja nie odpowiada. Spróbuj innej.')); return; }
    playing = false; buffering = true; weak = true; renderPlayer(); const seq = playSeq;
    againT = setTimeout(() => { if (seq === playSeq && active && cur) { start(cur.url); stallT = setTimeout(() => { if (active && buffering) reconnect(); }, 15000); } }, Math.min(10000, 1000 + 1500 * tries++));
  }
  window.addEventListener('online', () => { if (weak && !android && active) { tries = 0; reconnect(); } });
  function stopAudio() {
    if (hls) { try { hls.destroy(); } catch (e) { /* ignoruj */ } hls = null; }
    if (audio) { audio.pause(); audio.removeAttribute('src'); try { audio.load(); } catch (e) { /* ignoruj */ } }
  }
  /* Aktualny adres strumienia z katalogu (stacje zmieniają adresy) + licznik popularności stacji. */
  async function freshUrl(s) {
    if (s.custom) return s.url;
    try {
      const r = await Promise.race([api('/json/url/' + encodeURIComponent(s.id), 4000), new Promise((res) => setTimeout(() => res(null), 4000))]);
      if (r && r.ok !== false && C.streamUrl(r.url, true)) { if (!/^https:/i.test(s.url) || /^https:/i.test(r.url)) return r.url; }
    } catch (e) { /* używamy zapisanego adresu */ }
    return s.url;
  }
  async function play(s, keep) { // keep: ucieczka od reklam sama zmienia stację
    if (!keep) dodgeOff(); const seq = ++playSeq; active = true; tsSeq++;
    stopTitle(); if (desktop && D.tsStop) D.tsStop();
    if (!android) { handOver(); stopAudio(); } // Android: usługa sama podmienia stację, bez przerwy na „stop” (z kierownicy bywa w tle)
    cur = Object.assign({}, s); store.set('current', cur);
    calm(); nowTitle = ''; playing = false; buffering = true; retried = false;
    recent = [cur].concat(recent.filter((x) => x.id !== cur.id)).slice(0, 12); store.set('recent', recent);
    renderPlayer(); markPlaying();
    if (android) { // od razu znany adres, a aktualny z katalogu dopiero, gdy stacja jeszcze nie gra
      start(cur.url); const u = await freshUrl(cur);
      if (seq === playSeq && active && cur && cur.id === s.id && u !== cur.url) { cur.url = u; store.set('current', cur); if (!heard) start(u); }
      return;
    }
    const url = await freshUrl(cur);
    if (seq !== playSeq || !cur || cur.id !== s.id || !active) return;
    if (url !== cur.url) { cur.url = url; store.set('current', cur); }
    start(url);
  }
  /* Cofanie transmisji (komputer): strumień przechodzi przez lokalny bufor */
  let tsOn = store.get('ts', false), tsSeq = 0, tsBehind = 0, tsPaused = 0;
  const tsCan = () => desktop && D.tsOpen && tsOn && !castTo;
  async function tsSeek(sec) {
    if (!tsCan() || !cur) return;
    const my = ++tsSeq; tsPaused = 0;
    const r = await D.tsBack(sec);
    if (my !== tsSeq || !r) return;
    tsBehind = r.behind; audio.src = r.url; audio.play().catch(() => {});
    if (!$('#dlg').hidden && $('#tsb')) toolsDlg();
  }
  function start(url) {
    active = true; stopTitle();
    const candidate = C.streamUrl(url, !web);
    if (!candidate) { stop(); toast(T('Podaj poprawny adres http lub https.')); return; }
    if (candidate.startsWith('http:') && !allowHttp) {
      stop(); toast(T('Zezwalaj na nieszyfrowane stacje HTTP')); return; // użytkownik sam je wyłączył w ustawieniach
    }
    url = candidate;
    if (desktop && D.streamStart && !D.streamStart(url, allowHttp)) { stop(); return; }
    if (castTo) { castAt = Date.now(); hush(); K.play(castTo.host, url, cur); playing = true; buffering = false; renderPlayer(); markPlaying(); }
    else if (android) { A.play(url, cur.name, logoUrl(cur), JSON.stringify(cur)); A.setVolume(volume); }
    else {
      stopAudio();
      const isHls = cur.hls || /\.m3u8(\?|$)/i.test(url);
      if (isHls && !audio.canPlayType('application/vnd.apple.mpegurl') && window.Hls && window.Hls.isSupported()) {
        hls = new window.Hls({ lowLatencyMode: false, xhrSetup: (xhr, segment) => {
          if (desktop && D.streamRequest && !D.streamRequest(segment)) throw new Error('Rejected stream URL');
          xhr.withCredentials = false;
        } });
        hls.on(window.Hls.Events.ERROR, (e, d) => { if (d && d.fatal) onError(); });
        hls.loadSource(url); hls.attachMedia(audio);
      } else if (tsCan() && !isHls) {
        const my = ++tsSeq; tsBehind = 0; tsPaused = 0;
        D.tsOpen(url).then((r) => { if (my !== tsSeq || !cur) return; audio.src = r && r.url ? r.url : url; audio.play().catch(() => {}); });
      } else audio.src = url;
      if (!(tsCan() && !isHls) || isHls) audio.play().catch(() => { /* błąd przyjdzie przez zdarzenie error */ });
    }
    watchTitle(url);
    mediaSession();
    applySound();
  }
  async function onError() {
    if (!cur || !active) return;
    if (!castTo && heard) { reconnect(); return; }
    const seq = playSeq;
    if (!retried && !cur.custom) {
      retried = true;
      try {
        const id = cur.id, f = C.stations(await api('/json/stations/byuuid?uuids=' + id)).find((x) => x.id === id);
        if (seq === playSeq && active && f && cur && cur.id === id && f.url !== cur.url) { cur = f; store.set('current', cur); start(cur.url); return; }
      } catch (e) { /* brak katalogu */ }
    }
    if (seq !== playSeq || !active) return;
    if (dodge && (android || cur.id === dodge.to)) { dodgeAd(); return; } // stacja, na którą uciekliśmy, nie gra
    stop();
    toast(T('Stacja nie odpowiada. Spróbuj innej.'));
  }
  function stop() {
    dodgeOff(); active = false; playSeq++; calm();
    if (desktop && D.streamStop) D.streamStop();
    tsSeq++; tsPaused = 0; tsBehind = 0; if (desktop && D.tsStop) D.tsStop();
    if (castTo) K.stop(castTo.host);
    dropGhost(); if (android) A.stop(); else stopAudio();
    playing = false; buffering = false; nowTitle = ''; stopTitle(); renderPlayer(); markPlaying();
  }
  function toggle() {
    if (!cur) return;
    if (tsCan() && audio && audio.src && playing && !buffering) { audio.pause(); tsPaused = Date.now(); renderPlayer(); markPlaying(); return; }
    if (tsCan() && tsPaused) { tsSeek(tsBehind + (Date.now() - tsPaused) / 1000); return; } if (playing || buffering) stop(); else play(cur);
  }
  function setVolume(v) {
    volume = Math.max(0, Math.min(1, v)); store.set('volume', volume);
    if (castTo) K.volume(castTo.host, volume);
    if (android) A.setVolume(volume); else if (audio) audio.volume = loud();
  }
  function step(d) {
    const has = (l) => !!cur && l.some((x) => x.id === cur.id);
    if (!has(line)) setLine(view !== 'map' && has(items) ? items : has(favs) || favs.length ? favs : view !== 'map' && items.length ? items : recent);
    const list = line.filter((x) => !x.gone);
    if (!list.length) return;
    const i = cur ? list.findIndex((x) => x.id === cur.id) : -1;
    const s = list[i < 0 ? (d > 0 ? 0 : list.length - 1) : (i + d + list.length) % list.length];
    play(s);
    const at = view === 'map' || onDirs() ? -1 : items.findIndex((x) => x.id === s.id), p = Math.floor(at / perPage); if (at >= 0 && p !== page) { page = p; render(); } // lista na ekranie idzie za stacją
  }
  /* Lista, po której chodzą przyciski „następna” i „poprzednia” (też na kierownicy): ta, z której wybrano stację.
     Osobna kopia, bo „ostatnio słuchane” zmieniają kolejność przy każdej stacji i skakałoby się między dwiema. */
  let line = store.get('line', []);
  function setLine(l, s) {
    const at = s ? l.findIndex((x) => x.id === s.id) : 0, from = Math.max(0, Math.min(at - 150, l.length - 300));
    line = l.slice(from, from + 300); store.set('line', line);
  }

  /* „Teraz gra”: komputer i Android czytają metadane strumienia (ICY), przeglądarka – status serwera Icecast. */
  /* Okładka płyty do granego utworu. Na Androidzie szuka jej usługa odtwarzania (widać ją też w powiadomieniu i w samochodzie). */
  let covers = store.get('covers', true), cover = '', coverT = 0, coverAt = 0; const coverMemo = new Map();
  if (A && A.setCovers) A.setCovers(covers);
  const coverNow = () => (covers && cover && nowTitle ? cover : '');
  function setCover(t, u) { if (!u || t !== nowTitle || !covers) return; const im = new Image(); im.referrerPolicy = 'no-referrer'; im.onload = () => { if (t === nowTitle) { cover = u; renderPlayer(); mediaSession(); } }; im.src = u; }
  function findCover(t) {
    cover = ''; clearTimeout(coverT); if (!t || !covers || android) return;
    if (coverMemo.has(t)) { setCover(t, coverMemo.get(t)); return; }
    const s = C.song(t); if (!s) return;
    coverT = setTimeout(async () => {
      const ask = async (a, b) => { // baza prosi o najwyżej jedno pytanie na sekundę
        const w = coverAt + 1200 - Date.now(); if (w > 0) await new Promise((ok) => setTimeout(ok, w)); if (t !== nowTitle) return []; coverAt = Date.now();
        const r = await fetch(C.coverQuery(a, b), { credentials: 'omit' }); if (!r.ok) throw new Error('HTTP ' + r.status); return C.coverPick(await r.json(), a, b);
      };
      try {
        let l = await ask(s.artist, s.title); if (!l.length) l = await ask(s.title, s.artist); let u = '';
        for (const x of l) { if (await new Promise((ok) => { const im = new Image(); im.referrerPolicy = 'no-referrer'; im.onload = () => ok(true); im.onerror = () => ok(false); im.src = x; })) { u = x; break; } }
        if (t !== nowTitle) return; if (coverMemo.size > 200) coverMemo.clear(); coverMemo.set(t, u); setCover(t, u);
      } catch (e) { /* zostaje logo stacji */ }
    }, 2000);
  }
  function setTitle(t) {
    t = C.tidyTitle(t || '');
    if (cur && t.toLowerCase() === cur.name.toLowerCase()) t = '';
    if (!active && !playing) return;
    if (t) titleAt = Date.now();
    if (t === nowTitle) return;
    nowTitle = t; findCover(t); renderPlayer(); mediaSession();
    if (t && cur) addHistory(cur, t);
  }
  function stopTitle() { titleSeq++; if (titleTimer) clearInterval(titleTimer); titleTimer = null; if (D && D.icyStop) D.icyStop(); }
  async function icecast(url, signal) { const r = await fetch(new URL(url).origin + '/status-json.xsl', { cache: 'no-store', credentials: 'omit', signal }); return C.icecastTitle(await r.json(), url); }
  /* ---------- ucieczka od reklam: inna ulubiona stacja, na której leci piosenka, a po trzech minutach powrót ----------
     Na Androidzie robi to usługa radia (Dodge.kt), żeby działało też przy wygaszonym ekranie i z paska nad mapą. */
  const DODGE_MS = 180000;
  let dodge = null, dodgeBusy = false, dodgeT = 0, dodgeSeq = 0, dodgeLast = ''; // dodge: {from: stacja do powrotu, to: id granej}
  function dodgeOff() { dodgeSeq++; clearTimeout(dodgeT); if (android && (dodge || dodgeBusy) && A.dodgeOff) A.dodgeOff(); dodge = null; dodgeBusy = false; }
  async function peek(s) {
    if (D) return D.icyPeek ? C.tidyTitle(await D.icyPeek(s.url, s.cc || '') || '') : '';
    if (!TV && !/^https:/i.test(s.url)) return '';
    const c = new AbortController(), t = setTimeout(() => c.abort(), 6000); try { return await icecast(s.url, c.signal); } finally { clearTimeout(t); }
  }
  async function dodgeAd() {
    if (android) { A.dodge(); return; }
    if (dodge) { const s = dodge.from; dodgeOff(); play(s); return; }
    if (dodgeBusy || !cur || !active) return;
    const my = ++dodgeSeq, from = cur; dodgeBusy = true; renderPlayer();
    const s = await C.firstSong(C.dodgeList(playable(favs), cur.id, dodgeLast), peek, 12000);
    if (my !== dodgeSeq) return; dodgeBusy = false;
    if (!s) { renderPlayer(); dodgeSay('none'); return; }
    dodge = { from, to: s.id }; dodgeLast = s.id; dodgeT = setTimeout(() => { if (dodge) dodgeAd(); }, DODGE_MS); play(s, true); dodgeSay('go');
  }
  function dodgeSay(m) { if (m === 'none') toast(T('Żadna ulubiona stacja nie podaje teraz piosenki.')); else if (m === 'go' && dodge) toast(T('Za 3 minuty wrócę do {n}.', { n: dodge.from.name })); }
  const canDodge = () => !castTo && (!!dodge || (active || playing) && favs.some((x) => x.id !== cur.id && !x.gone && !x.hls) && (!android || !!A.dodge));
  const dodgeText = () => (dodge ? T('Wróć do {n}', { n: dodge.from.name }) : dodgeBusy ? T('Szukam piosenki…') : T('Ucieknij od reklam'));
  function dodgeState(j) { let o; try { o = JSON.parse(j); } catch (e) { return ''; } dodge = o.back ? { from: { name: o.back }, to: '' } : null; dodgeBusy = !!o.busy; return o.say || ''; }
  function watchTitle(url) {
    if (android) return; // ExoPlayer podaje tytuł sam (onTitle)
    if (D && D.icyWatch) { D.icyWatch(url, cur ? cur.cc : ''); return; }
    let fails = 0, busy = false; const seq = titleSeq;
    const tick = async () => {
      if (fails > 1 || !cur || seq !== titleSeq || busy) return;
      busy = true; const controller = new AbortController(); const timeout = setTimeout(() => controller.abort(), 10000);
      try {
        const t = await icecast(url, controller.signal);
        if (seq !== titleSeq) return;
        if (t) { fails = 0; setTitle(t); } else fails++;
      } catch (e) { fails++; } finally { clearTimeout(timeout); busy = false; }
    };
    tick(); titleTimer = setInterval(tick, 25000);
  }
  if (D && D.onIcy) D.onIcy((t) => { if (active) setTitle(t); });

  setInterval(() => { if (playing && nowTitle && titleAt && Date.now() - titleAt > 90000) renderPlayer(); }, 30000);

  /* zdarzenia z Androida */
  window.Radio = {
    onPlayer(state) {
      if (castTo) { if (state !== 'playing' || Date.now() - castAt < 4000) return; K.stop(castTo.host); castTo = null; } // gra urządzenie; gdy ktoś włączy radio w telefonie lub samochodzie, przesyłanie się kończy
      if (state === 'playing') { active = true; okNow(); }
      else if (state === 'buffering') { if (heard) { weak = true; playing = false; lost(); } buffering = true; }
      else if (state === 'reconnect') { active = true; weak = true; playing = false; buffering = true; lost(); }
      else if (state === 'paused' || state === 'idle' || state === 'ended') { playing = false; buffering = false; }
      else if (state === 'error') { onError(); return; }
      renderPlayer(); markPlaying();
    },
    onTitle(t) { setTitle(t); },
    onSongs() { loadSongs(); renderPlayer(); if ($('#dlg .songs')) songsDlg(); },
    onDodge(j) { const m = dodgeState(j); renderPlayer(); dodgeSay(m); },
    /* powrót z ekranu zgody */
    onFloat(on, blocked) { if (!on && blocked && A.floatUnlock) { unlockDlg(); return; } if ($('#fli')) { toolsDlg(); return; } const f = $('#flo'); if (f) f.checked = on; },
    onCover(t, u) { setCover(C.tidyTitle(t), u); },
    /* Android: stację wybrano w samochodzie albo głosem i już się włącza – program tylko ją pokazuje. */
    onStation(st, list) {
      let s, l; try { s = JSON.parse(st); l = JSON.parse(list); } catch (e) { return; }
      if (!s || !s.id) return;
      playSeq++; active = true; calm(); nowTitle = ''; playing = false; buffering = true; retried = false;
      carPlayed(); cur = Object.assign({}, recent.find((x) => x.id === s.id) || full(s), { url: s.url }); store.set('current', cur); store.set('recent', recent);
      if (Array.isArray(l) && l.length) setLine(l.map(full), cur);
      renderPlayer(); markPlaying(); if (view === 'fav') render();
    },
    on: () => playing || buffering,
    key(k) {
      if (k === 'back') { // Wstecz cofa o jeden krok: okno na wierzchu, potem wyniki szukania; dopiero na ekranie głównym wychodzi z programu
        const ask = $('#paker-wersja'); if (ask) { ask.dispatchEvent(new Event('cancel', { cancelable: true })); return 'ok'; }
        if ($('#paker-set, #paker-lang-pop')) {
          document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
          const g = $('#paker-settings'); if (g) { if (window.PakerPilot && window.PakerPilot.active()) window.PakerPilot.focus(g); else g.focus(); }
          return 'ok';
        }
        if (closeDialog()) return 'ok';
        if (mapOn) { mapLeave(true); return 'ok'; }
        if (view === 'search' && $('#splash').hidden) { clearTimeout(qt); setView(store.get('view', 'country')); renderTabs(); return 'ok'; }
        if (view === 'fav' && dir && dirs.list.length && $('#splash').hidden) { showDir(''); return 'ok'; }
        return 'none';
      }
      if (mapOn && (k === 'zoomin' || k === 'zoomout')) { mapZoom(k === 'zoomin' ? 1 : -1); return 'ok'; }
      if (k === 'zoomin' || k === 'next') { step(1); return 'ok'; }
      if (k === 'zoomout' || k === 'prev') { step(-1); return 'ok'; }
      if (k === 'toggle' && cur) { if (playing || buffering) stop(); else play(cur); return 'ok'; }
      return 'none';
    },
  };

  if (D && D.onKey) D.onKey((k) => window.Radio.key(k));
  /* Telepilot na komputerze: polecenie z drugiego telefonu → odpowiedź (na Androidzie robi to usługa radia) */
  let pilotList = [];
  if (D && D.onPilot) D.onPilot(async (c) => {
    if (c.a === 'list') {
      const s = String(c.q || '').trim(); let l = [];
      if (c.k === 'favs') l = favs; else if (c.k === 'recent') l = recent;
      else if (c.k === 'popular') l = C.withExtra(C.stations(await api(C.query({ cc, limit: 100 }))), { cc });
      else if (c.k === 'find' && s) l = C.withExtra(C.stations([].concat(...await Promise.all(C.spellings(s).map((name) => api(C.query({ name, limit: 100 })))))), { q: s, cc: '' });
      l = playable(l).slice(0, 100); pilotList = l.concat(pilotList).slice(0, 500);
      return { first: true, list: l.map((x) => ({ id: x.id, name: x.name, logo: logoUrl(x) || '' })) };
    }
    if (c.a === 'play') { const f = (x) => x.id === c.id, s = favs.find(f) || recent.find(f) || pilotList.find(f); if (s) { setLine(favs.some(f) ? favs : pilotList.some(f) ? pilotList.filter((x, i) => pilotList.findIndex((y) => y.id === x.id) === i) : [s], s); play(s); } }
    else if (c.a === 'start') { const s = cur || recent[0] || favs[0]; if (s && !(playing || buffering)) play(s); }
    else if (c.a === 'stop') { if (playing || buffering) stop(); }
    else if (c.a === 'next' || c.a === 'prev') step(c.a === 'next' ? 1 : -1);
    else if (c.a === 'up' || c.a === 'down') { setVolume(Math.round((volume + (c.a === 'up' ? .1 : -.1)) * 100) / 100); renderPlayer(); }
    return { name: cur ? cur.name : '', id: cur ? cur.id : '', logo: cur ? logoUrl(cur) || '' : '', title: nowTitle || '', cover: coverNow() ? cover : '', on: playing, busy: buffering };
  });

  function mediaSession() {
    if (android || !('mediaSession' in navigator) || !cur) return;
    try {
      const art = coverNow() ? [{ src: cover, sizes: '250x250' }] : logoUrl(cur) ? [{ src: logoUrl(cur), sizes: '256x256' }] : [{ src: new URL('icon.png', location.href).href, sizes: '512x512', type: 'image/png' }];
      navigator.mediaSession.metadata = new MediaMetadata({ title: nowTitle || cur.name, artist: nowTitle ? cur.name : NAME, album: NAME, artwork: art });
      navigator.mediaSession.setActionHandler('play', () => { if (tsPaused) toggle(); else play(cur); });
      navigator.mediaSession.setActionHandler('pause', stop);
      navigator.mediaSession.setActionHandler('stop', stop);
      navigator.mediaSession.setActionHandler('previoustrack', () => step(-1));
      navigator.mediaSession.setActionHandler('nexttrack', () => step(1));
    } catch (e) { /* brak obsługi */ }
  }

  /* ====================== ulubione ====================== */
  function toggleFav(s, quiet) { // quiet: bez pytania o folder
    const i = favs.findIndex((x) => x.id === s.id);
    if (i >= 0) { favs.splice(i, 1); if (dirs.of[s.id]) { delete dirs.of[s.id]; saveDirs(); } } else favs.push(Object.assign({}, s, { gone: false }));
    saveFavs();
    if (view === 'fav') items = favItems();
    render(); renderPlayer();
    if (i < 0 && askDir && !quiet) pickDir(s, true);
  }

  /* ====================== wygląd ====================== */
  const ICO = {
    eq: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h2v8H5zM5 17h2v4H5zM3 12h6v4H3zM11 3h2v3h-2zM11 12h2v9h-2zM9 7h6v4H9zM17 3h2v10h-2zM17 19h2v2h-2zM15 14h6v4h-6z"/></svg>',
    star: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2l2.7 5.5 6.1.9-4.4 4.3 1 6.1L12 17.1l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/></svg>',
    play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l13-7.5z"/></svg>',
    stop: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="1.5"/></svg>',
    prev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5h2v14H6zM20 5v14L9 12z"/></svg>',
    next: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 5h2v14h-2zM4 5v14l11-7z"/></svg>',
    vol: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    mute: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16.5 9.5l5 5M21.5 9.5l-5 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    copy: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>',
    map: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/></svg>',
    globe: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18"/></svg>',
    pin: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>',
    tag: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M9 18V6l11-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/></svg>',
    cast: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8V6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-5M3 12a8 8 0 0 1 8 8M3 16a4 4 0 0 1 4 4M3 20h.01"/></svg>',
    mic: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/></svg>',
    heart: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.3l-7.2-7.1a4.8 4.8 0 0 1 6.8-6.8l.4.4.4-.4a4.8 4.8 0 0 1 6.8 6.8z"/></svg>',
    search: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>',
    dir: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
    pen: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="M4 20l1-4L16 5l3 3L8 19z"/></svg>',
    bin: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/></svg>',
    x: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    left: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
    help: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.2a2.6 2.6 0 1 1 3.6 2.5c-.8.4-1.1.9-1.1 1.8M12 17v.2"/></svg>',
    tune: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></svg>',
    flee: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10v4h3l5 4V6L6 10zM15 9l6 6M21 9l-6 6"/></svg>',
    back: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 5L4 9l4 4M4 9h10a6 6 0 0 1 0 12h-3"/></svg>',
    right: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>',
  };
  const HUES = [8, 28, 45, 140, 170, 195, 215, 260, 290, 330];
  function hue(s) { let h = 0; for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) | 0; return HUES[Math.abs(h) % HUES.length]; }
  function initials(n) { const w = n.replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/); return ((w[0] || '?')[0] + (w[1] ? w[1][0] : (w[0] || '').slice(1, 2))).toUpperCase(); }
  const logoBad = new Set(); // adresy, pod którymi nie ma obrazka
  function logo(s, cls) {
    const ph = `<span class="ph" style="--h:${hue(s.name)}">${esc(initials(s.name))}</span>`;
    const l = C.logos(s, web).filter((x) => !logoBad.has(x[0])), src = l[0];
    return `<span class="logo ${cls || ''}">${ph}${src ? `<img src="${esc(src[0])}" data-w="${src[1]}"${l[1] ? ` data-next="${esc(JSON.stringify(l.slice(1)))}"` : ''} alt="" loading="lazy" referrerpolicy="no-referrer" decoding="async">` : ''}</span>`;
  }
  /* Logo do powiadomienia, głośnika i systemowego okienka: pierwsze, o którym nie wiemy, że nie działa (bez zgadywania ikony strony). */
  const logoUrl = (s) => (C.logos(s, web).find((x) => x[1] < 32 && !logoBad.has(x[0])) || [''])[0];
  function logoNext(t) {
    logoBad.add(t.getAttribute('src')); let l = []; try { l = JSON.parse(t.dataset.next || '[]'); } catch (e) { /* koniec listy */ }
    l = l.filter((x) => !logoBad.has(x[0])); if (!l.length) { t.remove(); return; }
    t.dataset.w = l[0][1]; t.dataset.next = JSON.stringify(l.slice(1)); t.src = l[0][0];
  }
  /* niedziałające logo: próbujemy następnego, a na końcu zostaje kolorowy znaczek z inicjałami */
  document.addEventListener('error', (e) => { const t = e.target; if (t && t.tagName === 'IMG' && t.parentNode && t.parentNode.classList.contains('logo')) logoNext(t); }, true);
  document.addEventListener('load', (e) => { const t = e.target; if (t && t.tagName === 'IMG' && t.parentNode && t.parentNode.classList.contains('logo')) { if (t.naturalWidth < (+t.dataset.w || 8)) logoNext(t); else t.parentNode.classList.add('img'); } }, true);

  function sub(s) {
    const p = [];
    if (view !== 'country' && s.cc) p.push(regionName(s.cc));
    if (s.tags.length) p.push(s.tags.slice(0, 2).join(', '));
    if (s.br) p.push(s.br + ' kb/s');
    return p.join(' · ');
  }

  /* ====================== szkielet ====================== */
  $('#app').innerHTML = `
  <header>
    <button id="about" class="brand" type="button"><img class="anim" src="icon-anim.webp" alt=""><span id="appname"></span></button>
    <nav id="tabs"></nav>
    <label class="search">${ICO.search}<input id="q" type="search" autocomplete="off" spellcheck="false"><button id="qx" type="button" hidden>${ICO.x}</button><button id="qm" type="button" hidden>${ICO.mic}</button></label>
  </header>
  <div id="bar"><div id="crumbs"></div><div id="pager"><button id="pp" type="button">${ICO.left}</button><span id="pn"></span><button id="pnx" type="button">${ICO.right}</button></div></div>
  <div id="recent" hidden></div>
  <main id="grid"></main>
  <div id="mapw" hidden><div id="map"></div></div>
  <footer id="player"></footer>
  <div id="dlg" hidden></div>
  <div id="toast" hidden></div>
  <div id="splash" hidden></div>`;
  $('#appname').textContent = NAME;
  $('#about').title = T('O programie');
  $('#q').placeholder = T('Szukaj stacji…');
  $('#qx').title = T('Wyczyść');
  $('#pp').title = T('Poprzednia strona');
  $('#pnx').title = T('Następna strona');

  function renderTabs() {
    const t = (id, ico, label, extra) => `<button type="button" class="tab${view === id || (view === 'search' && scope === id) ? ' on' : ''}" data-v="${id}">${ico}<span>${esc(label)}</span>${extra || ''}</button>`;
    $('#tabs').innerHTML =
      t('fav', ICO.star, T('Ulubione')) +
      t('country', ICO.pin, regionName(cc), '<i class="dd">▾</i>') +
      t('world', ICO.globe, T('Świat')) +
      (window.PakerMapa ? t('map', ICO.map, T('Mapa')) : '') +
      `<button type="button" class="tab${tag ? ' on' : ''}" data-v="tag">${ICO.tag}<span>${esc(tagLabel(tag) || T('Gatunek'))}</span><i class="dd">▾</i></button>` +
      `<button type="button" class="tab" id="howTo" data-v="help" title="${esc(T('Jak to działa'))}">${ICO.help}<span>${T('Jak to działa')}</span></button>`;
    $('#tabs [data-v="country"]').title = T('Wybierz kraj');
  }
  $('#tabs').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const v = b.dataset.v;
    if (v === 'help') return howTo(0);
    if (v === 'tag') return pickTag();
    if (v === 'country' && view === 'country') return pickCountry();
    // także w trakcie szukania: zakładka pokazuje całą swoją listę, a wpisana nazwa znika
    if (v === 'fav' && view === 'fav') openDir(''); clearTimeout(qt); setView(v); renderTabs(); if (v === 'map' && byPilot()) setTimeout(mapEnter, 150); // z pilota od razu wybiera się stacje
  });
  $('#mapw').addEventListener('pointerdown', () => mapLeave(false), true);

  /* Ta sama szukana nazwa, inny zakres: przycisk „Świat” pod pustym wynikiem i wybór innego kraju */
  function searchIn(v) { setScope(v); store.set('view', scope); page = 0; load(false); }

  /* ---------- mapa stacji (lib/paker-mapa.js + kafelki Esri) ---------- */
  let map = null, mapTheme = '', mapSeq = 0, mapTimer = 0;
  function mapStyle() { return document.documentElement.dataset.theme === 'light' ? 'Light' : 'Dark'; }
  function showMap() {
    if (!map) {
      map = window.PakerMapa($('#map'), { srodek: mapCenter(), przybl: CEN[cc] ? 5 : 3, min: 2, max: 12, napisy: [T('Powiększ'), T('Pomniejsz')] });
      map.po('przybl', mapPaint).po('ruch', () => { clearTimeout(mapTimer); mapTimer = setTimeout(mapLoad, 400); });
    }
    const st = mapStyle();
    if (st !== mapTheme) {
      const u = (k) => 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_' + st + '_Gray_' + k + '/MapServer/tile/{z}/{y}/{x}';
      map.podklad([{ adres: u('Base'), max: 12, podpis: 'Tiles © Esri, GeoNames' }, { adres: u('Reference'), max: 12 }]);
      mapTheme = st;
    }
    setTimeout(() => { map.odswiez(); mapLoad(); }, 50);
  }
  /* Pilot na mapie: strzałki przeskakują do następnej kropki w tę stronę (gdy jej nie ma, mapa się przesuwa), OK włącza stację albo pokazuje listę z tego miejsca,
     kanał + i − przybliża, a Wstecz oddaje strzałki reszcie programu. */
  let dots = [], mapOn = false, dot = null, dotTip = null;
  const byPilot = () => !!TV || !!(window.PakerPilot && window.PakerPilot.active());
  const spot = (d) => map.punkt([d.lat, d.lng]), far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), middle = () => { const z = map.rozmiar(); return { x: z.x / 2, y: z.y / 2 }; };
  const sameSpot = () => { if (!dot) return []; const a = spot(dot); return [].concat(...dots.filter((d) => far(a, spot(d)) < 9).map((d) => d.l)); }; // stacje z tego miasta i te, które na tej skali leżą jedna na drugiej
  const has1 = (d, id) => d.l.some((s) => s.id === id);
  function mapHead() { $('#crumbs').innerHTML = `<b>${esc(T('Mapa stacji'))}</b><small>${esc(mapOn ? T('Strzałki: następna stacja · OK: słuchaj · Kanał + i −: przybliż · Wstecz: wyjdź z mapy') : byPilot() ? T('Naciśnij OK na mapie, aby wybierać stacje strzałkami.') : T('Przesuń mapę i kliknij kropkę, aby posłuchać.'))}</small>`; }
  function nearest(p) { let best = null, low = Infinity; dots.forEach((d) => { const n = far(p, spot(d)); if (n < low) { low = n; best = d; } }); return best; }
  function mapPaint() {
    if (dotTip) { dotTip.usun(); dotTip = null; }
    dots.forEach((d) => { const on = mapOn && d === dot, play1 = cur && has1(d, cur.id), r = Math.min(14, 5 + Math.sqrt(d.l.length)); d.mk.styl({ r: on ? r + 6 : play1 ? r + 3 : r, grubosc: on ? 4 : 2, kolor: on || play1 ? '#ff8a1f' : '#2f7bff' }); if (on) d.mk.naWierzch(); });
    if (!mapOn || !dot) return; const n = sameSpot().length;
    dotTip = map.dymek([dot.lat, dot.lng], n > 1 ? T('Stacje: {n}', { n }) + ' · ' + (dot.city || dot.s.name) : dot.s.name, { pod: spot(dot).y < 70, odstep: 20, klasa: 'mapsel' });
  }
  function mapPick(d) {
    dot = d; mapPaint(); if (!d) return; const p = spot(d), z = map.rozmiar(), mx = z.x * .15, my = z.y * .2;
    if (p.x < mx || p.y < my || p.x > z.x - mx || p.y > z.y - my) map.pokaz([d.lat, d.lng]);
  }
  function mapEnter() {
    if (mapOn || !map || view !== 'map') return; mapOn = true; window.PakerPilotHold = true; $('#mapw').classList.add('pilot');
    const e = map.dom; if (document.activeElement && document.activeElement !== e) document.activeElement.blur(); mapHead();
    const c = middle(), playing1 = cur && dots.find((d) => has1(d, cur.id)); mapPick(playing1 && map.widzi([playing1.lat, playing1.lng]) ? playing1 : nearest(c));
  }
  function mapLeave(focus) {
    if (!mapOn) return; mapOn = false; window.PakerPilotHold = false; $('#mapw').classList.remove('pilot'); mapPaint(); if (view === 'map') mapHead();
    const b = focus && $('#tabs [data-v="map"]'); if (b) { if (window.PakerPilot) window.PakerPilot.focus(b); else b.focus(); }
  }
  function mapMove(dx, dy) {
    const z = map.rozmiar(), a = dot ? spot(dot) : middle(); let best = null, low = Infinity;
    dots.forEach((d) => { const p = spot(d), along = (p.x - a.x) * dx + (p.y - a.y) * dy, side = Math.abs((p.x - a.x) * dy) + Math.abs((p.y - a.y) * dx); if (d === dot || along < 9 || side > along * 1.3) return; const c = along + side * 1.5; if (c < low) { low = c; best = d; } });
    if (best && low < Math.max(z.x, z.y) * .9) mapPick(best); else map.pchnij(dx * z.x * .4, dy * z.y * .4); // dalej nic nie ma: przesuń mapę, a po wczytaniu zaznaczy się najbliższa
  }
  function mapOk() {
    const l = sameSpot(); if (!l.length) return; if (l.length === 1) { play(l[0]); mapPaint(); return; }
    window.PakerPilotHold = false; const d = openDialog(T('Stacje: {n}', { n: l.length }), `<div class="list">${l.map((x, i) => `<button type="button" class="ci${cur && cur.id === x.id ? ' on' : ''}" data-m="${i}"><span>${esc(x.name)}</span></button>`).join('')}</div>`);
    const f = d.querySelector('[data-m]'); if (window.PakerPilot) window.PakerPilot.focus(f); else f.focus();
    d.querySelector('.list').onclick = (e) => { const b = e.target.closest('[data-m]'); if (!b) return; const x = l[+b.dataset.m]; closeDialog(); play(x); mapPaint(); };
  }
  function mapZoom(n) { map.przybliz(n, dot ? [dot.lat, dot.lng] : null); }
  window.addEventListener('keydown', (e) => {
    if (view !== 'map' || !map || !$('#dlg').hidden || $('#paker-set, #paker-lang-pop, #paker-wersja')) return; const d = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
    if (!mapOn) { if (e.key === 'Enter' && !e.repeat && document.activeElement === map.dom) { e.preventDefault(); e.stopImmediatePropagation(); mapEnter(); } return; }
    if (d) mapMove(d[0], d[1]); else if (e.key === 'Enter') { if (!e.repeat) mapOk(); } else if (e.key === 'Escape') mapLeave(true); else return;
    e.preventDefault(); e.stopImmediatePropagation();
  }, true);
  const CEN = { PL: [52, 19], DE: [51, 10], GB: [54, -2], FR: [46.6, 2.4], ES: [40, -3.7], IT: [42.8, 12.5], US: [39, -98], CA: [56, -96], BR: [-14, -52], MX: [23, -102], AR: [-34, -64], RU: [60, 90], UA: [49, 32], CZ: [49.8, 15.5], SK: [48.7, 19.5], NL: [52.2, 5.3], BE: [50.6, 4.6], AT: [47.5, 14.5], CH: [46.8, 8.2], SE: [62, 15], NO: [64, 12], FI: [64, 26], DK: [56, 10], PT: [39.6, -8], TR: [39, 35], IN: [22, 79], JP: [36, 138], CN: [35, 103], AU: [-25, 134], ZA: [-29, 24], EG: [26.8, 30.8], GR: [39, 22], HU: [47, 19.5], RO: [46, 25], IE: [53, -8] };
  function mapCenter() { return CEN[cc] || [30, 10]; }
  /* Mapa: stacje z położeniem w katalogu z całego widoku, a po przybliżeniu także wszystkie stacje widocznych krajów, ustawione w swoich miastach (C.place). Pobrany kraj zostaje na później. */
  const mapCc = new Map();
  function mapAsk(o) { return Promise.all((tag ? tag.split('|') : ['']).map((t) => api(C.query(Object.assign({ https: web, lang: flt.lang, br: flt.br, tag: t }, o))))).then((p) => C.stations([].concat(...p))); }
  function mapCountry(c) {
    const k = [c, tag, flt.lang, flt.br].join('|'); let p = mapCc.get(k); if (p) return p;
    p = mapAsk({ limit: TV ? 400 : c === cc ? 1500 : 700, cc: c }).then((l) => (tag || flt.lang || flt.br ? l : C.withExtra(l, { cc: c }))); mapCc.set(k, p); if (mapCc.size > 24) mapCc.delete(mapCc.keys().next().value);
    p.catch(() => mapCc.delete(k)); return p;
  }
  async function mapLoad() {
    if (view !== 'map' || !map) return;
    const b = map.granice(), c = b.srodek, seq = ++mapSeq, z = map.przybl(), box = [b.poludnie, b.zachod, b.polnoc, b.wschod];
    const m = Math.min(5000000, Math.max(20000, map.odleglosc(c, [b.polnoc, b.wschod]))), all = new Map();
    const add = (l) => { if (seq !== mapSeq || view !== 'map') return; let n = 0; l.forEach((s) => { if (!all.has(s.id)) { all.set(s.id, s); n++; } }); if (n || !l.length) mapDots([...all.values()], box); };
    await Promise.all([mapAsk({ limit: TV ? 250 : 600, geo: { lat: c[0], lng: c[1], m } })].concat(z > 3 ? C.countriesIn(box, TV ? 3 : 5).map(mapCountry) : []).map((p) => p.then(add, () => { /* mapa zostaje taka, jak była */ })));
  }
  function mapDots(list, box) {
    const was = dot, by = new Map(), la = (box[2] - box[0]) * .3, lo = (box[3] - box[1]) * .3;
    playable(list).forEach((s) => { const p = C.place(s); if (!p || p[0] < box[0] - la || p[0] > box[2] + la || p[1] < box[1] - lo || p[1] > box[3] + lo) return; const k = p[0].toFixed(2) + ',' + p[1].toFixed(2), d = by.get(k); if (d) { d.l.push(s); d.city = d.city || p[2]; } else by.set(k, { s, l: [s], lat: p[0], lng: p[1], city: p[2] }); });
    map.czyscKropki(); dots = [...by.values()].sort((x, y) => y.l.length - x.l.length);
    dots.forEach((d) => {
      d.l.sort((x, y) => (y.clicks || 0) - (x.clicks || 0)); d.s = d.l[0];
      d.mk = map.kropka([d.lat, d.lng], { napis: d.l.length > 1 ? (d.city ? d.city + ' · ' : '') + T('Stacje: {n}', { n: d.l.length }) : d.s.name, klik: () => { mapLeave(false); dot = d; mapOk(); } });
    });
    const inside = was && map.widzi([was.lat, was.lng]); dot = !was && !mapOn ? null : inside ? dots.find((d) => has1(d, was.s.id)) || nearest(spot(was)) : nearest(middle()); mapPaint();
  }

  /* ---------- siatka stacji z podziałem na strony (okno nie przewija się) ---------- */
  let perPage = 12;
  /* Wielkość kafelków i napisów odtwarzacza: 1 zwykła, 2 duża, 3 bardzo duża (np. radio w samochodzie, oglądane z fotela kierowcy) */
  function setSize(n) { size = n === 2 || n === 3 ? n : 1; store.set('size', size); const c = document.documentElement.classList; c.toggle('big', size > 1); c.toggle('big2', size === 2); c.toggle('big3', size === 3); }
  /* Układ stacji: 1 kafelki, 2 kwadraty z dużym logo, 3 samochodowy (po lewej duży obraz tego, co gra, po prawej lista; telefon pionowo: obraz nad listą) */
  function setLay(n) { lay = n === 2 || n === 3 ? n : 1; store.set('lay', lay); const c = document.documentElement.classList; c.toggle('lay2', lay === 2); c.toggle('lay3', lay === 3); layIcon(); }
  const LAYS = () => [[1, T('Kafelki')], [2, T('Kwadraty')], [3, T('Samochodowy')]];
  /* Zmiana układu w trakcie pracy: na ekranie zostają te same stacje, które były widoczne */
  function changeLay(n) { const first = page * perPage; setLay(n); $('#grid').style.removeProperty('--sq'); measure(); page = Math.floor(first / perPage); render(); renderPlayer(); }
  /* Ikona obok koła zębatego: pokazuje obecny układ, a każde naciśnięcie włącza następny */
  function layIcon() {
    const b = document.getElementById('lay-next'); if (!b) return;
    const draw = ['<rect x="3" y="5" width="8" height="5.5" rx="1.2"/><rect x="13" y="5" width="8" height="5.5" rx="1.2"/><rect x="3" y="13.5" width="8" height="5.5" rx="1.2"/><rect x="13" y="13.5" width="8" height="5.5" rx="1.2"/>', '<rect x="4" y="4" width="7" height="7" rx="1.2"/><rect x="13" y="4" width="7" height="7" rx="1.2"/><rect x="4" y="13" width="7" height="7" rx="1.2"/><rect x="13" y="13" width="7" height="7" rx="1.2"/>', '<rect x="3" y="5" width="10" height="14" rx="1.5"/><path d="M16 6.5h5M16 12h5M16 17.5h5"/>'][lay - 1];
    b.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">${draw}</svg>`;
    b.title = b.ariaLabel = `${T('Układ stacji')}: ${LAYS()[lay - 1][1]}`; b.dataset.lay = lay;
  }
  function mountLayIcon() {
    const gear = document.getElementById('paker-settings'); if (!gear || document.getElementById('lay-next')) return;
    const b = document.createElement('button'); b.type = 'button'; b.id = 'lay-next'; gear.before(b); layIcon();
    b.onclick = () => { changeLay(lay % 3 + 1); toast(b.title); };
  }
  /* Tło dużego okna: rozmyta okładka, a bez niej kolory z logo albo z nazwy stacji. */
  function paint() {
    const p = $('#player'); if (!p) return; if (lay !== 3) { p.classList.remove('art'); return; }
    const art = cur && coverNow() ? cover : '', id = cur ? cur.id : ''; p.classList.toggle('art', !!art);
    if (art) p.style.setProperty('--art', 'url("' + art.replace(/["\\()\s]/g, (x) => '%' + x.charCodeAt(0).toString(16).padStart(2, '0')) + '")');
    else if (cur) tints(logoUrl(cur), cur.name).then((c) => { if (cur && cur.id === id) { p.style.setProperty('--c1', c[0]); p.style.setProperty('--c2', c[1]); } });
  }
  function measure() {
    const g = $('#grid'); if (!g) return; g.classList.remove('tight'); g.style.removeProperty('--station-row');
    const gs = getComputedStyle(g), px = (value) => parseFloat(value) || 0;
    const w = g.clientWidth - px(gs.paddingLeft) - px(gs.paddingRight);
    const h = g.clientHeight - px(gs.paddingTop) - px(gs.paddingBottom);
    const big = view === 'fav' && matchMedia('(min-width: 900px) and (max-height: 760px), (pointer: coarse) and (min-width: 900px)').matches; // radio w samochodzie: duże przyciski gwiazdki i folderu
    const cw = onDirs() ? (innerWidth < 600 ? 140 : big ? 280 : 230) : size > 1 ? (innerWidth < 600 ? 300 : size === 3 && innerWidth > 900 ? 380 : 310) : innerWidth < 480 ? 300 : innerWidth < 600 && view !== 'fav' ? 170 : big ? 300 : 230, ch = px(gs.getPropertyValue('--station-row')) || 72;
    const gx = px(gs.columnGap), gy = px(gs.rowGap);
    document.documentElement.classList.toggle('lay2', lay === 2);
    if (lay === 2 && !onDirs()) { // kwadraty: jak najwięcej całych, a wolne miejsce rozkłada się po rzędach
      const want = [100, 128, 164][size - 1], name = [24, 32, 40][size - 1], c = Math.max(2, Math.round((w + gx) / (want + gx))), side = (w - gx * (c - 1)) / c;
      const r = Math.max(1, Math.round((h + gy) / (side + name + gy))), row = Math.min(side + name + 14, (h - gy * (r - 1)) / r), sq = Math.floor(Math.min(side - 14, row - name - 14));
      if (sq < 48) { document.documentElement.classList.remove('lay2'); g.style.removeProperty('--sq'); } // za niski ekran: zwykłe kafelki
      else { g.style.setProperty('--cols', c); g.style.setProperty('--rows', r); g.style.setProperty('--station-row', Math.floor(row) + 'px'); g.style.setProperty('--sq', sq + 'px'); perPage = c * r; return; }
    }
    const cols = lay === 3 && !onDirs() ? 1 : Math.max(1, Math.floor((w + gx) / (cw + gx)));
    let rows = Math.max(1, Math.floor((h + gy) / (ch + gy)));
    // telefon bokiem: gdy do drugiego rzędu brakuje niewiele, kafelki robią się trochę niższe zamiast zostawić puste miejsce
    if (rows === 1 && !onDirs() && innerWidth > innerHeight && innerHeight <= 480) { const low = Math.floor((h - gy) / 2); if (low >= [56, 66, 80][size - 1]) { rows = 2; g.classList.add('tight'); g.style.setProperty('--station-row', low + 'px'); } }
    if (onDirs()) rows = Math.min(matchMedia('(max-height: 420px) and (orientation: landscape)').matches ? Math.max(3, rows) : rows, Math.max(6, Math.ceil(dirTiles().length / cols))); // foldery jeden pod drugim: 6 w kolumnie, obok następne; na bardzo niskim ekranie listę się przewija
    g.style.setProperty('--cols', cols); g.style.setProperty('--rows', rows);
    perPage = cols * rows;
  }
  function pages() { return Math.max(1, Math.ceil((onDirs() ? dirTiles() : items).length / perPage)); }
  function render() {
    const g = $('#grid');
    g.classList.toggle('fd', onDirs()); renderTabs(); renderRecent(); measure();
    const onMap = view === 'map' && window.PakerMapa;
    $('#mapw').hidden = !onMap; g.hidden = onMap;
    if (onMap) { $('#pager').style.visibility = 'hidden'; mapHead(); showMap(); return; }
    mapLeave(false);
    const pc = pages(); if (page >= pc) page = pc - 1; if (page < 0) page = 0;
    let crumb = '';
    if (view === 'fav') crumb = T('Ulubione');
    else if (view === 'country') crumb = T('Najpopularniejsze: {c}', { c: regionName(cc) });
    else if (view === 'world') crumb = T('Najpopularniejsze na świecie');
    else crumb = T('Wyniki wyszukiwania: „{q}”', { q });
    const regChip = view === 'country' ? `<button type="button" class="chip reg${reg ? ' on' : ''}" id="reg">${ICO.pin || ''}${esc(reg ? reg.key : T('Region'))}<i class="dd">▾</i></button>` : '';
    const scopeChip = view === 'search' ? `<small>${esc(inCountry() ? regionName(cc) : T('Świat'))}</small>` : '';
    const count = items.length ? `<small>${T('Stacje: {n}', { n: num.format(items.length) + (more ? '+' : '') })}</small>` : '';
    const tagChip = tag && view !== 'fav' ? `<button type="button" class="chip" id="untag">${ICO.tag}${esc(tagLabel(tag))}${ICO.x}</button>` : '';
    $('#crumbs').innerHTML = `<b>${esc(crumb)}</b>${regChip}${scopeChip}${tagChip}${count}${web && view !== 'fav' ? `<small class="hint" title="${esc(T('W przeglądarce działają tylko stacje z bezpiecznym strumieniem (https). Wszystkie stacje są w programie na komputer i Androida.'))}">https</small>` : ''}`;
    $('#crumbs').classList.toggle('cv', view === 'country');
    g.classList.toggle('fv', view === 'fav'); $('#crumbs').classList.toggle('dirs', view === 'fav' && !!favs.length);
    if (view === 'fav' && favs.length) dirBar();
    const rb = $('#reg'); if (rb) rb.onclick = pickRegion;
    const ut = $('#untag'); if (ut) ut.onclick = () => { tag = ''; page = 0; load(false); };
    $('#pn').textContent = T('Strona {a} z {b}', { a: page + 1, b: pc + (more ? '+' : '') });
    $('#pager').style.visibility = pc > 1 || more ? '' : 'hidden'; $('#pager').hidden = view === 'fav' && pc < 2;
    if (view === 'fav' && dirs.list.length && innerWidth < 900) $('#pn').textContent = (page + 1) + '/' + pc; // miejsce dla folderów
    $('#pp').disabled = page === 0; $('#pnx').disabled = page >= pc - 1 && !more;
    if (stale) { const note = document.createElement('small'); note.className = 'hint'; note.textContent = T('Katalog z pamięci (dane mogą być nieaktualne)'); $('#crumbs').appendChild(note); }
    if (onDirs()) { g.innerHTML = dirTiles().slice(page * perPage, page * perPage + perPage).map(dirTile).join(''); return; }
    if (loading && !items.length) { g.innerHTML = `<div class="empty"><span class="spin"></span><p>${T('Ładowanie…')}</p></div>`; return; }
    if (failed) { g.innerHTML = `<div class="empty"><img class="anim big" src="icon-anim.webp" alt=""><p>${T('Brak połączenia z katalogiem stacji. Spróbuj ponownie później.')}</p><button type="button" class="btn" id="retry">${T('Spróbuj ponownie')}</button></div>`; $('#retry').onclick = () => load(true); return; }
    if (!items.length) {
      const msg = view === 'fav' && favs.length ? T('Ten folder jest pusty. Stacje przeniesiesz tu ikoną folderu obok gwiazdki.') : view === 'fav' ? T('Nie masz jeszcze ulubionych stacji. Kliknij gwiazdkę przy stacji, aby ją tu dodać.') : T('Nic nie znaleziono.');
      g.innerHTML = `<div class="empty"><img class="anim big" src="icon-anim.webp" alt=""><p>${msg}</p>${view === 'fav' && !favs.length ? `<button type="button" class="btn" id="goc">${esc(regionName(cc))}</button>` : ''}${view === 'search' && inCountry() ? `<button type="button" class="btn" id="gow">${esc(T('Świat'))}</button>` : ''}</div>`;
      const gc = $('#goc'); if (gc) gc.onclick = () => setView('country');
      const gw = $('#gow'); if (gw) gw.onclick = () => searchIn('world');
      return;
    }
    const fs = favSet();
    const slice = items.slice(page * perPage, page * perPage + perPage);
    g.innerHTML = slice.map((s) => `<div class="st${cur && cur.id === s.id ? ' cur' : ''}${s.gone ? ' gone' : ''}" data-id="${esc(s.id)}" tabindex="0" role="button" title="${esc(s.name)}">
      ${logo(s)}<span class="tx"><b>${esc(s.name)}</b><small>${esc(s.gone ? T('Stacja zniknęła z katalogu.') : sub(s))}</small></span>
      <span class="eq" aria-hidden="true"><i></i><i></i><i></i></span>
      ${reorder && view === 'fav' ? `<span class="mv"><button type="button" class="ic" data-mv="-1" title="${esc(T('Przesuń wcześniej'))}">${ICO.left}</button><button type="button" class="ic" data-mv="1" title="${esc(T('Przesuń później'))}">${ICO.right}</button></span>` : view === 'fav' ? `<button type="button" class="dirb${dirs.of[s.id] ? ' on' : ''}" title="${esc(T('Przenieś do folderu'))}">${ICO.dir}</button>` : ''}
      <button type="button" class="fav${fs.has(s.id) ? ' on' : ''}" title="${esc(fs.has(s.id) ? T('Usuń z ulubionych') : T('Dodaj do ulubionych'))}">${ICO.star}</button></div>`).join('');
    markPlaying();
    if (page >= pc - 2 && more && !loading) loadMore();
  }
  function markPlaying() {
    $$('#grid .st').forEach((el) => {
      const on = !!cur && el.dataset.id === cur.id;
      el.classList.toggle('cur', on); el.classList.toggle('live', on && playing); el.classList.toggle('wait', on && buffering && !playing);
    });
  }
  const byId = (id) => items.find((s) => s.id === id) || favs.find((s) => s.id === id) || recent.find((s) => s.id === id);
  $('#grid').addEventListener('click', (e) => {
    const f = e.target.closest('.dt'); if (f) { showDir(f.dataset.dir); return; }
    const st = e.target.closest('.st'); if (!st) return;
    const s = byId(st.dataset.id); if (!s) return;
    const mv = e.target.closest('[data-mv]');
    if (mv) {
      const at = items.findIndex((x) => x.id === s.id) + (+mv.dataset.mv), other = items[at]; // sąsiad z otwartego folderu, a nie z całej listy
      const i = favs.findIndex((x) => x.id === s.id), j = other ? favs.findIndex((x) => x.id === other.id) : -1;
      if (i >= 0 && j >= 0) { const t = favs[i]; favs[i] = favs[j]; favs[j] = t; saveFavs(); items = favItems(); page = Math.floor(at / perPage); render(); }
      return;
    }
    if (e.target.closest('.dirb')) { pickDir(s, false); return; }
    if (e.target.closest('.fav')) { toggleFav(s); return; }
    if (cur && cur.id === s.id && (playing || buffering)) stop(); else { setLine(items, s); play(s); }
  });
  $('#grid').addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('st')) { e.preventDefault(); e.target.click(); } });
  function go(d) {
    const pc = pages();
    if (d > 0 && page >= pc - 1) { if (more) loadMore(); return; }
    page = Math.max(0, Math.min(pc - 1, page + d)); render(); $('#grid').scrollTop = 0;
  }
  $('#pp').onclick = () => go(-1);
  $('#pnx').onclick = () => go(1);
  let wheelAt = 0;
  $('#grid').addEventListener('wheel', (e) => {
    if (Math.abs(e.deltaY) < 4 && Math.abs(e.deltaX) < 4) return;
    const grid = e.currentTarget;
    if (!grid.querySelector('.st, .dt')) return;
    // On very short screens allow native scrolling of a partially visible row first.
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && ((e.deltaY > 0 && grid.scrollTop + grid.clientHeight < grid.scrollHeight - 1) || (e.deltaY < 0 && grid.scrollTop > 0))) return;
    e.preventDefault(); const t = Date.now(); if (t - wheelAt < 250) return; wheelAt = t;
    go((Math.abs(e.deltaY) > Math.abs(e.deltaX) ? e.deltaY : e.deltaX) > 0 ? 1 : -1);
  }, { passive: false });
  let tx0 = null;
  $('#grid').addEventListener('touchstart', (e) => { tx0 = e.touches[0] ? [e.touches[0].clientX, e.touches[0].clientY] : null; }, { passive: true });
  $('#grid').addEventListener('touchend', (e) => {
    if (!tx0 || !e.changedTouches[0]) return;
    const dx = e.changedTouches[0].clientX - tx0[0], dy = e.changedTouches[0].clientY - tx0[1]; tx0 = null;
    const grid = e.currentTarget;
    if (!grid.querySelector('.st, .dt')) return;
    if (Math.abs(dy) > Math.abs(dx) && grid.scrollHeight > grid.clientHeight + 1) return;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) go(dx < 0 ? 1 : -1);
    else if (Math.abs(dy) > 60) go(dy < 0 ? 1 : -1);
  });
  let rsz = 0;
  function relayout() {
    clearTimeout(rsz);
    rsz = setTimeout(() => { const first = page * perPage; measure(); page = Math.floor(first / perPage); render(); }, 80);
  }
  addEventListener('resize', relayout);
  // Banner feed/cache and UI reflow can change the grid without a window resize.
  if (typeof ResizeObserver === 'function') {
    const grid = $('#grid'); let width = grid.clientWidth, height = grid.clientHeight;
    new ResizeObserver(() => {
      if (grid.hidden || (width === grid.clientWidth && height === grid.clientHeight)) return;
      width = grid.clientWidth; height = grid.clientHeight; relayout();
    }).observe(grid);
  }

  /* ---------- ostatnio słuchane: w Narzędziach; nad stacjami tylko wtedy, gdy nie ma jeszcze ulubionych ---------- */
  const recentRow = (l) => `<div class="rl">${l.map((s) => `<button type="button" class="rc${cur && cur.id === s.id ? ' on' : ''}" data-id="${esc(s.id)}" title="${esc(s.name)}">${logo(s, 'sm')}<span>${esc(s.name)}</span></button>`).join('')}</div>`;
  function playRecent(e) {
    const b = e.target.closest('.rc'), s = b && recent.find((x) => x.id === b.dataset.id); if (!s) return false;
    setLine(recent.slice(), s); play(s); return true;
  }
  function renderRecent() {
    const r = $('#recent'); r.hidden = view !== 'fav' || !!favs.length || !recent.length;
    if (!r.hidden) r.innerHTML = `<b>${T('Ostatnio słuchane')}</b>${recentRow(recent.slice(0, 3))}`;
  }
  $('#recent').addEventListener('click', playRecent);

  /* ---------- wyszukiwanie ---------- */
  let qt = 0;
  $('#q').addEventListener('input', () => {
    const v = $('#q').value.trim(); $('#qx').hidden = !v;
    clearTimeout(qt);
    qt = setTimeout(() => {
      if (v.length >= 2) { q = v; view = 'search'; page = 0; load(false); }
      else if (!v && view === 'search') setView(store.get('view', 'country'));
    }, 350);
  });
  $('#q').addEventListener('keydown', (e) => { if (e.key === 'Escape') { $('#q').value = ''; $('#q').dispatchEvent(new Event('input')); } });
  $('#qx').onclick = () => { $('#q').value = ''; $('#q').dispatchEvent(new Event('input')); $('#q').focus(); };

  /* ---------- wyszukiwanie głosowe: Android (telefon, telewizor), przeglądarki, które rozpoznają mowę, i komputer (desktop/mowa.js) ---------- */
  const Ear = web && (window.SpeechRecognition || window.webkitSpeechRecognition);
  let ear = null;
  const canVoice = () => { try { return !!Ear || !!(D && D.voice) || !!(A && A.canVoice && A.canVoice() === true); } catch (e) { return false; } };
  function hearing(on) { $('#qm').classList.toggle('on', on); $('#q').placeholder = T(on ? 'Słucham…' : 'Szukaj stacji…'); }
  function voice() {
    if (!canVoice()) return;
    const l = sysLangs.find((x) => String(x).slice(0, 2).toLowerCase() === LANG && x.length > 2) || LANG + '-' + (LANG === 'en' ? 'US' : C.LANG_CC[LANG] || '');
    if (D && D.voice) { deskVoice(l); return; }
    if (!Ear) { A.voice(l, T('Powiedz nazwę stacji')); return; }
    if (ear) { ear.abort(); return; }
    const was = audio.volume; let got = false; ear = new Ear(); ear.lang = l; ear.maxAlternatives = 5; hearing(true); audio.volume = 0;
    ear.onresult = (e) => { got = true; heardText(Array.from(e.results[0]).map((x) => x.transcript)); };
    ear.onerror = (e) => { if (e.error !== 'aborted' && !got) { got = true; toast(T(e.error === 'not-allowed' ? 'Zezwól na mikrofon, aby szukać głosem.' : 'Nie usłyszałem nazwy stacji. Spróbuj jeszcze raz.')); } };
    ear.onend = () => { ear = null; hearing(false); audio.volume = was; };
    try { ear.start(); } catch (e) { ear.onend(); }
  }
  let deskEar = false;
  async function deskVoice(l) {
    if (deskEar) { D.voiceStop(); return; }
    const was = audio.volume; deskEar = true; hearing(true); audio.volume = 0; let r = null;
    try { r = await D.voice(l, { say: T('Powiedz nazwę stacji'), listen: T('Słucham…'), allow: T('Zezwól na mikrofon, aby szukać głosem.') }); } catch (e) { /* brak */ }
    deskEar = false; hearing(false); audio.volume = was; r = r || { err: 'missing' };
    if (r.texts) heardText(r.texts);
    else if (r.err !== 'aborted') toast(T(r.err === 'not-allowed' ? 'Zezwól na mikrofon, aby szukać głosem.' : r.err === 'audio-capture' ? 'Nie znaleziono mikrofonu.' : r.err === 'no-speech' ? 'Nie usłyszałem nazwy stacji. Spróbuj jeszcze raz.' : r.err === 'network' ? 'Brak połączenia z internetem.' : 'Do szukania głosem potrzebna jest przeglądarka Chrome albo Edge.'));
  }
  /* Z kilku odczytań tego, co powiedziano, bierzemy pierwsze, które jest w katalogu */
  async function heardText(list) {
    const say = [...new Set(list.map(C.spoken).filter((x) => x.length >= 2))]; if (!say.length) return;
    const show = (v) => { $('#q').value = v; $('#qx').hidden = false; };
    show(say[0]); let pick = say[0];
    for (const v of [...new Set(say.concat(say.map((x) => x.replace(/^(radio|радио|радіо|rádio|radyo)\s+(?=\S{2})/i, ''))))].slice(0, 8)) {
      try { let hit = C.withExtra([], { q: v, cc: inCountry() ? cc : '' }).length; for (const s of C.spellings(v)) if (!hit) hit = (await api(C.query({ name: s, limit: 1, https: web, cc: inCountry() ? cc : '' }), 5000)).length; if (hit) { pick = v; break; } } catch (e) { break; }
    }
    show(pick); clearTimeout(qt); q = pick; view = 'search'; page = 0; renderTabs(); load(false);
  }
  Object.assign(window.Radio, { voice, onVoice(state, texts) {
    hearing(state === 'listen');
    if (state === 'text') { try { heardText(JSON.parse(texts)); } catch (e) { /* brak */ } }
    else if (state === 'none') toast(T('Nie usłyszałem nazwy stacji. Spróbuj jeszcze raz.'));
    else if (state === 'missing') toast(T('To urządzenie nie ma rozpoznawania mowy.'));
  } });
  if (canVoice()) { $('#qm').hidden = false; $('#qm').title = T('Szukaj głosem'); $('#qm').setAttribute('aria-label', T('Szukaj głosem')); $('#qm').onclick = (e) => { e.preventDefault(); voice(); }; window.PakerMowa = { title: T('Szukaj głosem'), for: (el) => el.id === 'q', start: voice }; }

  /* ---------- odtwarzacz na dole ---------- */
  let sounded = false;
  function tellSounding() { const on = !!cur && !castTo && (playing || buffering); if (desktop && D.sounding && on !== sounded) { sounded = on; D.sounding(on); } }
  function renderPlayer() {
    tellSounding(); paint();
    const p = $('#player');
    if (!cur) { p.innerHTML = `<div class="idle">${ICO.play}<span>${T('Wybierz stację, aby słuchać.')}</span></div><div class="side"><button type="button" id="tl" class="ic" title="${esc(T('Narzędzia'))}">${ICO.tune}</button></div>`; $('#tl').onclick = toolsDlg; return; }
    const fav = favSet().has(cur.id);
    const state = buffering && !playing ? T(weak ? 'Słaby zasięg, łączę ponownie…' : 'Łączenie…') : castTo && playing ? T('Odtwarzanie na:') + ' ' + castTo.name : playing ? (nowTitle ? (titleAt && Date.now() - titleAt > 90000 ? T('Ostatni znany tytuł') : T('Teraz gra')) : T('Na żywo')) : '';
    p.innerHTML = `
      ${coverNow() ? logo(Object.assign({}, cur, { logo: cover }), 'big cov') : logo(cur, 'big')}
      <div class="now"><b>${esc(cur.name)}</b><span class="np${nowTitle ? ' t' : ''}">${state ? `<i class="st8${playing ? ' on' : ''}">${esc(state)}</i>` : ''}${esc(nowTitle || sub(cur))}</span></div>
      <div class="ctl">
        <button type="button" id="prev" class="ic" title="${esc(T('Poprzednia stacja'))}">${ICO.prev}</button>
        <button type="button" id="pl" class="main${buffering && !playing ? ' wait' : ''}" title="${esc(playing || buffering ? T('Zatrzymaj') : T('Odtwórz'))}">${playing || buffering ? ICO.stop : ICO.play}</button>
        <button type="button" id="next" class="ic" title="${esc(T('Następna stacja'))}">${ICO.next}</button>
      </div>
      ${canDodge() ? `<button type="button" id="ad" class="ad${dodge ? ' on' : ''}${dodgeBusy ? ' wait' : ''}" title="${esc(dodgeText())}" aria-label="${esc(dodgeText())}">${dodge ? ICO.back : ICO.flee}<span>${esc(dodgeText())}</span></button>` : ''}
      <div class="side">
        ${K ? `<button type="button" id="ct" class="ic${castTo ? ' on' : ''}" title="${esc(castTo ? T('Odtwarzanie na:') + ' ' + castTo.name : T('Prześlij na urządzenie'))}">${ICO.cast}</button>` : ''}
        <button type="button" id="tl" class="ic${sleepAt ? ' on' : ''}" title="${esc(T('Narzędzia'))}">${ICO.tune}</button>
        <button type="button" id="ks" class="ic song${keepOn() ? ' on' : ''}" title="${esc(keepTip())}">${ICO.heart}</button>
        ${nowTitle ? `<button type="button" id="cp" class="ic" title="${esc(T('Kopiuj tytuł'))}">${ICO.copy}</button>` : ''}
        <button type="button" id="pf" class="ic fav${fav ? ' on' : ''}" title="${esc(fav ? T('Usuń z ulubionych') : T('Dodaj do ulubionych'))}">${ICO.star}</button>
        <span class="vol"><button type="button" id="mute" class="ic" title="${esc(T('Głośność'))}">${volume > 0 ? ICO.vol : ICO.mute}</button><input id="vl" type="range" min="0" max="100" value="${Math.round(volume * 100)}" aria-label="${esc(T('Głośność'))}"></span>
      </div>`;
    $('#tl').onclick = toolsDlg; if (K) $('#ct').onclick = castDlg;
    $('#pl').onclick = toggle;
    $('#prev').onclick = () => step(-1); if ($('#ad')) $('#ad').onclick = dodgeAd;
    $('#next').onclick = () => step(1);
    $('#pf').onclick = () => toggleFav(cur);
    const big = !TV && p.querySelector('.logo.big'); if (big) { big.setAttribute('role', 'button'); big.tabIndex = 0; big.title = T('Pełny ekran'); big.setAttribute('aria-label', T('Pełny ekran')); big.onclick = fullDlg; big.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); fullDlg(); } }; }
    fullDraw();
    const cv = TV && p.querySelector('.logo.cov'); if (cv) cv.onclick = () => { openDialog(nowTitle, `<div class="cover"><img src="${esc(cover)}" alt="" referrerpolicy="no-referrer"><p class="mut">${T('Okładka: MusicBrainz, Cover Art Archive')}</p></div>`); };
    const ks = $('#ks'); ks.onclick = () => { if (!canKeep()) { songsDlg(); return; } keepSong(cur, nowTitle); ks.classList.toggle('on', keepOn()); ks.title = keepTip(); };
    const cp = $('#cp'); if (cp) cp.onclick = () => copy(nowTitle);
    let lastVol = volume || 0.8;
    $('#vl').oninput = (e) => { setVolume(e.target.value / 100); $('#mute').innerHTML = volume > 0 ? ICO.vol : ICO.mute; };
    $('#mute').onclick = () => { if (volume > 0) { lastVol = volume; setVolume(0); } else setVolume(lastVol || 0.8); renderPlayer(); };
  }
  function openUrl(u) {
    if (!/^https?:\/\//i.test(u)) return;
    if (A && A.openUrl) A.openUrl(u); else if (D && D.openUrl) D.openUrl(u); else if (TV) toast(u.split('?')[0]); /* telewizor: adres do wpisania w telefonie */ else window.open(u, '_blank', 'noopener');
  }
  async function copy(t) {
    try { if (A && A.copy) A.copy(t); else await navigator.clipboard.writeText(t); toast(T('Skopiowano.')); } catch (e) { /* brak schowka */ }
  }
  let toastT = 0;
  /* ---------- synchronizacja ulubionych i ostatnich między urządzeniami (prywatny Gist na koncie GitHub) ---------- */
  let syn = Object.assign({ tok: '', id: '', t: 0, sig: '', last: 0, j: false }, store.get('syn', {}));
  let synBusy = false, synTm = 0;
  const synSig = () => favs.map((x) => x.id).join(',') + '|' + recent.map((x) => x.id).join(',') + (dirs.list.length ? '|' + JSON.stringify(dirs) : ''); // bez folderów podpis jest taki jak w starszych wersjach
  const synSave = () => store.set('syn', syn);
  store.onChange = () => {
    if (!syn.tok) return;
    const sg = synSig(); if (sg === syn.sig) return;
    syn.sig = sg; syn.t = Date.now(); synSave();
    clearTimeout(synTm); synTm = setTimeout(() => synRun(false), 4000);
  };
  async function synApi(path, opt) {
    const r = await fetch('https://api.github.com' + path, Object.assign({ cache: 'no-store', credentials: 'omit', redirect: 'error', headers: { Authorization: 'Bearer ' + syn.tok, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' } }, opt));
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }
  async function synRun(manual) {
    if (!syn.tok || synBusy) return;
    synBusy = true;
    try {
      if (!syn.id) { const list = await synApi('/gists?per_page=100'); const g = list.find((x) => x.description === 'Radio by Paker sync'); if (g) syn.id = g.id; }
      let remote = null;
      if (syn.id) {
        const g = await synApi('/gists/' + syn.id), f = g.files && g.files['radio-by-paker.json'];
        if (f) remote = JSON.parse(f.truncated ? await (await fetch(f.raw_url)).text() : f.content);
      }
      if (!syn.j) {
        if (remote) {
          const have = new Set((remote.favs || []).map((x) => x.id)), hr = new Set((remote.recent || []).map((x) => x.id));
          favs = (remote.favs || []).concat(favs.filter((x) => !have.has(x.id)));
          recent = (remote.recent || []).concat(recent.filter((x) => !hr.has(x.id))).slice(0, 12);
          dirs = C.joinFolders(remote.dirs, dirs);
          store.set('favs', favs); store.set('recent', recent); saveDirs(); if (view === 'fav') items = favItems(); render();
        }
        syn.j = true; syn.t = Date.now(); syn.sig = synSig();
      }
      if (remote && remote.t > syn.t) {
        favs = Array.isArray(remote.favs) ? remote.favs : []; recent = Array.isArray(remote.recent) ? remote.recent.slice(0, 12) : [];
        if (remote.dirs) dirs = C.folders(remote.dirs); // starsza wersja na innym urządzeniu folderów nie zna i ich nie kasuje
        syn.t = remote.t; syn.sig = synSig(); store.set('favs', favs); store.set('recent', recent); saveDirs();
        if (view === 'fav') { items = favItems(); }
        render(); if (manual) toast(T('Pobrano dane z innego urządzenia.'));
      } else if (!remote || syn.t > remote.t || manual) {
        if (!syn.t) syn.t = Date.now();
        const body = JSON.stringify({ description: 'Radio by Paker sync', public: false, files: { 'radio-by-paker.json': { content: JSON.stringify({ t: syn.t, favs, recent, dirs }) } } });
        if (syn.id) await synApi('/gists/' + syn.id, { method: 'PATCH', body });
        else syn.id = (await synApi('/gists', { method: 'POST', body })).id;
        if (manual) toast(T('Zsynchronizowano.'));
      }
      syn.last = Date.now(); synSave();
    } catch (e) {
      if (manual) toast(T('Synchronizacja nie powiodła się. Sprawdź token.'));
    }
    synBusy = false;
    if (!$('#dlg').hidden && $('#syn')) toolsDlg();
  }
  if (syn.tok) { syn.sig = syn.sig || synSig(); setTimeout(() => synRun(false), 2500); document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - syn.last > 60000) synRun(false); }); }

  function toast(m) { const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 3500); }


  /* ---------- timer snu, historia utworów, własny strumień, kopia ulubionych ---------- */
  let hist = store.get('hist', []); // [{t, id, n, l, title}] najnowsze pierwsze
  function addHistory(st, title) {
    if (hist.length && hist[0].id === st.id && hist[0].title === title) return;
    hist = [{ t: Date.now(), id: st.id, n: st.name, l: st.logo || '', title }].concat(hist).slice(0, 150);
    store.set('hist', hist);
  }
  /* Zapamiętane utwory: {t, id, n, title}, najnowsze pierwsze. Gdy stacja nie podaje tytułu (title: ''), zostaje nazwa stacji i godzina. */
  let songs = [];
  function loadSongs() { let l; try { l = A && A.songs ? JSON.parse(A.songs()) : store.get('songs', []); } catch (e) { l = []; } songs = Array.isArray(l) ? l.filter((x) => x && typeof x.title === 'string') : []; } // Android: tę samą listę zmienia też powiadomienie i samochód
  function saveSongs() { if (A && A.saveSongs) A.saveSongs(JSON.stringify(songs)); else store.set('songs', songs); }
  loadSongs();
  const songAt = (st, title) => (title ? songs.findIndex((x) => x.title.toLowerCase() === title.toLowerCase()) : songs.findIndex((x) => !x.title && x.id === st.id && Date.now() - x.t < 180000));
  const kept = (st, title) => songAt(st, title) >= 0;
  /* Serduszko widać zawsze. Gdy radio stoi, nie ma czego zapamiętać, więc otwiera listę zapamiętanych. */
  const canKeep = () => playing || !!nowTitle;
  const keepOn = () => canKeep() && kept(cur, nowTitle);
  const keepTip = () => T(!canKeep() ? 'Zapamiętane utwory' : keepOn() ? 'Usuń z zapamiętanych' : 'Zapamiętaj utwór');
  function keepSong(st, title, t) {
    loadSongs(); const i = songAt(st, title);
    if (i >= 0) { songs.splice(i, 1); toast(T('Usunięto z zapamiętanych.')); }
    else { songs = [{ t: t || Date.now(), id: st.id, n: st.name, title }].concat(songs).slice(0, 500); toast(title ? T('Zapamiętano:') + ' ' + title : T('Stacja nie podaje tytułu. Zapamiętano nazwę stacji i godzinę.')); }
    saveSongs();
  }
  const songDay = (t) => { try { return new Date(t).toLocaleDateString(LANG, { day: 'numeric', month: 'short', year: 'numeric' }); } catch (e) { return new Date(t).toLocaleDateString(); } };
  function songsDlg() {
    const d = openDialog(T('Zapamiętane utwory'), `<div class="tools songs">
      ${songs.length ? `<div class="row"><button type="button" class="btn s" id="sgc">${T('Kopiuj listę')}</button></div>` : `<p class="mut">${T('Gdy usłyszysz coś fajnego, naciśnij serduszko obok granej stacji. Utwór trafi tutaj.')}</p>`}
      ${songs.map((x, i) => { const s = C.song(x.title); return `<div class="hi"><span class="hn"><b>${esc(s ? s.title : x.title || T('Nieznany utwór'))}</b>${s ? `<em>${esc(s.artist)}</em>` : ''}<i>${esc(x.n)} · ${esc(songDay(x.t))}, ${hhmm(x.t)}</i></span>${x.title ? `<button type="button" class="ic" data-sy="${i}" title="${esc(T('Szukaj w YouTube'))}">${ICO.search}</button><button type="button" class="ic" data-sc="${i}" title="${esc(T('Kopiuj tytuł'))}">${ICO.copy}</button>` : ''}<button type="button" class="ic" data-sd="${i}" title="${esc(T('Usuń z zapamiętanych'))}">${ICO.x}</button></div>`; }).join('')}
    </div>`, 'tl');
    const all = $('#sgc'); if (all) all.onclick = () => copy(songs.map((x) => `${x.title || T('Nieznany utwór')} (${x.n}, ${songDay(x.t)}, ${hhmm(x.t)})`).join('\n'));
    d.querySelectorAll('[data-sy]').forEach((b) => { b.onclick = () => openUrl('https://www.youtube.com/results?search_query=' + encodeURIComponent(songs[+b.dataset.sy].title)); });
    d.querySelectorAll('[data-sc]').forEach((b) => { b.onclick = () => copy(songs[+b.dataset.sc].title); });
    d.querySelectorAll('[data-sd]').forEach((b) => { b.onclick = () => { const i = +b.dataset.sd; songs.splice(i, 1); saveSongs(); renderPlayer(); songsDlg(); const n = document.querySelectorAll('[data-sd]'); (n[Math.min(i, n.length - 1)] || $('#dx')).focus(); }; });
  }
  /* ---------- statystyki słuchania: tylko na tym urządzeniu; na Androidzie liczy je usługa radia (Stats.kt) ---------- */
  const dayOf = (t) => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const statOwn = !(A && A.stats), statOn = () => (statOwn ? store.get('statOn', true) : A.statsOn());
  function statGet() { if (statOwn) return store.get('stat', {}); try { return JSON.parse(A.stats() || '{}'); } catch (e) { return {}; } }
  let statT = Date.now();
  if (statOwn) setInterval(() => { const sec = Math.min(60, Math.round((Date.now() - statT) / 1000)); statT = Date.now(); if (playing && cur && statOn()) store.set('stat', C.statAdd(store.get('stat', {}), dayOf(Date.now()), cur, sec)); }, 15000);
  const span = (sec) => { const m = Math.round(sec / 60), h = Math.floor(m / 60); return sec && !m ? '< 1 ' + T('min') : (h ? num.format(h) + ' h' + (m % 60 ? ' ' : '') : '') + (!h || m % 60 ? m % 60 + ' ' + T('min') : ''); };
  let statDays = 7;
  function statsDlg() {
    const r = C.statSum(statGet(), dayOf(Date.now()), statDays), top = Math.max(1, ...r.bars.map((b) => b.sec)), most = Math.max(1, ...r.list.map((x) => x.sec));
    const label = (b) => { const d = new Date(b.from + 'T12:00:00'); try { return d.toLocaleDateString(LANG, statDays === 7 ? { weekday: 'short' } : statDays === 30 ? { day: 'numeric', month: 'numeric' } : { month: 'short' }); } catch (e) { return b.from.slice(5); } };
    const d = openDialog(T('Statystyki słuchania'), `<div class="tools stats">
      <div class="row">${[[7, '7 dni'], [30, '30 dni'], [365, 'Rok']].map((e) => `<button type="button" class="btn s${statDays === e[0] ? '' : ' off'}" data-sd="${e[0]}" aria-pressed="${statDays === e[0]}">${T(e[1])}</button>`).join('')}</div>
      ${r.sec ? `<p class="sum"><b>${esc(span(r.sec))}</b> <span>${T('słuchania w tym czasie')}</span></p>
      <div class="bars" role="img" aria-label="${esc(r.bars.map((b) => label(b) + ': ' + span(b.sec)).join(', '))}">${r.bars.map((b, i) => `<div title="${esc(label(b) + ': ' + span(b.sec))}"><i style="height:calc((100% - 22px) * ${Math.round(b.sec / top * 1000) / 1000})" data-s="${b.sec}"></i><small>${statDays === 30 && i % 5 ? '' : esc(label(b))}</small></div>`).join('')}</div>
      <h4>${T('Najczęściej słuchane stacje')}</h4>
      ${r.list.slice(0, 15).map((x) => { const s = byId(x.id) || { name: x.name, logo: x.logo, cc: '' }; return `<div class="hi">${logo(s, 'sm')}<span class="hn"><b>${esc(x.name)}</b><u style="width:${Math.max(1, Math.round(x.sec / most * 100))}%"></u></span><span class="ht">${esc(span(x.sec))}</span></div>`; }).join('')}` : `<p class="mut">${T('Jeszcze nic tu nie ma. Włącz stację i posłuchaj.')}</p>`}
      <label class="chk big"><input type="checkbox" id="sto"${statOn() ? ' checked' : ''}><span>${T('Zapisuj statystyki')}</span></label>
      <p class="mut">${T('Statystyki są tylko na tym urządzeniu. Nigdzie ich nie wysyłamy.')}</p>
      ${r.any ? `<div class="row"><button type="button" class="btn s off" id="stc">${T('Wyczyść statystyki')}</button></div>` : ''}</div>`, 'tl');
    d.querySelectorAll('[data-sd]').forEach((b) => { b.onclick = () => { statDays = +b.dataset.sd; statsDlg(); const n = $(`[data-sd="${statDays}"]`); if (n) n.focus(); }; });
    $('#sto').onchange = (e) => { if (statOwn) store.set('statOn', e.target.checked); else A.statsSet(e.target.checked); };
    if ($('#stc')) $('#stc').onclick = () => { if (!confirm(T('Wyczyścić wszystkie statystyki słuchania?'))) return; if (statOwn) store.set('stat', {}); else A.statsClear(); statsDlg(); $('#sto').focus(); };
  }
  let sleepAt = store.get('sleepAt', 0), sleepT = 0;
  /* Ostatnia minuta: coraz ciszej. Na Androidzie robi to usługa radia, a głośnik z przesyłania zostaje przy swojej głośności. */
  const SLEEP_FADE = 60000; let sleepF = 0;
  function sleepLevel(g) { sleepGain = g; if (audio && !castTo) audio.volume = loud(); }
  function sleepArm() {
    clearTimeout(sleepT); clearTimeout(sleepF); sleepT = 0; sleepLevel(1); if (!sleepAt) return;
    sleepT = setTimeout(sleepDone, sleepAt - Date.now()); if (android) return;
    const tick = () => { const g = Math.max(0, Math.min(1, (sleepAt - Date.now()) / SLEEP_FADE)); sleepLevel(g * g); sleepF = setTimeout(tick, 500); };
    sleepF = setTimeout(tick, Math.max(0, sleepAt - SLEEP_FADE - Date.now()));
  }
  function setSleep(min) {
    if (android && A.sleepTimer) A.sleepTimer(min ? min * 60000 : 0);
    sleepAt = min ? Date.now() + min * 60000 : 0; store.set('sleepAt', sleepAt);
    sleepArm(); renderPlayer();
  }
  function sleepDone() {
    sleepAt = 0; store.set('sleepAt', 0);
    if (playing || buffering) stop();
    sleepArm();
    toast(T('Radio wyłączone przez timer snu.')); renderPlayer();
  }
  if (sleepAt) { if (sleepAt <= Date.now()) { sleepAt = 0; store.set('sleepAt', 0); } else sleepArm(); }
  const FLANG = [['pl', 'polish'], ['en', 'english'], ['de', 'german'], ['fr', 'french'], ['es', 'spanish'], ['it', 'italian'], ['pt', 'portuguese'], ['nl', 'dutch'], ['cs', 'czech'], ['sk', 'slovak'], ['uk', 'ukrainian'], ['ru', 'russian'], ['tr', 'turkish'], ['zh', 'chinese']];
  const hhmm = (t) => { const d = new Date(t); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };


  /* ---------- budzik ---------- */
  let alarm = store.get('alarm', null); // {h, m, st}
  function nextAlarmMs(a) { const d = new Date(); d.setHours(a.h, a.m, 0, 0); if (d.getTime() <= Date.now() + 1000) d.setDate(d.getDate() + 1); return d.getTime(); }
  function armAlarm() { if (android && A.alarm) A.alarm(alarm ? nextAlarmMs(alarm) : 0); }
  function setAlarm(a) { alarm = a; store.set('alarm', a); store.set('alarmDay', ''); armAlarm(); }
  setInterval(() => {
    if (!alarm) return;
    const d = new Date(), day = d.toDateString();
    if (d.getHours() === alarm.h && d.getMinutes() === alarm.m && store.get('alarmDay', '') !== day) {
      store.set('alarmDay', day); play(alarm.st); toast(T('Budzik') + ': ' + alarm.st.name); armAlarm();
    }
  }, 15000);
  armAlarm();


  /* ---------- dźwięk: korektor i wyrównanie głośności; nagrywanie (komputer i Android) ---------- */
  const S = window.PakerSound, FLAT = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], canSound = !!S && (desktop || (android && !!A.sounds));
  const PRE = [[T('Płaski'), FLAT], [T('Więcej basu'), [6, 5, 4, 2, 0, 0, 0, 0, 0, 0]], [T('Wokal'), [-2, -2, -1, 1, 3, 4, 3, 1, 0, -1]], [T('Więcej góry'), [0, 0, 0, 0, 0, 1, 2, 4, 5, 6]],
    [T('Impreza'), [5, 5, 3, 0, -1, -1, 1, 3, 4, 4]], [T('Akustycznie'), [2, 3, 2, 1, 1, 0, 1, 2, 2, 1]], [T('Mniej basu'), [-8, -6, -4, -2, 0, 0, 0, 0, 0, 0]], [T('Mowa'), [-8, -6, -3, 0, 2, 4, 4, 2, 0, -3]]];
  // ustawienia ze starszych wersji: cztery nazwy zamiast suwaków
  let snd = store.get('sound', null), sndSt = store.get('soundSt', {});
  if (!snd) { const o = store.get('snd', {}); snd = { g: { bass: PRE[1][1], voice: PRE[2][1], bright: PRE[3][1] }[o.eq] || FLAT, night: false, level: !!o.norm }; }
  const own = () => !!cur && !!sndSt[cur.id], sndNow = () => (own() ? sndSt[cur.id] : snd);
  function setSnd(x) {
    const v = Object.assign({}, sndNow(), x);
    if (own()) { sndSt[cur.id] = v; store.set('soundSt', sndSt); } else { snd = v; store.set('sound', snd); }
    applySound();
  }
  var chain = null; // var: używa go też odtwarzacz wyżej
  function applySound() {
    if (!canSound) return;
    if (android) { A.sounds(JSON.stringify({ all: snd, st: sndSt })); return; }
    const v = sndNow();
    if (!chain) { if (!v.night && !v.level && v.g.every((x) => !x)) return; try { chain = new S.Chain(); } catch (e) { chain = null; return; } if (ghost) chain.add(ghost); }
    chain.add(audio); if (!ghost || playing) { chain.set(v); chain.lev.fresh(); } // przy zmianie stacji poczeka, aż nowa zagra
    if (chain.ctx.state === 'suspended') chain.ctx.resume();
  }
  if (android) applySound(); // usługa zna ustawienia, zanim ktoś włączy radio w samochodzie
  function soundDlg() {
    const v = sndNow(), old = $('.sbody'), at = old ? old.scrollTop : 0, ck = (id, on, n, h) => `<label class="chk big"><input type="checkbox" id="${id}"${on ? ' checked' : ''}><span>${esc(n)}${h ? `<small>${esc(h)}</small>` : ''}</span></label>`;
    const d = openDialog(T('Dźwięk'), `<div class="tools sbody">
      ${cur ? ck('s-own', own(), T('Osobno dla stacji') + ': ' + cur.name, T('Ta stacja zapamięta swoje ustawienia, inne zostaną bez zmian.')) : ''}
      <h4>${T('Korektor')}</h4><div class="eqz">${S.F.map((f, i) => `<label><input type="range" min="-12" max="12" step="0.5" value="${v.g[i]}" data-eq="${i}" aria-label="${f} Hz">${f < 1000 ? f : f / 1000 + 'k'}</label>`).join('')}</div>
      <div class="row">${PRE.map((x, i) => { const on = String(x[1]) === String(v.g); return `<button type="button" class="btn s${on ? '' : ' off'}" data-pre="${i}" aria-pressed="${on}">${esc(x[0])}</button>`; }).join('')}</div>
      <div class="row"><button type="button" class="btn s off" id="s-prof">${T('Wczytaj profil słuchawek')}</button></div><p class="mut">${T('Plik AutoEq albo Equalizer APO dla Twojego modelu słuchawek.')}</p>
      <h4>${T('Głośność')}</h4>${ck('s-lev', v.level, T('Równa głośność stacji'), T('Każda stacja gra podobnie głośno.'))}${ck('s-ngt', v.night, T('Tryb nocny'), T('Ścisza głośne fragmenty i podbija ciche.'))}
      ${desktop ? `<h4>${T('Zmiana stacji')}</h4>${ck('s-smo', smooth, T('Płynna zmiana stacji'), T('Poprzednia stacja gra, dopóki nowa się nie połączy.'))}` : ''}
      ${castTo ? `<p class="mut">${T('Podczas przesyłania na inne urządzenie dźwięk ustawia się na tym urządzeniu.')}</p>` : ''}
    </div>`, 'snd'), again = (sel) => { soundDlg(); const x = $(sel); if (x) x.focus({ preventScroll: true }); };
    $('.sbody').scrollTop = at;
    if (cur) $('#s-own').onchange = (e) => { if (e.target.checked) { sndSt[cur.id] = Object.assign({}, snd); const k = Object.keys(sndSt); if (k.length > 300) delete sndSt[k[0]]; } else delete sndSt[cur.id]; store.set('soundSt', sndSt); applySound(); again('#s-own'); };
    d.querySelectorAll('[data-eq]').forEach((x) => { const i = +x.dataset.eq; x.oninput = () => { const g = sndNow().g.slice(); g[i] = +x.value; setSnd({ g }); }; x.onchange = () => again(`[data-eq="${i}"]`); });
    d.querySelectorAll('[data-pre]').forEach((x) => { x.onclick = () => { setSnd({ g: PRE[+x.dataset.pre][1].slice() }); again(`[data-pre="${x.dataset.pre}"]`); }; });
    $('#s-lev').onchange = (e) => setSnd({ level: e.target.checked }); $('#s-ngt').onchange = (e) => setSnd({ night: e.target.checked });
    if (desktop) $('#s-smo').onchange = (e) => { smooth = e.target.checked; store.set('smooth', smooth); };
    $('#s-prof').onclick = () => {
      const i = document.createElement('input'); i.type = 'file'; i.hidden = true; if (desktop) i.accept = '.txt'; document.body.append(i); i.addEventListener('cancel', () => i.remove());
      i.onchange = async () => { const f = i.files[0]; i.remove(); if (!f) return; const g = f.size < 1e6 ? S.readProfile(await new Response(f).text()) : null; if (!g) { toast(T('To nie jest profil słuchawek.')); return; } setSnd({ g }); if ($('.sbody')) again('#s-prof'); toast(T('Wczytano profil:') + ' ' + f.name.replace(/\.[^.]*$/, '')); };
      i.click();
    };
  }

  /* ---------- pełny ekran: duża okładka albo logo, tytuł i kolory z obrazka ---------- */
  let tint = { k: '', v: null }, fullKey = '';
  function tints(src, name) {
    const h = hue(name), plain = [`hsl(${h}, 50%, 30%)`, `hsl(${(h + 40) % 360}, 50%, 14%)`]; if (!src) return Promise.resolve(plain); if (tint.k === src) return Promise.resolve(tint.v || plain);
    return new Promise((ok) => {
      const im = new Image(), end = (v) => { tint = { k: src, v }; ok(v || plain); }; im.crossOrigin = 'anonymous'; im.referrerPolicy = 'no-referrer'; im.onerror = () => end(null); // serwer nie pozwala czytać obrazka: kolor z nazwy stacji
      im.onload = () => {
        try {
          const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'); x.drawImage(im, 0, 0, 32, 32); const p = x.getImageData(0, 0, 32, 32).data, b = Array.from({ length: 18 }, () => [0, 0, 0]);
          for (let i = 0; i < p.length; i += 4) { if (p[i + 3] < 128) continue; const r = p[i] / 255, g = p[i + 1] / 255, u = p[i + 2] / 255, mx = Math.max(r, g, u), w = mx - Math.min(r, g, u); if (w < 0.1) continue; const q = (mx === r ? (g - u) / w + 6 : mx === g ? (u - r) / w + 2 : (r - g) / w + 4) * 60 % 360, k = b[Math.floor(q / 20)]; k[0] += w; k[1] += q * w; k[2] += w * w; }
          const o = b.filter((k) => k[0] > 6).sort((m, n) => n[0] - m[0]).map((k) => [Math.round(k[1] / k[0]), Math.round(Math.min(70, 25 + k[2] / k[0] * 70))]);
          end(o.length ? [`hsl(${o[0][0]}, ${o[0][1]}%, 26%)`, `hsl(${(o[1] || o[0])[0]}, ${(o[1] || o[0])[1]}%, 12%)`] : null);
        } catch (e) { end(null); }
      };
      im.src = src;
    });
  }
  function fullDlg() { if (!cur) return; fullKey = ''; openDialog(cur.name, '<div class="fbody"></div>', 'full'); fullDraw(); const b = $('.full .main'); if (b) b.focus(); }
  function fullDraw() {
    const box = $('#dlg .full'); if (!box) return; if (!cur) { closeDialog(); return; }
    const art = coverNow() ? cover : '', on = playing || buffering, fav = favSet().has(cur.id), k = [cur.id, art, nowTitle, playing, buffering, weak, fav, kept(cur, nowTitle), canDodge() && dodgeText()].join('|'); if (k === fullKey) return; fullKey = k;
    const f = document.activeElement && box.contains(document.activeElement) ? document.activeElement.dataset.f : '', state = buffering && !playing ? T(weak ? 'Słaby zasięg, łączę ponownie…' : 'Łączenie…') : playing ? T('Na żywo') : '';
    const b = (n, i, t, c) => `<button type="button" class="${c || 'ic'}" data-f="${n}" title="${esc(t)}" aria-label="${esc(t)}">${ICO[i]}</button>`;
    box.querySelector('.fbody').innerHTML = `${logo(art ? Object.assign({}, cur, { logo: art }) : cur, 'huge')}<div class="ftx">${state ? `<i class="st8${playing ? ' on' : ''}">${esc(state)}</i>` : ''}<h2>${esc(nowTitle || cur.name)}</h2><p>${esc(nowTitle ? cur.name : sub(cur))}</p>
      <div class="ctl">${b('prev', 'prev', T('Poprzednia stacja'))}${b('pl', on ? 'stop' : 'play', T(on ? 'Zatrzymaj' : 'Odtwórz'), 'main' + (buffering && !playing ? ' wait' : ''))}${b('next', 'next', T('Następna stacja'))}</div>
      <div class="ctl">${b('fav', 'star', T(fav ? 'Usuń z ulubionych' : 'Dodaj do ulubionych'), 'ic fav' + (fav ? ' on' : ''))}${b('song', 'heart', keepTip(), 'ic song' + (keepOn() ? ' on' : ''))}${canSound ? b('snd', 'eq', T('Dźwięk')) : ''}</div>${canDodge() ? `<div class="ctl"><button type="button" class="ad${dodge ? ' on' : ''}${dodgeBusy ? ' wait' : ''}" data-f="ad">${dodge ? ICO.back : ICO.flee}<span>${esc(dodgeText())}</span></button></div>` : ''}${art ? `<small>${T('Okładka: MusicBrainz, Cover Art Archive')}</small>` : ''}</div>`;
    const does = { prev: () => step(-1), next: () => step(1), pl: toggle, fav: () => toggleFav(cur, true), song: () => { if (!canKeep()) { songsDlg(); return; } keepSong(cur, nowTitle); renderPlayer(); }, snd: soundDlg, ad: dodgeAd };
    box.querySelectorAll('[data-f]').forEach((x) => { x.onclick = does[x.dataset.f]; }); const x = f && box.querySelector(`[data-f="${f}"]`); if (x) x.focus();
    tints(art || logoUrl(cur), cur.name).then((c) => { if (!box.isConnected) return; box.style.setProperty('--c1', c[0]); box.style.setProperty('--c2', c[1]); });
  }
  /* Chromecast (komputer) i przesyłanie z przeglądarki (Chrome: Chromecast, Safari: AirPlay) */
  let castTo = null, castDevs = [], castAt = 0; // castAt: telefon jeszcze przez chwilę zgłasza dźwięk, który właśnie wyłączamy
  /* Komputer: Chromecast; Android: Chromecast i DLNA. Na telefonie głośność urządzenia zostaje taka, jaka była, dopóki ktoś jej nie zmieni. */
  const K = desktop && D.castScan ? { scan: () => D.castScan(), play: (h, u, s) => { D.castPlay(h, u, s.name, logoUrl(s), s.codec || ''); D.castVolume(h, volume); }, stop: (h) => D.castStop(h), volume: (h, v) => D.castVolume(h, v) }
    : android && A.castScan ? { scan: () => A.castScan(), play: (h, u, s) => A.castPlay(h, u, s.name, logoUrl(s), s.codec || '', JSON.stringify(s)), stop: () => A.castStop(), volume: (h, v) => A.castVolume(v) } : null;
  function hush() { dropGhost(); if (android) A.stop(); else stopAudio(); }
  const webCast = web && audio && ((audio.remote && audio.remote.prompt) || audio.webkitShowPlaybackTargetPicker);
  function onCast(o) {
    if (o.devices) castDevs = o.devices;
    if ((o.error || o.ended) && castTo) { castTo = null; active = false; playing = false; buffering = false; if (o.error) toast(T('Nie udało się przesłać.')); renderPlayer(); markPlaying(); if ($('#cl') && !$('#dlg').hidden) castDlg(); }
    const cl = $('#cl'); if (cl && !$('#dlg').hidden) drawCast(cl);
  }
  if (desktop && D.onCast) D.onCast(onCast);
  window.Radio.onCast = (json) => { try { onCast(JSON.parse(json)); } catch (e) { /* brak */ } };
  function castDlg() {
    openDialog(T('Przesyłanie'), `<div class="tools"><div class="row" id="cl"></div>
      ${castTo ? `<p class="mut">${T('Odtwarzanie na:')} <b>${esc(castTo.name)}</b></p><div class="row"><button type="button" class="btn s off" id="cx">${T('Zakończ przesyłanie')}</button></div>` : ''}
      <p class="mut">${T('Telefon lub komputer i głośnik muszą być w tej samej sieci Wi-Fi.')}</p></div>`);
    drawCast($('#cl')); K.scan();
    const cx = $('#cx'); if (cx) cx.onclick = () => { stopCast(); closeDialog(); };
  }
  function drawCast(el) {
    el.innerHTML = castDevs.length ? castDevs.map((d) => `<button type="button" class="btn s${castTo && castTo.host === d.host ? '' : ' off'}" data-ch="${esc(d.host)}">${esc(d.name)}</button>`).join('') : `<span class="mut">${T(android ? 'Szukam urządzeń Chromecast i DLNA…' : 'Szukam urządzeń Chromecast…')}</span>`;
    el.querySelectorAll('[data-ch]').forEach((b) => { b.onclick = () => { const d = castDevs.find((x) => x.host === b.dataset.ch); if (d) startCast(d); }; });
  }
  function startCast(d) {
    castTo = { host: d.host, name: d.name };
    if (cur) { hush(); playing = true; buffering = false; start(cur.url); }
    closeDialog(); renderPlayer(); toast(T('Odtwarzanie na:') + ' ' + d.name);
  }
  function stopCast() {
    if (!castTo) return;
    K.stop(castTo.host); castTo = null; active = false; playing = false; renderPlayer(); markPlaying();
  }
  let recSt = { on: false, file: '', bytes: 0 };
  const canRec = android ? !!A.recStart : desktop && !!D.onRec;
  function onRec(o) {
    recSt = Object.assign({ on: false, file: '', bytes: 0 }, o);
    if (o && o.error) toast(o.error === 2 ? T('Tej stacji (HLS) nie można nagrywać.') : o.error === 3 ? T('Tej stacji nie można teraz nagrać.') : o.error === 4 ? T('Nagrywanie przerwane, sprawdź wolne miejsce.') : T('Nie udało się rozpocząć nagrywania.'));
    else if (android && o) toast((o.on ? T('Nagrywanie') + ':' : T('Nagranie zapisane:')) + ' ' + o.file);
    if (!$('#dlg').hidden && $('#rc')) toolsDlg();
  }
  if (desktop && canRec) D.onRec(onRec);
  window.Radio.onRec = (json) => { try { onRec(JSON.parse(json)); } catch (e) { /* brak */ } };
  if (android && canRec) try { recSt = Object.assign(recSt, JSON.parse(A.recState())); } catch (e) { /* bez nagrania */ }

  /* ---------- Telepilot: kod QR, który zamienia drugi telefon w pilota ---------- */
  const canPilot = !!((D && D.pilot) || (A && A.pilot)); let pilotAt = 0, pilotT = 0;
  const pilotSt = async () => (D ? D.pilotState() : JSON.parse(A.pilotState()));
  function qrLib() { return window.qrcode ? Promise.resolve() : new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'lib/qrcode.js'; s.onload = ok; s.onerror = no; document.head.append(s); }); }
  async function pilotDlg() {
    clearTimeout(pilotT); await qrLib(); const o = await pilotSt(), u = o.urls[pilotAt % (o.urls.length || 1)] || '';
    const d = openDialog(T('Telepilot'), `<div class="tools pilot"><p>${T('Steruj radiem z drugiego telefonu, bez instalowania czegokolwiek. W samochodzie stację zmieni pasażer.')}</p>
      <label class="row"><input type="checkbox" id="tp-po"${o.on ? ' checked' : ''}> ${T('Włącz Telepilot')}</label>
      ${o.on && u ? `<div class="pq"><canvas id="tp-pc" role="img" aria-label="${esc(T('Kod QR'))}"></canvas><div><p>${T('Zeskanuj kod aparatem drugiego telefonu i otwórz link. Oba urządzenia muszą być w tej samej sieci Wi-Fi.')}</p><p class="mut" id="tp-pu">${o.used ? T('Telepilot jest używany.') : T('Czekam na telefon…')}</p></div></div>
      <div class="row"><button type="button" class="btn s" id="tp-pcp">${T('Kopiuj link')}</button><button type="button" class="btn s" id="tp-pn">${T('Nowy kod')}</button>${o.urls.length > 1 ? `<button type="button" class="btn s" id="tp-pa">${T('Inna sieć')}</button>` : ''}</div>` : o.on ? `<p>${T('Połącz się z siecią Wi-Fi albo włącz w telefonie hotspot.')}</p><div class="row"><button type="button" class="btn s" id="tp-pr">${T('Sprawdź ponownie')}</button></div>` : ''}
      ${android ? `<p class="mut">${T('W samochodzie bez Wi-Fi: włącz hotspot w telefonie z radiem i połącz z nim drugi telefon.')}</p>` : ''}<p class="mut">${T('Nowy kod odłącza telefony, które zeskanowały poprzedni.')}</p></div>`, 'tl');
    const cv = $('#tp-pc'); if (cv) { const q = window.qrcode(0, 'M'); q.addData(u); q.make(); const n = q.getModuleCount(), z = 6; cv.width = cv.height = (n + 8) * z; const x = cv.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.width); x.fillStyle = '#000'; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (q.isDark(i, j)) x.fillRect((j + 4) * z, (i + 4) * z, z, z); }
    const again = (id) => { pilotDlg().then(() => { const b = $(id); if (b) b.focus(); }); };
    $('#tp-po').onchange = async (e) => { const on = e.target.checked; if (D) await D.pilot(on); else A.pilot(on); again('#tp-po'); };
    if ($('#tp-pcp')) $('#tp-pcp').onclick = () => copy(u); if ($('#tp-pn')) $('#tp-pn').onclick = async () => { if (D) await D.pilot(true, true); else A.pilotNew(); again('#tp-pn'); };
    if ($('#tp-pa')) $('#tp-pa').onclick = () => { pilotAt++; again('#tp-pa'); }; if ($('#tp-pr')) $('#tp-pr').onclick = () => again('#tp-pr');
    (function watch() { pilotT = setTimeout(async () => { const p = $('#tp-pu'); if (!p || $('#dlg').hidden) return; const s = await pilotSt(); p.textContent = s.used ? T('Telepilot jest używany.') : T('Czekam na telefon…'); watch(); }, 2000); })();
    return d;
  }

  /* Pasek radia nad innymi aplikacjami (Android): '' gdy urządzenie go nie ma, inaczej 'on' albo 'off' */
  /* Android nie dał zgody na pasek nad mapą: jak ją odblokować. Powrót z „Informacji o aplikacji” sam otwiera ekran zgody jeszcze raz. */
  function unlockDlg() {
    $('#toast').hidden = true;
    openDialog(T('Radio nad mapą'), `<div class="tools unlock"><p>${T('Zgoda jest nadal wyłączona. Jeśli przełącznik był szary albo Android odmówił dostępu, system ją blokuje, bo radio nie pochodzi ze sklepu. Wystarczy odblokować to raz:')}</p>
      <ol><li>${T('Dotknij poniżej „Informacje o aplikacji”.')}</li><li>${T('Dotknij ⋮ w górnym rogu i wybierz „Zezwól na ustawienia z ograniczeniami”.')}</li><li>${T('Wróć tutaj: radio samo otworzy ponownie ekran zgody.')}</li></ol>
      <p class="mut">${T('Nie ma tej opcji? Najpierw dotknij szarego przełącznika na ekranie zgody.')}</p>
      <div class="row"><button type="button" class="btn" id="fli">${T('Informacje o aplikacji')}</button><button type="button" class="btn s off" id="fll">${T('Później')}</button></div></div>`, 'tl');
    $('#fli').onclick = () => A.floatUnlock(); $('#fll').onclick = toolsDlg; $('#fli').focus();
  }
  const floatState = () => { try { return A && A.floatState ? A.floatState() : ''; } catch (e) { return ''; } };
  window.PakerMoreSettings = () => toolsDlg(); // „Ustawienia programu” w menu pod kołem zębatym
  function toolsDlg() {
    const left = sleepAt ? Math.max(1, Math.ceil((sleepAt - Date.now()) / 60000)) : 0;
    const d = openDialog(T('Narzędzia'), `<div class="tools">
      <div class="row"><button type="button" class="btn s" id="hw">${T('Jak to działa')}</button><button type="button" class="btn s" id="sgs">${T('Zapamiętane utwory')}${songs.length ? ` (${num.format(songs.length)})` : ''}</button><button type="button" class="btn s" id="sts">${T('Statystyki słuchania')}</button>${canPilot ? `<button type="button" class="btn s" id="tp">${T('Telepilot')}</button>` : ''}</div>
      <h4>${T('Wielkość kafelków i napisów')}</h4>
      <div class="row">${[[1, 'Zwykła'], [2, 'Duża'], [3, 'Bardzo duża']].map((e) => `<button type="button" class="btn s${size === e[0] ? '' : ' off'}" data-sz="${e[0]}" aria-pressed="${size === e[0]}">${T(e[1])}</button>`).join('')}</div>
      <h4>${T('Układ stacji')}</h4>
      <div class="row">${LAYS().map((e) => `<button type="button" class="btn s${lay === e[0] ? '' : ' off'}" data-ly="${e[0]}" aria-pressed="${lay === e[0]}">${e[1]}</button>`).join('')}</div>
      <p class="mut">${T('Samochodowy: duży obraz tego, co gra, a obok lista stacji.')}</p>
      ${floatState() ? `<h4>${T('Radio nad mapą')}</h4><label class="chk big"><input type="checkbox" id="flo"${floatState() === 'on' ? ' checked' : ''}><span>${T('Mały pasek radia nad mapą i innymi aplikacjami')}</span></label><p class="mut">${T('Pojawia się, gdy radio gra, a na ekranie jest inna aplikacja. Dotknij kółka, aby je rozwinąć, albo przesuń je w inne miejsce.')}</p>` : ''}
      ${A && A.widgetAdd && floatState() ? `<h4>${T('Widżet na ekranie głównym')}</h4><div class="row"><button type="button" class="btn s" id="wga">${T('Dodaj widżet')}</button></div><p class="mut">${T('Pokazuje stację i utwór, ma trzy przyciski i Twoje ulubione stacje.')}</p>` : ''}
      <h4>${T('Timer snu')}</h4>
      <div class="row">${[15, 30, 60, 90].map((m) => `<button type="button" class="btn s" data-sl="${m}">${m} ${T('min')}</button>`).join('')}${sleepAt ? `<button type="button" class="btn s off" data-sl="0">${T('Wyłącz timer')}</button>` : ''}</div>
      ${sleepAt ? `<p class="mut">${T('Radio wyłączy się za')} ${left} ${T('min')}. ${T('W ostatniej minucie będzie coraz ciszej.')}</p>` : ''}
      <h4>${T('Budzik')}</h4>
      <div class="row"><input id="al" type="time" value="${alarm ? String(alarm.h).padStart(2, '0') + ':' + String(alarm.m).padStart(2, '0') : '07:00'}"><button type="button" class="btn s" id="as">${T('Ustaw budzik')}</button>${alarm ? `<button type="button" class="btn s off" id="ax">${T('Wyłącz budzik')}</button>` : ''}</div>
      <p class="mut">${alarm ? `${T('Budzik gra stację:')} ${esc(alarm.st.name)}` : T('Budzik włączy aktualną stację codziennie o wybranej godzinie.')}</p>
      ${K ? `<h4>${T('Przesyłanie')}</h4><div class="row"><button type="button" class="btn s" id="ct2">${T('Prześlij na urządzenie')}</button></div>` : ''}
      ${webCast ? `<h4>${T('Przesyłanie')}</h4><div class="row"><button type="button" class="btn s" id="wc">${T('Prześlij na urządzenie')}</button></div>` : ''}
      ${canSound ? `<h4>${T('Dźwięk')}</h4>
      <div class="row"><button type="button" class="btn s" id="sdl">${T('Korektor i głośność')}</button></div>` : ''}
      ${desktop && D.tsOpen ? `<h4>${T('Cofanie transmisji')}</h4>
      <div class="row"><label class="chk"><input type="checkbox" id="tsc"${tsOn ? ' checked' : ''}> ${T('Włącz bufor (pauza i cofanie)')}</label></div>
      ${tsOn && cur && !cur.hls ? `<div class="row" id="tsb">${[30, 120, 600].map((n) => `<button type="button" class="btn s" data-tb="${n}">−${n < 60 ? n + ' s' : n / 60 + ' ' + T('min')}</button>`).join('')}<button type="button" class="btn s${tsBehind ? '' : ' off'}" data-tb="0">${T('Na żywo')}</button></div>
      <p class="mut">${tsBehind ? T('Opóźnienie:') + ' ' + tsBehind + ' s' : T('Słuchasz na żywo. Przycisk pauzy zatrzymuje transmisję bez utraty dźwięku.')}</p>` : `<p class="mut">${T('Po włączeniu przycisk pauzy zatrzymuje transmisję bez utraty dźwięku, a przyciski pozwalają cofnąć się nawet o 10 minut.')}</p>`}` : ''}
      ${canRec && cur && !cur.hls && !castTo ? `<h4>${T('Nagrywanie')}</h4>
      <div class="row"><button type="button" class="btn s${recSt.on ? ' off' : ''}" id="rc">${recSt.on ? T('Zatrzymaj nagrywanie') : T('Nagrywaj stację')}</button>${recSt.file ? `<button type="button" class="btn s off" id="rf">${android ? T('Odtwórz nagranie') : T('Pokaż plik')}</button>` : ''}</div>
      <p class="mut">${recSt.file ? esc(recSt.file) : T('Nagranie trafia do folderu Muzyka/Radio by Paker.')}</p>
      <p class="mut">${T('Nagrywaj tylko na własny użytek. Nie publikuj nagrań bez zgody.')}</p>` : ''}
      <h4>${T('Filtry')}</h4>
      <div class="row"><select id="fl"><option value="">${T('Dowolny język')}</option>${FLANG.map((c) => `<option value="${c[1]}"${flt.lang === c[1] ? ' selected' : ''}>${esc(I.NAMES[c[0]])}</option>`).join('')}</select>
      <select id="fb"><option value="0">${T('Dowolna jakość')}</option>${[64, 128, 192].map((b) => `<option value="${b}"${flt.br === b ? ' selected' : ''}>≥ ${b} kb/s</option>`).join('')}</select></div>
      <div class="row">${cur && cur.tags && cur.tags[0] ? `<button type="button" class="btn s" id="sm">${T('Podobne stacje')}</button>` : ''}<button type="button" class="btn s" id="ro">${reorder ? T('Zakończ zmianę kolejności') : T('Zmień kolejność ulubionych')}</button><button type="button" class="btn s" id="dd">${T('Foldery ulubionych')}</button></div>
      ${recent.length ? `<h4>${T('Ostatnio słuchane')}</h4><div id="rh">${recentRow(recent)}</div>` : ''}
      <h4>${T('Historia utworów')}</h4>
      <div class="hist">${hist.length ? hist.slice(0, 30).map((h, i) => `<div class="hi"><span class="ht">${hhmm(h.t)}</span><span class="hn"><b>${esc(h.title)}</b><i>${esc(h.n)}</i></span><button type="button" class="ic song${kept(h, h.title) ? ' on' : ''}" data-ks="${i}" title="${esc(T(kept(h, h.title) ? 'Usuń z zapamiętanych' : 'Zapamiętaj utwór'))}">${ICO.heart}</button><button type="button" class="ic" data-yt="${i}" title="${esc(T('Szukaj w YouTube'))}">${ICO.search}</button><button type="button" class="ic" data-cp="${i}" title="${esc(T('Kopiuj tytuł'))}">${ICO.copy}</button></div>`).join('') : `<p class="mut">${T('Brak historii – utwory pojawią się tu, gdy stacja poda tytuł.')}</p>`}</div>
      ${android && A.setReserve ? `<h4>${T('Słaby zasięg')}</h4><label class="row"><input type="checkbox" id="rsv"${store.get('reserve', false) ? ' checked' : ''}> ${T('Większy zapas dźwięku (stacja włącza się kilka sekund dłużej)')}</label>` : ''}
      <h4>${T('Okładki płyt')}</h4><label class="row"><input type="checkbox" id="cov"${covers ? ' checked' : ''}> ${T('Pokazuj okładkę granego utworu (tytuł jest wysyłany do bazy MusicBrainz)')}</label>
      <h4>${T('Własny strumień')}</h4>
      <label class="row"><input type="checkbox" id="allow-http"> Zezwalaj na nieszyfrowane stacje HTTP</label><div class="row"><input id="cn" placeholder="${esc(T('Nazwa stacji'))}"><input id="cu" placeholder="https://…"><button type="button" class="btn s" id="ca">${T('Dodaj do ulubionych')}</button></div>
      <h4>${T('Synchronizacja')}</h4>
      ${syn.tok ? `<p class="mut" id="syn">${T('Synchronizacja włączona.')}${syn.last ? ' ' + hhmm(syn.last) : ''}</p>
      <div class="row"><button type="button" class="btn s" id="sy1">${T('Synchronizuj teraz')}</button><button type="button" class="btn s off" id="sy0">${T('Wyłącz synchronizację')}</button></div>`
      : `<p class="mut">${T('Ulubione i ostatnie stacje trafią do prywatnego Gista na Twoim koncie GitHub i pojawią się na innych urządzeniach. Utwórz token z uprawnieniem „gist” i wklej go tutaj na każdym urządzeniu.')}</p>
      <div class="row"><button type="button" class="btn s" id="syt">${T('Utwórz token')}</button><input id="syk" type="password" autocomplete="off" placeholder="${esc(T('Token GitHub'))}"><button type="button" class="btn s" id="sy2">${T('Włącz synchronizację')}</button></div>`}
      <h4>${T('Kopia ulubionych')}</h4>
      <textarea id="bk" rows="3" placeholder="${esc(T('Wklej tu skopiowane ulubione'))}"></textarea>
      <div class="row"><button type="button" class="btn s" id="bc">${T('Skopiuj ulubione')}</button><button type="button" class="btn s" id="bl">${T('Wczytaj ulubione')}</button></div>
    </div>`, 'tl');
    d.querySelectorAll('[data-sl]').forEach((b) => { b.onclick = () => { setSleep(+b.dataset.sl); toolsDlg(); }; });
    $('#sts').onclick = statsDlg; if ($('#wga')) $('#wga').onclick = () => { if (!A.widgetAdd()) toast(T('Przytrzymaj palec na ekranie głównym telefonu i wybierz Widżety.')); };
    if ($('#flo')) $('#flo').onchange = (e) => { const on = e.target.checked; if (on && !A.floatAllowed()) toast(T('Włącz zgodę na wyświetlanie nad innymi aplikacjami.')); A.setFloat(on); };
    d.querySelectorAll('[data-ly]').forEach((b) => { b.onclick = () => { changeLay(+b.dataset.ly); toolsDlg(); const n = document.querySelector(`[data-ly="${lay}"]`); if (n) n.focus(); }; });
    d.querySelectorAll('[data-sz]').forEach((b) => { b.onclick = () => { setSize(+b.dataset.sz); page = 0; render(); renderPlayer(); toolsDlg(); const n = document.querySelector(`[data-sz="${size}"]`); if (n) n.focus(); }; });
    $('#sgs').onclick = songsDlg; if ($('#tp')) $('#tp').onclick = pilotDlg;
    d.querySelectorAll('[data-ks]').forEach((b) => { b.onclick = () => { const h = hist[+b.dataset.ks]; keepSong({ id: h.id, name: h.n }, h.title, h.t); d.querySelectorAll('[data-ks]').forEach((x) => { const g = hist[+x.dataset.ks], on = kept(g, g.title); x.classList.toggle('on', on); x.title = T(on ? 'Usuń z zapamiętanych' : 'Zapamiętaj utwór'); }); $('#sgs').textContent = T('Zapamiętane utwory') + (songs.length ? ` (${num.format(songs.length)})` : ''); renderPlayer(); }; });
    d.querySelectorAll('[data-yt]').forEach((b) => { b.onclick = () => openUrl('https://www.youtube.com/results?search_query=' + encodeURIComponent(hist[+b.dataset.yt].title)); });
    d.querySelectorAll('[data-cp]').forEach((b) => { b.onclick = () => copy(hist[+b.dataset.cp].title); });
    if ($('#sdl')) $('#sdl').onclick = soundDlg;
    const tc = $('#tsc'); if (tc) tc.onchange = () => { tsOn = tc.checked; store.set('ts', tsOn); if (!tsOn && D.tsStop) D.tsStop(); if (cur && (playing || buffering)) start(cur.url); toolsDlg(); };
    document.querySelectorAll('[data-tb]').forEach((b) => { b.onclick = () => { const n = +b.dataset.tb; tsSeek(n === 0 ? 0 : tsBehind + n); }; });
    $('#cov').onchange = (e) => { covers = e.target.checked; store.set('covers', covers); if (A && A.setCovers) A.setCovers(covers); if (covers) findCover(nowTitle); else cover = ''; renderPlayer(); mediaSession(); };
    const ct2 = $('#ct2'); if (ct2) ct2.onclick = castDlg;
    const wc = $('#wc'); if (wc) wc.onclick = () => { try { if (audio.remote && audio.remote.prompt) audio.remote.prompt().catch(() => toast(T('Nie udało się przesłać.'))); else audio.webkitShowPlaybackTargetPicker(); } catch (e) { toast(T('Nie udało się przesłać.')); } };
    const rc = $('#rc'); if (rc) rc.onclick = () => { if (recSt.on) (android ? A : D).recStop(); else if (!android) D.recStart(cur.url, cur.name); else if (playing) A.recStart(); else toast(T('Najpierw włącz stację.')); };
    const rf = $('#rf'); if (rf) rf.onclick = () => { if (android) A.recPlay(); else D.showFile(recSt.file); };
    $('#as').onclick = () => {
      const st = cur || recent[0] || favs[0];
      if (!st) { toast(T('Najpierw wybierz stację.')); return; }
      const v = ($('#al').value || '07:00').split(':');
      setAlarm({ h: +v[0], m: +v[1], st }); toolsDlg();
    };
    const ax = $('#ax'); if (ax) ax.onclick = () => { setAlarm(null); toolsDlg(); };
    const applyF = () => { flt = { lang: $('#fl').value, br: +$('#fb').value }; store.set('flt', flt); page = 0; if (view !== 'fav') load(false); };
    $('#fl').onchange = applyF; $('#fb').onchange = applyF;
    const sm = $('#sm'); if (sm) sm.onclick = () => { tag = cur.tags[0]; view = 'world'; page = 0; closeDialog(); renderTabs(); load(false); };
    $('#hw').onclick = () => howTo(1); $('#dd').onclick = dirsDlg;
    const rh = $('#rh'); if (rh) rh.onclick = (e) => { if (playRecent(e)) closeDialog(); };
    $('#ro').onclick = () => { reorder = !reorder; closeDialog(); if (reorder) { view = 'fav'; page = 0; if (!dir && dirs.list.length) openDir('*'); items = favItems(); renderTabs(); toast(T('Strzałkami na stacjach zmienisz kolejność ulubionych.')); } render(); };
    const rv = $('#rsv'); if (rv) rv.onchange = () => { store.set('reserve', rv.checked); A.setReserve(rv.checked ? 20000 : 0); if (cur && (playing || buffering)) play(cur); };
    const ah = $('#allow-http'); if (ah) {
      ah.parentElement.hidden = web; ah.checked = allowHttp;
      ah.parentElement.lastChild.textContent = ' ' + T('Zezwalaj na nieszyfrowane stacje HTTP');
      ah.onchange = () => {
        allowHttp = ah.checked; store.set('allowHttpStreams', allowHttp); if (A && A.setHttpAllowed) A.setHttpAllowed(allowHttp);
        if (!allowHttp) { if (D && D.recStop) D.recStop(); if (cur && /^http:/i.test(cur.url)) stop(); }
      };
    }
    $('#ca').onclick = () => {
      const url = $('#cu').value.trim(), name = $('#cn').value.trim();
      if (!C.streamUrl(url, true)) { toast(T('Podaj poprawny adres http lub https.')); return; }
      let h = 0; for (const ch of url) h = (h * 31 + ch.charCodeAt(0)) | 0;
      const st = { id: 'c-' + Math.abs(h).toString(36), name: name || url.replace(/^https?:\/\//i, '').split('/')[0], url, logo: '', home: '', cc: '', country: '', tags: [], codec: '', br: 0, hls: /\.m3u8(\?|$)/i.test(url), ok: true, custom: true };
      if (!favs.some((x) => x.id === st.id)) { favs = [st].concat(favs); saveFavs(); }
      closeDialog(); toast(T('Dodano do ulubionych.')); if (view === 'fav') { items = favItems(); render(); }
    };
    $('#bc').onclick = () => { const j = JSON.stringify({ paker: 'radio', favs, dirs }); $('#bk').value = j; copy(j); };
    const syt = $('#syt'); if (syt) syt.onclick = () => openUrl('https://github.com/settings/tokens/new?scopes=gist&description=Radio+by+Paker');
    const sy2 = $('#sy2'); if (sy2) sy2.onclick = () => { const v = $('#syk').value.trim(); if (!v) return; syn = { tok: v, id: '', t: 0, sig: synSig(), last: 0, j: false }; synSave(); synRun(true); toolsDlg(); };
    const sy1 = $('#sy1'); if (sy1) sy1.onclick = () => synRun(true);
    const sy0 = $('#sy0'); if (sy0) sy0.onclick = () => { syn = { tok: '', id: '', t: 0, sig: '', last: 0 }; synSave(); toast(T('Synchronizacja wyłączona.')); toolsDlg(); };
    $('#bl').onclick = () => {
      try {
        const o = JSON.parse($('#bk').value.trim()); const list = Array.isArray(o) ? o : o.favs;
        const ok = (list || []).filter((x) => x && x.id && /^https?:\/\//i.test(x.url || '') && x.name).map((x) => Object.assign({ logo: '', home: '', cc: '', country: '', tags: [], codec: '', br: 0, hls: false, ok: true }, x));
        if (!ok.length) throw new Error('pusto');
        const have = new Set(favs.map((x) => x.id));
        favs = favs.concat(ok.filter((x) => !have.has(x.id))); saveFavs(); dirs = C.joinFolders(dirs, o.dirs); saveDirs();
        closeDialog(); toast(T('Wczytano ulubione.')); if (view === 'fav') { items = favItems(); render(); }
      } catch (e) { toast(T('Nieprawidłowe dane.')); }
    };
  }

  /* ---------- okna: kraj, gatunek, o programie ---------- */
  function openDialog(title, body, cls) {
    const d = $('#dlg');
    d.innerHTML = `<div class="box ${cls || ''}" role="dialog" aria-label="${esc(title)}"><div class="dh"><b>${esc(title)}</b><button type="button" class="ic" id="dx" title="${esc(T('Zamknij'))}">${ICO.x}</button></div>${body}</div>`;
    d.hidden = false;
    $('#dx').onclick = closeDialog;
    d.onmousedown = (e) => { if (e.target === d) closeDialog(); };
    return d;
  }
  /* instrukcja „Jak to działa”: wspólna dla strony i programu (pakersoft.com/pomoc) */
  function howTo(g) {
    if (!navigator.onLine) { toast(T('Do obejrzenia instrukcji potrzebny jest internet.')); return; }
    const u = `https://pakersoft.com/pomoc/?app=radio&embed=1&g=${g}&lang=${LANG}&theme=${document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'}`;
    openDialog(T('Jak to działa'), `<iframe src="${esc(u)}" title="${esc(T('Jak to działa'))}"></iframe>`, 'guide');
  }
  function closeDialog() { const d = $('#dlg'); if (d.hidden) return false; d.hidden = true; d.innerHTML = ''; if (mapOn) { window.PakerPilotHold = true; if (document.activeElement) document.activeElement.blur(); } return true; }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && closeDialog()) { e.preventDefault(); return; }
    if (e.target.tagName === 'INPUT') return;
    if (e.key === 'PageDown' || e.key === 'ArrowRight') { if (!$('#dlg').hidden) return; e.preventDefault(); go(1); }
    else if (e.key === 'PageUp' || e.key === 'ArrowLeft') { if (!$('#dlg').hidden) return; e.preventDefault(); go(-1); }
    else if (e.key === ' ' && e.target === document.body) { e.preventDefault(); toggle(); }
  });

  async function pickCountry() {
    const d = openDialog(T('Wybierz kraj'), `<label class="search">${ICO.search}<input id="cq" type="search" autocomplete="off" placeholder="${esc(T('Szukaj kraju…'))}"></label><div class="list" id="cl"><div class="empty"><span class="spin"></span></div></div>`, 'wide');
    let list = (cacheGet('countries') || {}).data;
    const draw = () => {
      const f = ($('#cq') ? $('#cq').value : '').trim().toLowerCase();
      const el = $('#cl'); if (!el || !list) return;
      el.innerHTML = list.filter((c) => !f || c.n.toLowerCase().includes(f) || c.cc.toLowerCase() === f)
        .map((c) => `<button type="button" class="ci${c.cc === cc ? ' on' : ''}" data-cc="${c.cc}"><span class="cc">${c.cc}</span><span>${esc(c.n)}</span><small>${num.format(c.k)}</small></button>`).join('');
    };
    const fill = (raw) => {
      list = raw.filter((c) => /^[A-Z]{2}$/.test(c.iso_3166_1 || c.cc || '') && (c.stationcount || c.k) > 0)
        .map((c) => ({ cc: c.iso_3166_1 || c.cc, k: c.stationcount || c.k }))
        .reduce((a, c) => { const x = a.find((y) => y.cc === c.cc); if (x) x.k += c.k; else a.push(c); return a; }, [])
        .map((c) => ({ cc: c.cc, k: c.k, n: regionName(c.cc) }))
        .sort((a, b) => a.n.localeCompare(b.n, LANG));
      draw();
    };
    if (list) fill(list);
    $('#cq').addEventListener('input', draw);
    $('#cq').focus();
    d.querySelector('#cl').addEventListener('click', (e) => {
      const b = e.target.closest('.ci'); if (!b) return;
      if (cc !== b.dataset.cc) setRegion(null); cc = b.dataset.cc; store.set('cc', cc); if (A && A.country) A.country(cc); closeDialog(); setView('country');
    });
    const c = cacheGet('countries');
    if (!c || Date.now() - c.at > 7 * 24 * 3600e3) {
      try { const raw = await api('/json/countries'); const slim = raw.map((x) => ({ cc: (x.iso_3166_1 || '').toUpperCase(), k: x.stationcount })); cachePut('countries', slim); if (!$('#dlg').hidden) fill(slim); }
      catch (e) { if (!list && $('#cl')) $('#cl').innerHTML = `<div class="empty"><p>${T('Brak połączenia z katalogiem stacji. Spróbuj ponownie później.')}</p></div>`; }
    }
  }

  /* ---------- foldery w Ulubionych ---------- */
  const DIRN = { religia: T('Religia'), dzieci: T('Dla dzieci'), sport: T('Sport'), discopolo: T('Disco polo'), info: T('Wiadomości i rozmowy'), klasyka: T('Muzyka klasyczna'), jazz: T('Jazz i blues'), hiphop: T('Hip-hop i R&B'), reggae: T('Reggae'), latino: T('Latino'), folk: T('Folk i country'), rock: T('Rock i metal'), dance: T('Dance i elektroniczna'), spokojna: T('Spokojna muzyka'), dawne: T('Dawne przeboje'), pop: T('Pop i przeboje') };
  let askDir = store.get('askDir', true);
  const sameName = (a, b) => a.trim().toLocaleLowerCase(LANG) === b.trim().toLocaleLowerCase(LANG);
  /* Folder pasujący do gatunku stacji: istniejący (także po zmianie nazwy) albo nowy, którego jeszcze nie ma na liście. */
  function propose(s) { const g = C.genre(s); return g ? dirs.list.find((d) => d.g === g) || dirs.list.find((d) => sameName(d.n, DIRN[g])) || { id: 'g-' + g, n: DIRN[g], g, fresh: true } : null; }
  function addDir(d) { if (!dirs.list.some((x) => x.id === d.id)) dirs = C.folders({ list: dirs.list.concat({ id: d.id, n: d.n, g: d.g }), of: dirs.of }); }
  function newDir(name) {
    const n = name.trim().slice(0, 40); if (!n) return null;
    const old = dirs.list.find((d) => sameName(d.n, n)); if (old) return old;
    if (dirs.list.length >= 60) return null;
    const g = C.GENRES.find((k) => sameName(DIRN[k], n) && !dirs.list.some((d) => d.g === k)), d = { id: g ? 'g-' + g : 'd-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), n, g: g || '' };
    addDir(d); return d;
  }
  function dirsChanged() { saveDirs(); if (view === 'fav') items = favItems(); render(); }
  /* Pasek nad siatką: na liście folderów przycisk zmian, w folderze powrót do listy i jego nazwa. */
  function dirBar() {
    const has = dirs.list.length, home = !dir || !has, n = home ? T('Ulubione') : (dirTiles().find((d) => d.id === dir) || { n: '' }).n, t = esc(T('Foldery ulubionych'));
    $('#crumbs').innerHTML = `${home ? '' : `<button type="button" class="chip dirc" data-home>${ICO.left}<span>${esc(T('Foldery'))}</span></button>`}<b>${esc(n)}</b><small>${T('Stacje: {n}', { n: num.format(inDir(dir).length) })}</small>${home ? `<button type="button" class="chip dirc" data-dirs title="${t}" aria-label="${t}">${has ? ICO.pen : ICO.dir + `<span>${esc(T('Foldery'))}</span>`}</button>` : ''}`;
  }
  function dirTile(d) {
    const l = inDir(d.id), on = d.id !== '*' && !!cur && l.some((s) => s.id === cur.id);
    return `<button type="button" class="dt${on ? ' cur' : ''}" data-dir="${esc(d.id)}" title="${esc(d.n)}">${d.id === '*' || d.id === '-' ? ICO.star : ICO.dir}<b>${esc(d.n)}</b><i>${num.format(l.length)}</i></button>`;
  }
  /* Otwarcie folderu i powrót do listy ('' = lista); z pilota ramka trafia na stację albo na folder, z którego się wyszło. */
  function showDir(d) {
    const was = dir; openDir(d); items = favItems(); page = 0; measure();
    if (!d) page = Math.max(0, Math.floor(dirTiles().findIndex((x) => x.id === was) / perPage));
    render(); $('#grid').scrollTop = 0;
    focusIn(d ? $('#grid .st') || $('#crumbs [data-home]') : $$('#grid .dt').find((x) => x.dataset.dir === was) || $('#grid .dt'));
  }
  $('#crumbs').addEventListener('click', (e) => {
    const b = e.target.closest('.dirc'); if (!b) return;
    if (b.hasAttribute('data-dirs')) dirsDlg(); else showDir('');
  });
  function focusIn(el) { if (el && byPilot()) { if (window.PakerPilot) window.PakerPilot.focus(el); else el.focus(); } }
  /* Wybór folderu dla stacji: propozycja według gatunku jest pierwsza. Zamknięcie okna niczego nie zmienia. */
  function pickDir(s, added) {
    const p = propose(s), has = dirs.of[s.id] || '', rest = dirs.list.filter((d) => !p || d.id !== p.id);
    const row = (d, sug) => `<button type="button" class="ci${has === d.id ? ' on' : ''}${sug ? ' sug' : ''}" data-d="${esc(d.id)}">${ICO.dir}<span>${esc(d.n)}</span>${sug ? `<small>${T('Proponowany')}</small>` : `<small>${num.format(inDir(d.id).length)}</small>`}</button>`;
    const d = openDialog(added ? T('Dodano do ulubionych.') : T('Przenieś do folderu'), `<p class="mut rgn">${T('Folder dla stacji:')} <b>${esc(s.name)}</b></p><div class="list one">${p ? row(p, true) : ''}${rest.map((x) => row(x)).join('')}<button type="button" class="ci${has || added ? '' : ' on'}" data-d="">${ICO.star}<span>${T('Bez folderu')}</span></button></div>
      <form class="tools dirn"><div class="row"><input id="dn" maxlength="40" autocomplete="off" placeholder="${esc(T('Nazwa nowego folderu'))}"><button type="submit" class="btn s">${T('Utwórz')}</button></div>${added ? `<label class="row"><input type="checkbox" id="dask" checked> ${T('Pytaj o folder przy dodawaniu stacji')}</label>` : ''}</form>`);
    const put = (x) => { if (x) { addDir(x); dirs.of[s.id] = x.id; } else delete dirs.of[s.id]; closeDialog(); dirsChanged(); if (x) toast(T('Stacja jest w folderze: {n}', { n: x.n })); };
    d.querySelector('.list').onclick = (e) => { const b = e.target.closest('[data-d]'); if (!b) return; put(b.dataset.d ? (p && p.id === b.dataset.d ? p : dirs.list.find((x) => x.id === b.dataset.d)) : null); };
    d.querySelector('form').onsubmit = (e) => { e.preventDefault(); const x = newDir($('#dn').value); if (x) put(x); };
    const a = $('#dask'); if (a) a.onchange = () => { askDir = a.checked; store.set('askDir', askDir); };
    focusIn(d.querySelector('.ci'));
  }
  /* Wszystkie foldery: nowy, zmiana nazwy, usunięcie (stacje zostają w Ulubionych), ułożenie stacji według gatunku. */
  function dirsDlg() {
    const loose = inDir('-').filter((s) => propose(s));
    const d = openDialog(T('Foldery ulubionych'), `<div class="tools">
      ${dirs.list.map((x) => `<form class="row dre" data-d="${esc(x.id)}"><input maxlength="40" autocomplete="off" value="${esc(x.n)}" aria-label="${esc(T('Nazwa folderu'))}"><button type="submit" class="btn s off">${T('Zmień nazwę')}</button><button type="button" class="ic" data-del title="${esc(T('Usuń folder (stacje zostaną w ulubionych)'))}">${ICO.bin}</button></form>`).join('')}
      <form class="row" id="dnew"><input id="dn" maxlength="40" autocomplete="off" placeholder="${esc(T('Nazwa nowego folderu'))}"><button type="submit" class="btn s">${T('Utwórz')}</button></form>
      <h4>${T('Według gatunku')}</h4>
      <p class="mut">${loose.length ? T('Program sam utworzy foldery i włoży do nich stacje, które nie mają jeszcze folderu: {n}', { n: num.format(loose.length) }) : T('Każda stacja ze znanym gatunkiem ma już folder.')}</p>
      ${loose.length ? `<div class="row"><button type="button" class="btn s" id="dauto">${T('Ułóż według gatunku')}</button></div>` : ''}
      <label class="row"><input type="checkbox" id="dask"${askDir ? ' checked' : ''}> ${T('Pytaj o folder przy dodawaniu stacji')}</label></div>`, 'tl');
    d.querySelectorAll('.dre').forEach((f) => {
      const x = dirs.list.find((y) => y.id === f.dataset.d), i = f.querySelector('input');
      f.onsubmit = (e) => { e.preventDefault(); const n = i.value.trim().slice(0, 40); if (!n || dirs.list.some((y) => y !== x && sameName(y.n, n))) { i.value = x.n; toast(T('Podaj inną nazwę folderu.')); return; } x.n = n; dirsChanged(); toast(T('Nazwa folderu zmieniona.')); };
      f.querySelector('[data-del]').onclick = () => { dirs = C.folders({ list: dirs.list.filter((y) => y.id !== x.id), of: dirs.of }); dirsChanged(); dirsDlg(); toast(T('Folder usunięty, stacje zostały w ulubionych.')); };
    });
    $('#dnew').onsubmit = (e) => { e.preventDefault(); if (!newDir($('#dn').value)) return; dirsChanged(); dirsDlg(); };
    const au = $('#dauto'); if (au) au.onclick = () => { loose.forEach((s) => { const p = propose(s); addDir(p); if (dirs.list.some((x) => x.id === p.id)) dirs.of[s.id] = p.id; }); closeDialog(); openDir(''); page = 0; if (view !== 'fav') setView('fav'); dirsChanged(); toast(T('Stacje ułożone w folderach.')); };
    $('#dask').onchange = (e) => { askDir = e.target.checked; store.set('askDir', askDir); };
  }

  function setRegion(r) { reg = r ? Object.assign({ cc }, r) : null; store.set('region', reg); tellRegion(); }
  async function pickRegion() {
    const d = openDialog(T('Wybierz region'), `<p class="mut rgn">${T('Stacje z regionu będą na początku listy, także w Android Auto.')}</p><div class="list" id="rl"><div class="empty"><span class="spin"></span></div></div>`, 'wide');
    let list = C.REGIONS[cc];
    d.addEventListener('click', (e) => { const b = e.target.closest('[data-rg]'); if (!b) return; const i = +b.dataset.rg; setRegion(i < 0 ? null : list[i]); closeDialog(); setView('country'); });
    if (!list) {
      const key = 'states:' + cc, c = cacheGet(key), land = (items.find((s) => s.cc === cc && s.country) || {}).country; let names = c && c.data;
      if (!names) try {
        const m = new Map(); for (const s of await api('/json/states/' + encodeURIComponent(land || new Intl.DisplayNames(['en'], { type: 'region' }).of(cc)) + '/')) { const n = String(s.name || '').trim(); if (n.length > 2 && n.length < 40) { const k = n.toLowerCase(), x = m.get(k); if (x) x.k += s.stationcount; else m.set(k, { n, k: s.stationcount }); } }
        names = [...m.values()].filter((x) => x.k > 1).sort((a, b) => b.k - a.k).slice(0, 60).map((x) => x.n).sort((a, b) => a.localeCompare(b, LANG)); cachePut(key, names);
      } catch (e) { names = []; }
      list = names.map(C.regionOf);
    }
    const el = $('#rl'); if (!el) return;
    el.innerHTML = `<button type="button" class="ci${reg ? '' : ' on'}" data-rg="-1"><span>${esc(T('Cały kraj'))}</span></button>` + list.map((r, i) => `<button type="button" class="ci${reg && reg.key === r.key ? ' on' : ''}" data-rg="${i}"><span>${esc(r.key)}</span></button>`).join('');
  }

  const normK = (n) => String(n).toLowerCase().replace(/[^a-z0-9\u00c0-\uffff]/g, '');
  /* Warianty zapisu tego samego gatunku (hiphop, hip-hop, hip hop) łączymy w jeden przycisk */
  function groupTags(list) {
    const m = new Map();
    for (const t of list) {
      const k = normK(t.name); if (!k) continue;
      const g = m.get(k) || { names: [], count: 0, top: t.name, topc: -1 };
      if (!g.names.includes(t.name)) { g.names.push(t.name); g.count += t.count; }
      if (t.count > g.topc) { g.top = t.name; g.topc = t.count; }
      m.set(k, g);
    }
    return [...m.values()].map((g) => ({ label: g.top, val: g.names.join('|'), count: g.count }));
  }
  async function pickTag() {
    openDialog(T('Gatunek'), `<div class="tagq"><input id="tgq" type="search" autocomplete="off" placeholder="${esc(T('Szukaj gatunku…'))}"></div><div class="tags" id="tgl"><div class="empty"><span class="spin"></span></div></div>`, 'wide');
    let base = [], extra = [], loaded = false;
    const draw = () => {
      const el = $('#tgl'); if (!el) return;
      const f = normK(($('#tgq') || {}).value || '');
      let list = groupTags(base.concat(extra));
      if (f) list = list.filter((g) => normK(g.label).includes(f) || g.val.split('|').some((n) => normK(n).includes(f))).sort((a, b) => b.count - a.count);
      else list.sort((a, b) => a.label.localeCompare(b.label, LANG));
      if (!loaded && !list.length) return;
      el.innerHTML = (f ? '' : `<button type="button" class="tg${!tag ? ' on' : ''}" data-t="">${T('Wszystkie gatunki')}</button>`) +
        list.map((g) => `<button type="button" class="tg${g.val === tag ? ' on' : ''}" data-t="${esc(g.val)}">${esc(g.label)}</button>`).join('') +
        (f && !list.length ? `<div class="empty"><p>${T('Brak pasujących gatunków.')}</p></div>` : '');
    };
    const key = 'tags2:' + (view === 'country' ? cc : 'all');
    const c = cacheGet(key);
    if (c) { base = c.data; loaded = true; draw(); }
    $('#tgl').addEventListener('click', (e) => {
      const b = e.target.closest('.tg'); if (!b) return;
      tag = b.dataset.t; page = 0; closeDialog(); if (view === 'fav') view = 'country'; load(false);
    });
    let qt2 = 0;
    $('#tgq').addEventListener('input', () => {
      draw(); clearTimeout(qt2);
      const v = $('#tgq').value.trim();
      if (v.length < 2) { extra = []; return; }
      qt2 = setTimeout(async () => {
        try {
          const r = await api('/json/tags/' + encodeURIComponent(v) + '?order=stationcount&reverse=true&hidebroken=true&limit=60');
          if ($('#tgq') && $('#tgq').value.trim() === v) { extra = r.map((t) => ({ name: t.name, count: t.stationcount })).filter((t) => t.name && t.name.length < 30); loaded = true; draw(); }
        } catch (e) { /* zostają gatunki z listy */ }
      }, 300);
    });
    if (!c || Date.now() - c.at > 24 * 3600e3) {
      try {
        let data;
        if (view === 'country') {
          const src = (cacheGet('c:' + cc + ':') || {}).data || C.stations(await api(C.query({ cc, limit: 500 })));
          const cnt = new Map(); for (const s of src) for (const t of s.tags) { const k = t.toLowerCase(); if (k.length > 1 && k.length < 24) cnt.set(k, (cnt.get(k) || 0) + 1); }
          data = [...cnt.entries()].filter((x) => x[1] >= 3).sort((a, b) => b[1] - a[1]).slice(0, 120).map((x) => ({ name: x[0], count: x[1] }));
        } else {
          data = (await api('/json/tags?order=stationcount&reverse=true&hidebroken=true&limit=250')).map((t) => ({ name: t.name, count: t.stationcount })).filter((t) => t.name && t.name.length < 24);
        }
        cachePut(key, data); base = data; loaded = true; if (!$('#dlg').hidden) draw();
      } catch (e) { if (!c && $('#tgl')) $('#tgl').innerHTML = `<div class="empty"><p>${T('Brak połączenia z katalogiem stacji. Spróbuj ponownie później.')}</p></div>`; }
    }
    if ($('#tgq') && !window.matchMedia('(pointer: coarse)').matches) $('#tgq').focus();
  }


  function about() {
    const lnk = (u, t) => `<a href="${u}" target="_blank" rel="noopener" data-u="${u}">${esc(t)}</a>`;
    const d = openDialog(T('O programie'), `<div class="about"><img class="anim big" src="icon-anim.webp" alt=""><h2>${esc(NAME)}</h2>
      <p>${T('Wersja {v}', { v: esc(VERSION) })}</p><p>${T('Autor: {a}', { a: 'pakersoft.com' })}</p><p>${T('Licencja: GNU GPL v3')}</p>
      <p class="src">${T('Katalog stacji: Radio Browser (radio-browser.info) – społeczna baza radia internetowego, aktualizowana na bieżąco.')}</p>
      <p class="links">${lnk(SITE, T('Strona programu'))} · ${lnk('https://github.com/' + REPO, T('Kod źródłowy'))}</p>
      ${web ? `<p class="links">${lnk('https://github.com/' + REPO + '/releases/latest', T('Pobierz program'))}</p>` : ''}</div>`);
    d.querySelectorAll('a[data-u]').forEach((a) => a.addEventListener('click', (e) => { if (!web) { e.preventDefault(); openUrl(a.dataset.u); } }));
  }
  $('#about').onclick = about;

  /* O nową wersję pyta wspólne okno „Aktualizuj / Pomiń” z paker-ads.js. */

  /* ---------- pierwsze uruchomienie na Androidzie: animowana ikona, potem wybór języka ---------- */
  function splash() {
    const s = $('#splash'); s.hidden = false;
    s.innerHTML = `<img class="anim big" src="icon-anim.webp" alt=""><h1>${esc(NAME)}</h1>`;
    setTimeout(() => {
      const codes = Object.keys(I.NAMES);
      s.innerHTML = `<img class="anim" src="icon-anim.webp" alt=""><h2>${T('Wybierz język')}</h2><div class="langs">${codes.map((c) => `<button type="button" class="lb${c === LANG ? ' sel' : ''}" data-c="${c}">${I.NAMES[c]}</button>`).join('')}</div>`;
      s.querySelector('.langs').addEventListener('click', (e) => {
        const b = e.target.closest('.lb'); if (!b) return;
        store.set('welcomed', true);
        if (b.dataset.c !== LANG) { try { localStorage.setItem('paker-lang', b.dataset.c); } catch (er) { /* ignoruj */ } location.reload(); }
        else s.hidden = true;
      });
    }, 1600);
  }

  /* ====================== start ====================== */
  if (android && A.current) {
    /* program wznowiony, a radio gra dalej w tle */
    try { const on = JSON.parse((A.castState && A.castState()) || 'null'); if (on && on.host) castTo = on; } catch (e) { /* brak */ }
    try { const st = JSON.parse(A.current() || 'null'); if (st && st.station) { cur = full(st.station); playing = !!st.playing || !!castTo; active = playing; nowTitle = C.tidyTitle(st.title || ''); if (st.cover) setCover(nowTitle, st.cover); if (A.dodgeState) dodgeState(A.dodgeState()); } } catch (e) { /* brak */ }
  }
  /* Android (też radio w samochodzie) i komputer: po uruchomieniu wznów ostatnią stację, jeśli nic jeszcze nie gra */
  const resumeLast = (desktop || android || TV) && !playing && (desktop || TV || store.get('welcomed', false)) && (cur || recent[0]);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountLayIcon); else mountLayIcon();
  renderTabs(); renderPlayer();
  if (resumeLast) setTimeout(() => { if (!playing && !buffering) play(cur || recent[0]); }, 900);
  requestAnimationFrame(() => { load(false); });
  if (Date.now() - store.get('savedAt', 0) > 6 * 3600e3) setTimeout(refreshSaved, 1500);
  setInterval(() => { if (!document.hidden) { refreshSaved(); if (view !== 'fav') load(false); } }, 6 * 3600e3);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && view !== 'fav') load(false); });
  if (android && !store.get('welcomed', false)) splash();
})();
