/* Radio by Paker na telewizorach Samsung (Tizen) i LG (webOS): przyciski pilota, wyjście z programu i powrót do grania.
   GPL-3.0, (C) 2026 PakerSoft (pakersoft.com) */
(function () {
  'use strict';
  var tizen = window.tizen, lg = window.webOSSystem || window.PalmSystem, vidaa = window.PakerVidaa;
  window.PakerTv = true;
  window.PakerTvApp = { name: vidaa ? 'vidaa' : tizen ? 'samsung' : 'lg', version: '__VERSION__' };
  if (!flexGap()) document.documentElement.classList.add('nogap');
  function flexGap() { // stare telewizory znają odstępy tylko w siatce, a nie w wierszach
    var a = document.createElement('div'); a.style.cssText = 'display:flex;flex-direction:column;row-gap:1px;position:absolute;visibility:hidden';
    a.appendChild(document.createElement('div')); a.appendChild(document.createElement('div')); document.documentElement.appendChild(a);
    var ok = a.scrollHeight === 1; a.parentNode.removeChild(a); return ok;
  }
  /* Samsung oddaje te klawisze tylko na prośbę */
  if (tizen && tizen.tvinputdevice) ['MediaPlay', 'MediaPause', 'MediaPlayPause', 'MediaStop', 'MediaTrackPrevious', 'MediaTrackNext', 'MediaRewind', 'MediaFastForward', 'ChannelUp', 'ChannelDown'].forEach(function (k) {
    try { tizen.tvinputdevice.registerKey(k); } catch (e) { /* pilot bez tego klawisza */ }
  });
  var KEYS = { 10009: 'back', 461: 'back', 27: 'back', 10252: 'toggle', 463: 'toggle', 415: 'play', 19: 'pause', 413: 'pause', 10233: 'next', 10232: 'prev', 417: 'next', 412: 'prev', 427: 'zoomin', 428: 'zoomout', 33: 'zoomin', 34: 'zoomout' };
  function exit() {
    if (vidaa) { vidaa.exit(); return; }
    if (tizen) { try { tizen.application.getCurrentApplication().exit(); return; } catch (e) { /* podgląd w przeglądarce */ } }
    if (lg && lg.platformBack) lg.platformBack(); else window.close();
  }
  if (vidaa) vidaa.onBack(function () { if (!window.Radio || window.Radio.key('back') !== 'ok') exit(); });
  window.addEventListener('keydown', function (e) {
    var k = KEYS[e.keyCode], R = window.Radio; if (!k || !R || !e.isTrusted) return; // Escape wysyłany przez sam program zostaje dla okien
    e.preventDefault(); e.stopImmediatePropagation(); if (e.repeat) return;
    if (k === 'back') { if (R.key('back') !== 'ok') exit(); return; }
    if (k === 'play' || k === 'pause') { if (R.on() !== (k === 'play')) R.key('toggle'); return; }
    R.key(k);
  }, true);
  /* Program w tle: telewizor i tak zabiera dźwięk, więc radio staje, a po powrocie gra dalej tę samą stację */
  var was = false;
  document.addEventListener('visibilitychange', function () {
    var R = window.Radio; if (!R) return;
    if (document.hidden) { was = R.on(); if (was) R.key('toggle'); } else if (was) { was = false; if (!R.on()) R.key('toggle'); }
  });
})();
