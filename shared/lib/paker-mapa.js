/* Mapa by Paker: kafelki, kropki, obrazki, przeciąganie, szczypanie, kółko i klawiatura. Napisana od zera na odwzorowaniu Web Mercator (pakersoft.com).
   Użycie: var m = PakerMapa(element, { srodek: [52, 19], przybl: 4, min: 0, max: 19, napisy: ['Powiększ', 'Pomniejsz'] });
   m.podklad([{ adres: 'https://…/{z}/{x}/{y}.png', podpis: '© …', max: 19 }]), m.kropka([lat, lng], { r: 6 }), m.obrazek([lat, lng], element, 44, 'nazwa', klik), m.po('ruch', f).
   Potrzebuje paker-mapa.css. Sam ES5, bo działa też na starszych telewizorach. */
var PakerMapa = (function () {
  'use strict';
  var KAF = 256, SVG = 'http://www.w3.org/2000/svg';
  function miedzy(a, v, b) { return Math.max(a, Math.min(b, v)); }
  function nx(lng) { return (lng + 180) / 360; } // położenie na świecie od 0 do 1
  function ny(lat) { var s = Math.sin(miedzy(-85.0511287798, lat, 85.0511287798) * Math.PI / 180); return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); }
  function lat(y) { return Math.atan((Math.exp((0.5 - y) * 2 * Math.PI) - Math.exp((y - 0.5) * 2 * Math.PI)) / 2) * 180 / Math.PI; }
  function odleglosc(a, b) { var r = Math.PI / 180, s = Math.sin((b[0] - a[0]) * r / 2), t = Math.sin((b[1] - a[1]) * r / 2), h = s * s + Math.cos(a[0] * r) * Math.cos(b[0] * r) * t * t; return 12742000 * Math.asin(Math.min(1, Math.sqrt(h))); } // metry
  function el(nazwa, klasa, w) { var e = document.createElement(nazwa); if (klasa) e.className = klasa; if (w) w.appendChild(e); return e; }
  function skala(z) { return KAF * Math.pow(2, z); }

  function PakerMapa(dom, o) {
    o = o || {};
    var MIN = o.min || 0, MAX = o.max === undefined ? 19 : o.max, W = 0, H = 0, koniec = false, sprzatanie = [], sluch = { ruch: [], przybl: [] };
    var s = { x: nx(o.srodek ? o.srodek[1] : 0), y: ny(o.srodek ? o.srodek[0] : 0), z: o.przybl || 0 }, zx = 0, zy = 0; // środek widoku i punkt zaczepienia warstwy ruchomej (w pikselach świata)
    var podklad = [], kropki = [], obrazki = [], dymki = [], anim = null, klatka = 0, bezAnim = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

    dom.classList.add('paker-mapa'); if (!dom.hasAttribute('tabindex')) dom.setAttribute('tabindex', '0');
    var ruchoma = el('div', 'pm-ruchoma', dom), tlo = el('div', 'pm-tlo', ruchoma), svg = document.createElementNS(SVG, 'svg'), nad = el('div', 'pm-nad', ruchoma);
    svg.setAttribute('class', 'pm-kropki'); svg.setAttribute('width', 1); svg.setAttribute('height', 1); ruchoma.insertBefore(svg, nad);
    var guziki = el('div', 'pm-guziki', dom), podpis = el('div', 'pm-podpis', dom), ramka = null;
    var plus = el('button', 'pm-plus', guziki), minus = el('button', 'pm-minus', guziki);
    [[plus, '+', 1, 0], [minus, '\u2212', -1, 1]].forEach(function (g) { g[0].type = 'button'; g[0].textContent = g[1]; g[0].title = (o.napisy || [])[g[3]] || g[1]; g[0].setAttribute('aria-label', g[0].title); g[0].addEventListener('click', function (e) { przybliz(g[2] * (e.shiftKey ? 3 : 1)); }); });

    function sluchaj(cel, co, f, opcje) { cel.addEventListener(co, f, opcje || false); sprzatanie.push(function () { cel.removeEventListener(co, f, opcje || false); }); }
    function glos(co) { sluch[co].slice().forEach(function (f) { if (!koniec) f(); }); }
    function cel() { return anim ? anim.cel : s; }
    function popraw(t) { // granice przybliżenia i biegunów
      t.z = miedzy(MIN, t.z, MAX); var pol = H / 2 / skala(t.z); t.y = pol >= 0.5 ? 0.5 : miedzy(pol, t.y, 1 - pol); return t;
    }

    /* ---- rysowanie ---- */
    function kopia(x, srodek) { return x + Math.round(srodek - x); } // mapa powtarza się w poziomie: bierzemy kopię najbliżej środka
    function przesun() { var S = skala(s.z); ruchoma.style.transform = 'translate(' + (Math.round(W / 2) + zx - Math.round(s.x * S)) + 'px,' + (Math.round(H / 2) + zy - Math.round(s.y * S)) + 'px)'; dymki.forEach(stawDymek); }
    function miejsce(e) { var S = skala(s.z); return [Math.round(kopia(e.nx, s.x) * S - zx), Math.round(e.ny * S - zy)]; }
    function stawKropke(k) { var p = miejsce(k); k.e.setAttribute('cx', p[0]); k.e.setAttribute('cy', p[1]); }
    function stawObrazek(k) { var p = miejsce(k); k.e.style.transform = 'translate(' + (p[0] - k.bok / 2) + 'px,' + (p[1] - k.bok / 2) + 'px)'; k.e.style.zIndex = Math.max(0, p[1] + 100000); } // niżej położone na wierzchu
    function stawDymek(d) { // przy brzegu mapy dymek przesuwa się do środka, a strzałka dalej pokazuje miejsce
      var p = miejsce(d), S = skala(s.z), X = p[0] + Math.round(W / 2) + zx - Math.round(s.x * S), Y = p[1] + Math.round(H / 2) + zy - Math.round(s.y * S);
      if (!d.w) { d.w = d.e.offsetWidth; d.h = d.e.offsetHeight; }
      var wsrodku = X >= 0 && X <= W && Y >= 0 && Y <= H, pod = d.pod || (wsrodku && Y - d.odstep - d.h < 2 && Y + d.odstep + d.h < H), dx = 0;
      if (wsrodku && d.w) { dx = d.w > W - 8 ? W / 2 - X : Math.max(4 + d.w / 2 - X, Math.min(0, W - 4 - d.w / 2 - X)); dx = Math.round(dx); }
      d.e.classList.toggle('pm-pod', pod); d.e.style.setProperty('--pm-strzalka', Math.max(13 - d.w / 2, Math.min(d.w / 2 - 13, -dx)) + 'px');
      d.e.style.transform = 'translate(' + (p[0] + dx) + 'px,' + p[1] + 'px) translate(-50%,' + (pod ? '0' : '-100%') + ') translateY(' + (pod ? d.odstep : -d.odstep) + 'px)';
    }
    function uloz() { // wszystko od nowa: po zmianie przybliżenia i po każdym przesunięciu
      var S = skala(s.z); zx = Math.round(s.x * S); zy = Math.round(s.y * S); przesun();
      podklad.forEach(function (w) { Object.keys(w.pietra).forEach(function (z) { stawPietro(w.pietra[z]); }); });
      kropki.forEach(stawKropke); obrazki.forEach(stawObrazek); dymki.forEach(stawDymek); kafelki();
    }
    function stawPietro(p) { var k = Math.pow(2, s.z - p.z); p.e.style.transform = 'translate(' + (p.x0 * KAF * k - zx) + 'px,' + (p.y0 * KAF * k - zy) + 'px) scale(' + k + ')'; }

    function kafelki() {
      if (!W || !H) return;
      podklad.forEach(function (w) {
        var c = cel(), z = miedzy(0, Math.round(c.z), w.max), ile = Math.pow(2, z), k = KAF * Math.pow(2, s.z - z), sx = s.x * ile, sy = s.y * ile, rx = W / 2 / k, ry = H / 2 / k, p = w.pietra[z], lista = [], x, y;
        if (c !== s) { rx = Math.min(rx, W / 2 / KAF * 2); ry = Math.min(ry, H / 2 / KAF * 2); } // w trakcie oddalania nie pobieramy setek kafelków naraz
        if (!p) { p = w.pietra[z] = { z: z, x0: Math.floor(sx), y0: Math.floor(sy), e: el('div', 'pm-pietro', w.e), k: {} }; stawPietro(p); }
        for (x = Math.floor(sx - rx); x <= Math.floor(sx + rx); x++) for (y = Math.max(0, Math.floor(sy - ry)); y <= Math.min(ile - 1, Math.floor(sy + ry)); y++) lista.push([x, y]);
        lista.sort(function (a, b) { return Math.abs(a[0] + 0.5 - sx) + Math.abs(a[1] + 0.5 - sy) - Math.abs(b[0] + 0.5 - sx) - Math.abs(b[1] + 0.5 - sy); }); // od środka
        lista.forEach(function (q) { if (!p.k[q[0] + ',' + q[1]]) kafelek(w, p, q[0], q[1], ile); });
        Object.keys(p.k).forEach(function (n) { var t = p.k[n]; if (Math.abs(t.x + 0.5 - sx) > rx + 3 || Math.abs(t.y + 0.5 - sy) > ry + 3) usunKafelek(p, n); }); // mały zapas na powrót
        sprawdz(w, p);
      });
    }
    function usunKafelek(p, n) { var t = p.k[n]; t.e.onload = t.e.onerror = null; if (!t.ok) t.e.removeAttribute('src'); if (t.e.parentNode) p.e.removeChild(t.e); delete p.k[n]; }
    function kafelek(w, p, x, y, ile) {
      var e = new Image(), t = p.k[x + ',' + y] = { x: x, y: y, e: e, ok: false };
      e.alt = ''; e.draggable = false; e.style.left = (x - p.x0) * KAF + 'px'; e.style.top = (y - p.y0) * KAF + 'px';
      e.onload = function () { t.ok = true; e.className = 'pm-jest'; sprawdz(w, p); };
      e.onerror = function () { t.ok = true; if (e.parentNode) p.e.removeChild(e); setTimeout(function () { if (p.k[x + ',' + y] === t) delete p.k[x + ',' + y]; }, 5000); sprawdz(w, p); }; // bez internetu: następna próba przy kolejnym ruchu
      e.src = w.adres.replace('{z}', p.z).replace('{x}', (x % ile + ile) % ile).replace('{y}', y); p.e.appendChild(e);
    }
    function sprawdz(w, p) { // stare piętro znika dopiero, gdy nowe jest wczytane
      if (miedzy(0, Math.round(cel().z), w.max) !== p.z) return;
      for (var n in p.k) if (!p.k[n].ok) return;
      Object.keys(w.pietra).forEach(function (z) { var q = w.pietra[z]; if (q === p) return; Object.keys(q.k).forEach(function (m) { usunKafelek(q, m); }); w.e.removeChild(q.e); delete w.pietra[z]; });
    }

    /* ---- ruch ---- */
    function stop() { if (!anim) return; cancelAnimationFrame(klatka); var z = anim.z0 !== s.z; anim = null; uloz(); if (z) glos('przybl'); }
    function animuj(t, ms, krok) { // krok(0..1) ustawia widok; na końcu dokładnie cel t
      var start = 0, z0 = anim ? anim.z0 : s.z; cancelAnimationFrame(klatka); anim = { cel: t, z0: z0 };
      function zakoncz() { var inne = Math.abs(t.z - z0) > 1e-9; anim = null; s = t; uloz(); if (inne) glos('przybl'); glos('ruch'); }
      if (bezAnim || !ms || !W || document.hidden) return zakoncz();
      if (t.z !== s.z) kafelki();
      klatka = requestAnimationFrame(function rysuj(teraz) {
        if (koniec) return; start = start || teraz; var p = (teraz - start) / ms; if (p >= 1) return zakoncz();
        var z = s.z; krok(1 - (1 - p) * (1 - p)); popraw(s); if (s.z !== z) uloz(); else { przesun(); leniwie(); }
        klatka = requestAnimationFrame(rysuj);
      });
    }
    var ostatnie = 0; function leniwie() { var t = Date.now(); if (t - ostatnie > 150) { ostatnie = t; kafelki(); } }
    function jedz(t, ms) { popraw(t); var a = { x: s.x, y: s.y }; animuj(t, ms, function (p) { s = { x: a.x + (t.x - a.x) * p, y: a.y + (t.y - a.y) * p, z: t.z }; }); }
    function zKotwica(b, z, dx, dy) { var k0 = skala(b.z), k1 = skala(z); return popraw({ x: b.x + dx / k0 - dx / k1, y: b.y + dy / k0 - dy / k1, z: z }); } // punkt dx, dy od środka zostaje na miejscu
    function przybliz(ile, dx, dy, ms) { // dx, dy: odległość kursora od środka okna
      dx = dx || 0; dy = dy || 0; var b = cel(), z = miedzy(MIN, Math.round(b.z + ile), MAX); if (z === b.z) return;
      var t = zKotwica(b, z, dx, dy), a = { x: s.x, y: s.y, z: s.z }, k0 = skala(a.z), k1 = skala(t.z);
      // miejsce świata, które w obu widokach wypada w tym samym punkcie okna; przy nim mapa stoi
      var qx = k1 === k0 ? 0 : (t.x * k1 - a.x * k0) / (k1 - k0), qy = k1 === k0 ? 0 : (t.y * k1 - a.y * k0) / (k1 - k0);
      animuj(t, ms === undefined ? 220 : ms, function (p) { var z2 = a.z + (t.z - a.z) * p, k = skala(z2); s = k1 === k0 ? { x: a.x + (t.x - a.x) * p, y: a.y + (t.y - a.y) * p, z: z2 } : { x: qx + (a.x - qx) * k0 / k, y: qy + (a.y - qy) * k0 / k, z: z2 }; });
    }

    /* ---- mysz i palce ---- */
    var palce = {}, tryb = '', slady = [], poczatek = null, ruszone = false, stuk = { t: 0, x: 0, y: 0 }, dotyk = 0, polKl = 0, przerwany = false;
    function wOknie(e) { var r = dom.getBoundingClientRect(); return { x: e.clientX - r.left - dom.clientLeft, y: e.clientY - r.top - dom.clientTop }; }
    function lista() { return Object.keys(palce).map(function (k) { return palce[k]; }); }
    function zacznij() { // liczba palców się zmieniła: liczymy od nowa od tego miejsca
      var l = lista(); slady = []; if (!l.length) return;
      if (l.length > 1) { tryb = 'szczypanie'; ruszone = true; } else if (tryb !== 'ramka') tryb = 'ciagniecie';
      poczatek = { s: { x: s.x, y: s.y, z: s.z }, x: l.length > 1 ? (l[0].x + l[1].x) / 2 : l[0].x, y: l.length > 1 ? (l[0].y + l[1].y) / 2 : l[0].y, d: l.length > 1 ? Math.max(20, Math.sqrt(Math.pow(l[0].x - l[1].x, 2) + Math.pow(l[0].y - l[1].y, 2))) : 0 };
    }
    function wDol(e) {
      if (e.button || guziki.contains(e.target) || podpis.contains(e.target)) return;
      var id = e.pointerId || 1, p = wOknie(e); if (!lista().length) { ruszone = false; tryb = ''; } else if (e.pointerType === 'mouse' || lista().length > 1) return;
      if (e.pointerType === 'touch') dotyk = Date.now();
      if (!e.pointerId) e.preventDefault(); // starsze telewizory: sama mysz, bez przeciągania obrazków
      if (!lista().length) przerwany = !!anim; stop(); palce[id] = { x: p.x, y: p.y }; if (e.shiftKey && e.pointerType !== 'touch') tryb = 'ramka'; zacznij();
    }
    function ruch(e) {
      var id = e.pointerId || 1, q = palce[id]; if (!q) return; var p = wOknie(e); q.x = p.x; q.y = p.y;
      if (!ruszone) { if (Math.abs(p.x - poczatek.x) + Math.abs(p.y - poczatek.y) < (e.pointerType === 'touch' ? 9 : 4)) return; ruszone = true; dymekKropki(null); if (tryb === 'ciagniecie') dom.classList.add('pm-ciagnie'); }
      try { if (dom.setPointerCapture && e.pointerId && !(dom.hasPointerCapture && dom.hasPointerCapture(id))) dom.setPointerCapture(id); } catch (x) { /* palec już podniesiony */ }
      if (tryb === 'ramka') { if (!ramka) ramka = el('div', 'pm-ramka', dom); ramka.style.left = Math.min(p.x, poczatek.x) + 'px'; ramka.style.top = Math.min(p.y, poczatek.y) + 'px'; ramka.style.width = Math.abs(p.x - poczatek.x) + 'px'; ramka.style.height = Math.abs(p.y - poczatek.y) + 'px'; return; }
      if (tryb === 'szczypanie') {
        var l = lista(); if (l.length < 2) return; var d = Math.max(20, Math.sqrt(Math.pow(l[0].x - l[1].x, 2) + Math.pow(l[0].y - l[1].y, 2))), mx = (l[0].x + l[1].x) / 2, my = (l[0].y + l[1].y) / 2;
        var b = poczatek.s, z = miedzy(MIN, b.z + Math.log(d / poczatek.d) / Math.LN2, MAX), k0 = skala(b.z), k1 = skala(z); // miejsce między palcami idzie za palcami
        s = popraw({ x: b.x + (poczatek.x - W / 2) / k0 - (mx - W / 2) / k1, y: b.y + (poczatek.y - H / 2) / k0 - (my - H / 2) / k1, z: z }); raz(uloz); return;
      }
      var S = skala(s.z), t = Date.now(); s = popraw({ x: poczatek.s.x - (p.x - poczatek.x) / S, y: poczatek.s.y - (p.y - poczatek.y) / S, z: s.z });
      slady.push([t, p.x, p.y]); while (slady.length > 2 && t - slady[0][0] > 100) slady.shift();
      raz(function () { przesun(); leniwie(); });
    }
    var wKolejce = null; function raz(f) { var czeka = wKolejce; wKolejce = f; if (!czeka) requestAnimationFrame(function () { var g = wKolejce; wKolejce = null; if (!koniec && !anim) g(); }); }
    function wGore(e) {
      var id = e.pointerId || 1; if (!palce[id]) return; var q = palce[id]; delete palce[id];
      if (e.pointerType === 'touch') dotyk = Date.now();
      if (lista().length) { zacznij(); return; } // po szczypaniu został jeden palec: dalej przeciąga
      dom.classList.remove('pm-ciagnie'); var z = s.z, pelne;
      if (ramka) { var r = [parseFloat(ramka.style.left), parseFloat(ramka.style.top), parseFloat(ramka.style.width), parseFloat(ramka.style.height)]; dom.removeChild(ramka); ramka = null; if (e.type !== 'pointercancel' && r[2] > 4 && r[3] > 4) { var ile = Math.floor(Math.log(Math.min(W / r[2], H / r[3])) / Math.LN2); z = miedzy(MIN, Math.round(s.z) + Math.max(0, ile), MAX); var S = skala(s.z); jedzDo({ x: s.x + (r[0] + r[2] / 2 - W / 2) / S, y: s.y + (r[1] + r[3] / 2 - H / 2) / S, z: z }); } polKl = Date.now(); return; }
      if (!ruszone) { // stuknięcie; dwa szybkie palcem w tym samym miejscu przybliżają
        if (Math.round(s.z) !== s.z) przybliz(0, 0, 0, 120); else if (przerwany) glos('ruch'); // stuknięcie zatrzymało ruch mapy
        if (e.pointerType === 'touch' && !naRzeczy(e.target)) { var t = Date.now(); if (t - stuk.t < 320 && Math.abs(q.x - stuk.x) + Math.abs(q.y - stuk.y) < 40) { stuk.t = 0; przybliz(1, q.x - W / 2, q.y - H / 2); } else stuk = { t: t, x: q.x, y: q.y }; }
        return;
      }
      polKl = Date.now(); // po przeciągnięciu kliknięcie się nie liczy
      pelne = Math.round(z); if (tryb === 'szczypanie' || pelne !== z) { var roz = z - Math.round(poczatek.s.z); if (pelne === Math.round(poczatek.s.z) && Math.abs(roz) > 0.2) pelne += roz > 0 ? 1 : -1; pelne = miedzy(MIN, pelne, MAX); if (pelne === z) { uloz(); glos('przybl'); glos('ruch'); } else przybliz(pelne - z, 0, 0, 160); return; }
      var a = slady[0], k = slady[slady.length - 1], dt = a && k ? k[0] - a[0] : 0, vx = 0, vy = 0; if (dt > 10 && Date.now() - k[0] < 60) { vx = (k[1] - a[1]) / dt; vy = (k[2] - a[2]) / dt; }
      var v = Math.min(3, Math.sqrt(vx * vx + vy * vy)), czas = v / 0.0034; // rozpęd: piksele na milisekundę, hamowanie 3400 px/s²
      if (v < 0.15 || e.type === 'pointercancel') { uloz(); glos('ruch'); return; }
      var kier = Math.sqrt(vx * vx + vy * vy), droga = v * czas / 2, S2 = skala(s.z); jedz({ x: s.x - vx / kier * droga / S2, y: s.y - vy / kier * droga / S2, z: s.z }, czas);
    }
    function jedzDo(t) { // dowolny widok, z płynnym przejściem
       popraw(t); if (t.z === s.z) jedz(t, 250); else { var a = s; animuj(t, 220, function (p) { var z = a.z + (t.z - a.z) * p, k0 = skala(a.z), k1 = skala(t.z), k = skala(z), u = (1 / k0 - 1 / k) / (1 / k0 - 1 / k1); s = { x: a.x + (t.x - a.x) * u, y: a.y + (t.y - a.y) * u, z: z }; }); } }
    function naRzeczy(e) { for (; e && e !== dom; e = e.parentNode) if (e.pmKlik) return true; return guziki.contains(e) || podpis.contains(e); }
    if (window.PointerEvent) { sluchaj(dom, 'pointerdown', wDol); sluchaj(dom, 'pointermove', ruch); sluchaj(window, 'pointerup', wGore); sluchaj(window, 'pointercancel', wGore); sluchaj(window, 'pointermove', function (e) { if (palce[e.pointerId] && !dom.contains(e.target)) ruch(e); }); }
    else { sluchaj(dom, 'mousedown', wDol); sluchaj(window, 'mousemove', ruch); sluchaj(window, 'mouseup', wGore); }
    sluchaj(dom, 'click', function (e) { if (Date.now() - polKl < 60) { e.stopPropagation(); e.preventDefault(); } polKl = 0; }, true);
    sluchaj(dom, 'dragstart', function (e) { e.preventDefault(); });
    sluchaj(dom, 'dblclick', function (e) { if (naRzeczy(e.target) || Date.now() - dotyk < 700) return; var p = wOknie(e); przybliz(e.shiftKey ? -1 : 1, p.x - W / 2, p.y - H / 2); });
    var kolko = 0, kolkoT = 0;
    sluchaj(dom, 'wheel', function (e) {
      e.preventDefault(); e.stopPropagation(); if (lista().length) return; var p = wOknie(e); kolko += e.deltaY * (e.deltaMode === 1 ? 20 : e.deltaMode === 2 ? 60 : 1);
      if (kolkoT) return; kolkoT = setTimeout(function () { kolkoT = 0; var ile = miedzy(1, Math.round(Math.abs(kolko) / 160), 3), znak = kolko > 0 ? -1 : 1; if (Math.abs(kolko) > 3 && !koniec) przybliz(znak * ile, p.x - W / 2, p.y - H / 2); kolko = 0; }, 40);
    }, { passive: false });
    sluchaj(dom, 'keydown', function (e) {
      if (e.target !== dom && !naKlawisz(e) || e.altKey || e.ctrlKey || e.metaKey) return; var k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], ile = e.shiftKey ? 3 : 1;
      if (k) pchnij(k[0] * 80 * ile, k[1] * 80 * ile); else if (e.key === '+' || e.key === '=' || e.key === '-' || e.key === '_') przybliz((e.key === '-' || e.key === '_' ? -1 : 1) * ile); else return;
      e.preventDefault(); e.stopPropagation();
    });
    function naKlawisz(e) { return e.target.pmKlik && /^(Arrow|[+=_-]$)/.test(e.key); }
    function pchnij(dx, dy) { var b = cel(), S = skala(b.z); jedzDo({ x: b.x + dx / S, y: b.y + dy / S, z: b.z }); }

    /* ---- rzeczy na mapie ---- */
    function dymek(gdzie, tekst, d) {
      d = d || {}; var e = el('div', 'pm-dymek' + (d.pod ? ' pm-pod' : '') + (d.klasa ? ' ' + d.klasa : ''), nad), k = { e: e, nx: nx(gdzie[1]), ny: ny(gdzie[0]), pod: !!d.pod, odstep: d.odstep === undefined ? 10 : d.odstep }; e.textContent = tekst;
      dymki.push(k); stawDymek(k); return { e: e, usun: function () { var i = dymki.indexOf(k); if (i < 0) return; dymki.splice(i, 1); nad.removeChild(e); } };
    }
    var podKropka = null; function dymekKropki(k) { if (podKropka) { podKropka.usun(); podKropka = null; } if (k && k.napis && !lista().length) podKropka = dymek([lat(k.ny), (k.nx * 360 - 180)], k.napis, { odstep: k.r + 6 }); }
    function kropka(gdzie, d) { // d: r, grubosc, kolor, obwod, krycie, napis, klik
      var e = document.createElementNS(SVG, 'circle'), k = { e: e, nx: nx(gdzie[1]), ny: ny(gdzie[0]), r: 6, napis: d.napis || '' };
      e.setAttribute('class', 'pm-kropka'); e.pmKlik = !!d.klik;
      function styl(n) { if (n.r !== undefined) { k.r = n.r; e.setAttribute('r', n.r); } if (n.grubosc !== undefined) e.setAttribute('stroke-width', n.grubosc); if (n.kolor) e.setAttribute('fill', n.kolor); if (n.obwod) e.setAttribute('stroke', n.obwod); if (n.krycie !== undefined) e.setAttribute('fill-opacity', n.krycie); }
      styl({ r: 6, grubosc: 2, kolor: '#2f7bff', obwod: '#fff', krycie: 0.9 }); styl(d);
      if (d.klik) e.addEventListener('click', d.klik); e.addEventListener('mouseenter', function () { if (Date.now() - dotyk > 700) dymekKropki(k); }); e.addEventListener('mouseleave', function () { dymekKropki(null); });
      kropki.push(k); stawKropke(k); svg.appendChild(e); return { styl: styl, naWierzch: function () { if (svg.lastChild !== e) svg.appendChild(e); } };
    }
    function obrazek(gdzie, tresc, bok, nazwa, klik) {
      var e = el('div', 'pm-obrazek', nad), k = { e: e, nx: nx(gdzie[1]), ny: ny(gdzie[0]), bok: bok }; e.style.width = e.style.height = bok + 'px'; if (tresc) e.appendChild(tresc); if (nazwa) { e.title = nazwa; e.setAttribute('aria-label', nazwa); }
      if (klik) { e.pmKlik = true; e.setAttribute('role', 'button'); e.setAttribute('tabindex', '0'); e.addEventListener('click', klik); e.addEventListener('keydown', function (z) { if (z.key === 'Enter' || z.key === ' ') { z.preventDefault(); z.stopPropagation(); klik(z); } }); e.addEventListener('focus', function () { dom.scrollTop = dom.scrollLeft = 0; if (Date.now() - dotyk < 700 || lista().length) return; var p = punkt(gdzie); if (p.x < 0 || p.y < 0 || p.x > W || p.y > H) pokaz(gdzie); }); }
      obrazki.push(k); stawObrazek(k); return e;
    }

    /* ---- położenie ---- */
    function punkt(g) { var c = cel(), S = skala(c.z); return { x: Math.round(W / 2 + (kopia(nx(g[1]), c.x) - c.x) * S), y: Math.round(H / 2 + (ny(g[0]) - c.y) * S) }; } // w oknie, licząc widok po zakończeniu ruchu
    function pokaz(g) { var c = cel(); jedzDo({ x: kopia(nx(g[1]), c.x), y: ny(g[0]), z: c.z }); }
    function granice() { var c = cel(), S = skala(c.z), x = c.x - Math.floor(c.x), dx = W / 2 / S, dy = H / 2 / S; return { zachod: (x - dx) * 360 - 180, wschod: (x + dx) * 360 - 180, polnoc: lat(c.y - dy), poludnie: lat(c.y + dy), srodek: [lat(c.y), x * 360 - 180] }; }
    function rozmiar() { var w = dom.clientWidth, h = dom.clientHeight; if (w === W && h === H) return false; W = w; H = h; if (!anim) popraw(s); uloz(); return true; }
    function odswiez() { if (!koniec && rozmiar() && W) glos('ruch'); }

    var api = {
      dom: dom, odleglosc: odleglosc, punkt: punkt, granice: granice, pokaz: pokaz, pchnij: pchnij, dymek: dymek, kropka: kropka, obrazek: obrazek, odswiez: odswiez,
      przybl: function () { return Math.round(cel().z); }, rozmiar: function () { return { x: W, y: H }; },
      przybliz: function (ile, g) { var p = g ? punkt(g) : null; przybliz(ile, p ? p.x - W / 2 : 0, p ? p.y - H / 2 : 0); },
      widzi: function (g) { var b = granice(), x = g[1]; if (g[0] < b.poludnie || g[0] > b.polnoc) return false; for (var k = -360; k <= 360; k += 360) if (x + k >= b.zachod && x + k <= b.wschod) return true; return false; },
      ustaw: function (g, z) { animuj(popraw({ x: nx(g[1]), y: ny(g[0]), z: z === undefined ? cel().z : Math.round(z) }), 0); },
      dopasuj: function (l, zapas, max) { // największe przybliżenie, przy którym widać wszystkie punkty
        if (!l.length) return; var x = l.map(function (g) { return nx(g[1]); }), y = l.map(function (g) { return ny(g[0]); }), x0 = Math.min.apply(null, x), x1 = Math.max.apply(null, x), y0 = Math.min.apply(null, y), y1 = Math.max.apply(null, y), k = Math.min((W - 2 * zapas) / (x1 - x0), (H - 2 * zapas) / (y1 - y0)), z = k > 0 && isFinite(k) ? Math.floor(Math.log(k / KAF) / Math.LN2 + 1e-9) : k > 0 ? MAX : MIN;
        animuj(popraw({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: miedzy(MIN, z, max === undefined ? MAX : Math.min(MAX, max)) }), 0);
      },
      podklad: function (l) { // podmienia wszystkie warstwy; podpis może mieć odnośnik: { podpis: '© OpenStreetMap', odnosnik: 'https://…' }
        podklad.forEach(function (w) { Object.keys(w.pietra).forEach(function (z) { Object.keys(w.pietra[z].k).forEach(function (n) { usunKafelek(w.pietra[z], n); }); }); tlo.removeChild(w.e); });
        podklad = l.map(function (w) { return { adres: w.adres, max: w.max === undefined ? MAX : w.max, e: el('div', 'pm-warstwa', tlo), pietra: {} }; }); podpis.textContent = '';
        l.forEach(function (w) { if (!w.podpis) return; if (podpis.firstChild) podpis.appendChild(document.createTextNode(' · ')); var a = el(w.odnosnik ? 'a' : 'span', '', podpis); a.textContent = w.podpis; if (w.odnosnik) { a.href = w.odnosnik; a.target = '_blank'; a.rel = 'noopener'; } }); kafelki();
      },
      czyscKropki: function () { dymekKropki(null); kropki = []; while (svg.firstChild) svg.removeChild(svg.firstChild); },
      po: function (co, f) { sluch[co].push(f); return api; },
      usun: function () { koniec = true; cancelAnimationFrame(klatka); clearTimeout(kolkoT); sprzatanie.forEach(function (f) { f(); }); api.podklad([]); dom.textContent = ''; dom.classList.remove('paker-mapa'); }
    };
    if (window.ResizeObserver) { var ro = new ResizeObserver(function () { odswiez(); }); ro.observe(dom); sprzatanie.push(function () { ro.disconnect(); }); } else sluchaj(window, 'resize', odswiez);
    rozmiar(); popraw(s); uloz(); return api;
  }
  PakerMapa.odleglosc = odleglosc;
  return PakerMapa;
})();
if (typeof window !== 'undefined') window.PakerMapa = PakerMapa;
