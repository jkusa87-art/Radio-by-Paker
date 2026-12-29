// Miasta do mapy stacji: npm i all-the-cities (dane GeoNames, CC BY 4.0), potem NODE_PATH=…/node_modules node tools/gen-miasta.js -> shared/miasta.js
const fs = require('fs'), path = require('path'), all = require('all-the-cities'), by = {};
for (const c of all) if (c.population > 0 && !/^(PPLX|PPLH|PPLQ|PPLW)$/.test(c.featureCode)) (by[c.country] = by[c.country] || []).push(c);
const min = { PL: 5000, CZ: 12000, SK: 12000, DE: 25000, AT: 9000, LT: 9000, US: 45000, CN: 400000, IN: 200000, BR: 80000, RU: 70000, MX: 80000, JP: 150000, ID: 200000, TR: 70000 };
/* miasta pod nazwą używaną na miejscu */
const own = {"PL": {"Warsaw": "Warszawa"}, "DE": {"Munich": "München", "Nuremberg": "Nürnberg", "Hanover": "Hannover"}, "AT": {"Vienna": "Wien"}, "CZ": {"Prague": "Praha"}, "IT": {"Rome": "Roma", "Milan": "Milano", "Naples": "Napoli", "Turin": "Torino", "Florence": "Firenze", "Venice": "Venezia", "Genoa": "Genova"}, "PT": {"Lisbon": "Lisboa"}, "ES": {"Seville": "Sevilla"}, "DK": {"Copenhagen": "København"}, "BE": {"Brussels": "Bruxelles"}, "NL": {"The Hague": "Den Haag"}, "US": {"Washington, D.C.": "Washington"}, "RO": {"Bucharest": "București"}, "RS": {"Belgrade": "Beograd"}};
const out = {}; let n = 0;
for (const cc of Object.keys(by).sort()) {
  const l = by[cc].sort((a, b) => b.population - a.population), seen = new Set();
  out[cc] = l.filter((c, i) => (i < 12 || c.population >= (min[cc] || 40000)) && !seen.has(c.name) && seen.add(c.name)).map((c) => { n++; return ((own[cc] || {})[c.name] || c.name).replace(/[|;]/g, ' ') + '|' + Math.round(c.loc.coordinates[1] * 100) + '|' + Math.round(c.loc.coordinates[0] * 100); }).join(';');
}
fs.writeFileSync(path.join(__dirname, '../shared/miasta.js'), `/* Miasta świata do mapy stacji: nazwa|szerokość|długość (w setnych stopnia), od największego. Dane: GeoNames (geonames.org), CC BY 4.0. Plik z tools/gen-miasta.js. */\n(function (root) { root.PakerMiasta = ${JSON.stringify(out)}; if (typeof module === 'object' && module.exports) module.exports = root.PakerMiasta; })(typeof self !== 'undefined' ? self : this);\n`);
console.log(n, 'miast', Object.keys(out).length, 'krajów');
