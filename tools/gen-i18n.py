#!/usr/bin/env python3
"""Buduje shared/i18n.js ze słownika i18n/*.txt (pl|en|de|fr|es|it|pt|nl|cs|sk|uk|ru|tr|zh) i sprawdza, czy app.js ma komplet tłumaczeń."""
import json, re, sys, glob, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CODES = ["en", "de", "fr", "es", "it", "pt", "nl", "cs", "sk", "uk", "ru", "tr", "zh"]
NAMES = {"pl": "Polski", "en": "English", "de": "Deutsch", "fr": "Français", "es": "Español", "it": "Italiano", "pt": "Português", "nl": "Nederlands", "cs": "Čeština", "sk": "Slovenčina", "uk": "Українська", "ru": "Русский", "tr": "Türkçe", "zh": "中文"}
APP = json.load(open(os.path.join(ROOT, "i18n", "names.json"), encoding="utf-8"))
D = {}
for f in sorted(glob.glob(os.path.join(ROOT, "i18n", "strings*.txt"))):
    for n, line in enumerate(open(f, encoding="utf-8"), 1):
        line = line.rstrip("\n")
        if not line.strip() or line.startswith("#"): continue
        p = line.split("|")
        if len(p) != 14: sys.exit(f"{f}:{n}: {len(p)} kolumn zamiast 14")
        D[p[0]] = p[1:]
src = open(os.path.join(ROOT, "shared", "app.js"), encoding="utf-8").read()
keys = set(m.group(1) for m in re.finditer(r"T\('((?:[^'\\]|\\.)*)'", src))
miss = sorted(k for k in keys if k not in D)
if miss: sys.exit("Brak tłumaczeń:\n" + "\n".join(miss))
for k, v in D.items():
    want = sorted(set(re.findall(r"\{\w+\}", k)))
    for c, t in zip(CODES, v):
        if sorted(set(re.findall(r"\{\w+\}", t))) != want: sys.exit(f"Zmienne nie pasują ({c}): {k}")
out = """/* Tłumaczenia interfejsu (plik generowany: tools/gen-i18n.py z i18n/*.txt). Kluczem jest tekst polski.
   Język: wybrany ręcznie, inaczej systemowy, a gdy go nie ma na liście – angielski. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PakerI18n = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const NAMES = %s;
  const APP_NAMES = %s;
  const CODES = %s;
  const D = %s;
  function pick(saved, system) {
    if (NAMES[saved]) return saved;
    for (const tag of [].concat(system || [])) {
      const c = String(tag).toLowerCase().split(/[-_]/)[0];
      if (NAMES[c]) return c;
    }
    return 'en';
  }
  function translator(lang) {
    const i = CODES.indexOf(lang);
    return function (key, vars) {
      let s = i < 0 || !D[key] ? (lang === 'pl' ? key : (D[key] ? D[key][0] : key)) : D[key][i];
      if (vars) s = s.replace(/\\{(\\w+)\\}/g, (m, k) => (k in vars ? vars[k] : m));
      return s;
    };
  }
  return { NAMES, CODES, D, APP_NAMES, pick, translator };
});
""" % (json.dumps(NAMES, ensure_ascii=False), json.dumps(APP, ensure_ascii=False), json.dumps(CODES), json.dumps({k: D[k] for k in D if k in keys}, ensure_ascii=False, indent=0))
open(os.path.join(ROOT, "shared", "i18n.js"), "w", encoding="utf-8").write(out)
print(f"i18n.js: {len(keys)} tekstów × 14 języków")
