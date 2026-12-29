/* Brakujące funkcje strony w starych telewizorach (reszta języka: core-js) */
(function () {
  var E = Element.prototype, D = Document.prototype, F = DocumentFragment.prototype;
  function nodes(a) { var f = document.createDocumentFragment(); Array.prototype.forEach.call(a, function (x) { f.appendChild(x instanceof Node ? x : document.createTextNode(String(x))); }); return f; }
  [E, D, F].forEach(function (p) {
    if (!p.append) p.append = function () { this.appendChild(nodes(arguments)); };
    if (!p.prepend) p.prepend = function () { this.insertBefore(nodes(arguments), this.firstChild); };
    if (!p.replaceChildren) p.replaceChildren = function () { while (this.firstChild) this.removeChild(this.firstChild); this.appendChild(nodes(arguments)); };
  });
  if (!E.replaceWith) E.replaceWith = function () { if (this.parentNode) this.parentNode.replaceChild(nodes(arguments), this); };
  if (!E.toggleAttribute) E.toggleAttribute = function (n, on) { if (on === undefined) on = !this.hasAttribute(n); if (on) this.setAttribute(n, ''); else this.removeAttribute(n); return on; };
  if (!('isConnected' in Node.prototype)) Object.defineProperty(Node.prototype, 'isConnected', { get: function () { return document.documentElement.contains(this); } });
  if (!E.scrollBy) E.scrollBy = function (x, y) { if (x && typeof x === 'object') { y = x.top; x = x.left; } this.scrollLeft += x || 0; this.scrollTop += y || 0; };
  if (!window.queueMicrotask) window.queueMicrotask = function (f) { Promise.resolve().then(f); };
  /* okna <dialog> */
  if (!window.HTMLDialogElement) {
    E.showModal = E.show = function () { this.setAttribute('open', ''); this.style.cssText += ';display:block;position:fixed;z-index:9999;left:50%;top:50%;transform:translate(-50%,-50%);margin:0'; };
    E.close = function () { this.removeAttribute('open'); this.style.display = 'none'; this.dispatchEvent(new Event('close')); };
  }
  /* fokus bez przewijania */
  var ok = false; try { document.createElement('div').focus(Object.defineProperty({}, 'preventScroll', { get: function () { ok = true; } })); } catch (e) { /* stara przeglądarka */ }
  /* przewijanie do środka: Chromium 53–60 rozumie tylko true/false */
  if (!('scrollBehavior' in document.documentElement.style)) { var old = E.scrollIntoView; E.scrollIntoView = function (o) { if (o && typeof o === 'object') { if (this.scrollIntoViewIfNeeded) this.scrollIntoViewIfNeeded(o.block === 'center'); else old.call(this, false); } else old.apply(this, arguments); }; }
})();
