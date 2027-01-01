/* Programy Paker na telewizorach Hisense, Toshiba i innych z systemem VIDAA: przycisk Wstecz i wyjście z programu.
   Ten sam plik leży w IPTV-by-Paker (tv/src), Radio-by-Paker (tv/src) i na stronie (scripts/wideo-tv/src). GPL-3.0, (C) 2026 PakerSoft (pakersoft.com) */
(function () {
  'use strict';
  var menu = /[?&]menu=1/.test(location.search), last = 0, back = null, MENU = '/vidaa/';
  function exit() {
    if (menu) { location.replace(MENU); return; } // otwarty z naszej strony: wraca do wyboru programów
    try { if (window.Hisense_Exit) window.Hisense_Exit(); } catch (e) { /* starszy telewizor */ }
    window.close(); // zainstalowany: tak telewizor zamyka program
    setTimeout(function () { location.replace(MENU); }, 600); // zwykła karta przeglądarki nie daje się zamknąć
  }
  function guard() { try { history.pushState({ vidaa: 1 }, ''); } catch (e) { /* bez historii */ } }
  function step() { var t = Date.now(); if (t - last < 250) return; last = t; if (back) back(); } // telewizor potrafi wysłać i klawisz, i krok w historii
  window.PakerVidaa = {
    exit: exit,
    /* f() zamyka jedno okno albo wychodzi z programu */
    onBack: function (f) { back = f; guard(); window.addEventListener('popstate', function () { guard(); step(); }); }
  };
  window.addEventListener('keydown', function (e) {
    if (!back || !e.isTrusted || [8, 27, 461, 10009].indexOf(e.keyCode) < 0) return;
    e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) step();
  }, true);
})();
