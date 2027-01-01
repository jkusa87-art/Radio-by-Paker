/* Pakiety na telewizory z tych samych plików shared/: node tv/build.js
   Wynik: tv/out/samsung (projekt Tizen), tv/out/Radio-Samsung-unsigned.wgt, tv/out/lg, tv/out/Radio-LG.ipk
   Telewizory mają stare przeglądarki (Samsung 2018 = Chromium 56, LG 2018 = Chromium 53), więc kod i styl są przepisywane na starszą składnię. */
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const root = path.join(__dirname, '..'), out = path.join(__dirname, 'out'), shared = path.join(root, 'shared');
const mod = path.join(__dirname, 'node_modules'), esbuild = require(path.join(mod, 'esbuild')), regexpu = require(path.join(mod, 'regexpu-core'));
const version = JSON.parse(fs.readFileSync(path.join(root, 'desktop/package.json'), 'utf8')).version;
const read = (f) => fs.readFileSync(f, 'utf8'), ver = (s) => s.replace(/__VERSION__/g, version);
/* \\p{L} w wyrażeniach zna dopiero Chromium 64: zamieniamy na listę liter */
const letters = (code) => code.replace(/\/((?:\[[^\]\n]*\\p\{[^\]\n]*\])\+?)\/gu/g, (m, p) => `/${regexpu(p, 'u', { unicodePropertyEscapes: 'transform' })}/gu`);
const js = (code) => { const c = esbuild.transformSync(letters(code), { loader: 'js', target: 'es2015', charset: 'utf8' }).code; if (/\\p\{/.test(c)) throw new Error('\\p{…} nie działa na starych telewizorach'); return c; };

/* Styl: esbuild nie rozpisuje :is() i min(), a stara przeglądarka wyrzuca wtedy całą regułę */
function split(s) { const a = []; let d = 0, w = ''; for (const c of s) { if (c === '(') d++; if (c === ')') d--; if (c === ',' && !d) { a.push(w); w = ''; } else w += c; } return a.concat(w).map((x) => x.trim()); }
function flat(sel) {
  const i = sel.indexOf(':is('); if (i < 0) return [sel];
  let d = 0, e = i + 3; for (; e < sel.length; e++) { if (sel[e] === '(') d++; if (sel[e] === ')' && !--d) break; }
  return [].concat(...split(sel.slice(i + 4, e)).map((x) => flat(sel.slice(0, i) + x + sel.slice(e + 1))));
}
function css(text) {
  text = text.replace(/\/\*[^]*?\*\//g, '').replace(/([^{}]+)\{([^{}]*)\}/g, (all, sel, body) => {
    if (/^\s*(@|from|to|\d+%)/.test(sel)) return all;
    const list = [].concat(...split(sel.trim()).map(flat)), old = list.filter((s) => !/:has\(|:focus-visible/.test(s)), fresh = list.filter((s) => !old.includes(s));
    body = body.replace(/([\w-]+)\s*:\s*((?:min|max|clamp)\([^;]*)/g, (m, p, v) => { const f = split(v.slice(v.indexOf('(') + 1, v.lastIndexOf(')'))); return /^(min|max|clamp)\([^()]*(\([^()]*\)[^()]*)*\)( !important)?$/.test(v.trim()) ? `${p}: ${f[v.startsWith('clamp') ? 1 : 0]}${/!important/.test(v) ? ' !important' : ''}; ${m}` : m; });
    body = body.replace(/display:\s*grid;\s*place-items:\s*center/, 'display: flex; align-items: center; justify-content: center').replace(/hsl\(((?:[^,%])+?) ([\d.]+%) ([\d.]+%)\)/g, 'hsl($1, $2, $3)');
    const g = body.match(/(?:^|;)\s*gap:\s*(\d+px)/), flex = /display:\s*(inline-)?flex/.test(body), grid = /display:\s*grid/.test(body);
    let r = '';
    if (old.length) r += `${old.join(', ')} {${body}}\n`;
    for (const s of fresh) r += `${s} {${body}}\n`; // osobno, bo nieznany selektor unieważnia całą listę
    if (g && !grid && old.length) { const col = /flex-direction:\s*column/.test(body); r += old.map((s) => `${/^html\b/.test(s) ? s.replace(/^html/, 'html.nogap') : 'html.nogap ' + s} > * + *`).join(', ') + ` { ${col ? 'margin-top' : 'margin-left'}: ${g[1]}; }\n`; }
    return r;
  });
  return esbuild.transformSync(text, { loader: 'css', target: ['chrome53'], charset: 'utf8' }).code;
}

fs.rmSync(out, { recursive: true, force: true });
const app = path.join(out, 'app'); fs.mkdirSync(path.join(app, 'lib'), { recursive: true });
for (const f of ['app.js', 'core.js', 'sound.js', 'i18n.js', 'paker-theme.js', 'layout-check.js', 'miasta.js']) fs.writeFileSync(path.join(app, f), js(read(path.join(shared, f))));
/* bez paska z innymi programami i bez pytania o nową wersję (robi to sklep telewizora); zostaje pilot i klawiatura ekranowa */
const ads = read(path.join(shared, 'paker-ads.js')), a = ads.indexOf('/* Klawiatura telewizora'), b = ads.indexOf('/* Paker – pytanie o nową wersję');
if (a < 0 || b < a) throw new Error('paker-ads.js: brak pilota');
fs.writeFileSync(path.join(app, 'pilot.js'), js(ads.slice(a, b)));
fs.writeFileSync(path.join(app, 'start.js'), ver(read(path.join(__dirname, 'src/start.js'))));
fs.writeFileSync(path.join(app, 'stare.js'), [read(path.join(mod, 'core-js-bundle/minified.js')), read(path.join(mod, 'abortcontroller-polyfill/dist/abortcontroller-polyfill-only.js')), read(path.join(__dirname, 'src/dom.js'))].join('\n;\n').replace(/\/\/# sourceMappingURL.*$/gm, ''));
/* nazwy krajów po ludzku: Intl.DisplayNames jest dopiero od Chromium 81 */
const langs = Object.keys(JSON.parse(JSON.stringify(require(path.join(shared, 'i18n.js')).NAMES))), codes = [];
for (let i = 65; i < 91; i++) for (let j = 65; j < 91; j++) { const c = String.fromCharCode(i, j); if (new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' }).of(c)) codes.push(c); }
fs.writeFileSync(path.join(app, 'kraje.js'), `(function(){if(window.Intl&&Intl.DisplayNames)return;var C=${JSON.stringify(codes.join(' '))}.split(' '),N=${JSON.stringify(Object.fromEntries(langs.map((l) => { const d = new Intl.DisplayNames([l], { type: 'region' }); return [l, codes.map((c) => d.of(c)).join('|')]; })))};
Intl.DisplayNames=function(l){var a=(N[l[0]]||N.en).split('|');this.of=function(c){var i=C.indexOf(c);return i<0?c:a[i];};};})();\n`);
fs.writeFileSync(path.join(app, 'style.css'), css(read(path.join(shared, 'style.css'))) + '\n' + read(path.join(__dirname, 'src/tv.css')));
for (const f of ['hls.min.js', 'paker-mapa.js', 'paker-mapa.css']) fs.copyFileSync(path.join(shared, 'lib', f), path.join(app, 'lib', f));
for (const f of ['icon.png', 'icon-anim.webp']) fs.copyFileSync(path.join(shared, f), path.join(app, f));
fs.copyFileSync(path.join(root, 'LICENSE.txt'), path.join(app, 'LICENSE.txt')); fs.copyFileSync(path.join(root, 'THIRD-PARTY-NOTICES.txt'), path.join(app, 'THIRD-PARTY-NOTICES.txt'));
let html = read(path.join(shared, 'index.html'));
const swap = (x, y) => { if (!html.includes(x)) throw new Error('index.html: ' + x); html = html.replace(x, y); };
swap('width=device-width,initial-scale=1,viewport-fit=cover', 'width=1280, user-scalable=no'); // telewizor sam powiększa do 1920 × 1080
swap('<link rel="manifest" href="manifest.webmanifest">', '');
swap('<script src="paker-theme.js"></script>', '<script src="stare.js"></script><script src="kraje.js"></script><script src="start.js"></script><script src="paker-theme.js"></script>');
swap('<script src="paker-ads.js" data-app="radio" data-compact defer></script>', '<script src="pilot.js"></script>');
fs.writeFileSync(path.join(app, 'index.html'), html);

/* Hisense i inne telewizory z systemem VIDAA otwierają program ze strony: tv/out/vidaa → pakersoft.com/vidaa/radio/ */
const vi = path.join(out, 'vidaa'), fix = (f, x, y) => { const p = path.join(vi, f), t = read(p); if (t.split(x).length !== 2) throw new Error(`vidaa ${f}: ${x}`); fs.writeFileSync(p, t.replace(x, () => y)); };
fs.cpSync(app, vi, { recursive: true }); fs.copyFileSync(path.join(__dirname, 'src/vidaa.js'), path.join(vi, 'vidaa.js'));
fix('index.html', '<script src="start.js">', '<script src="vidaa.js"></script><script src="start.js">');
/* strona https gra tylko stacje https, tak jak zwykła wersja w przeglądarce */
const WEB = 'web = !android && !desktop && !TV;', code = read(path.join(shared, 'app.js')); if (code.split(WEB).length !== 2) throw new Error('app.js: ' + WEB);
fs.writeFileSync(path.join(vi, 'app.js'), js(code.replace(WEB, 'web = true;')));
/* nowa zawartość = nowy adres pliku, bo telewizory długo trzymają stare */
fs.writeFileSync(path.join(vi, 'index.html'), read(path.join(vi, 'index.html')).replace(/((?:src|href)=")([\w./-]+\.(?:js|css))"/g, (m, a, f) => `${a}${f}?v=${require('crypto').createHash('sha1').update(fs.readFileSync(path.join(vi, f))).digest('hex').slice(0, 8)}"`).replace('<title>', '<meta name="robots" content="noindex"><title>'));

const sam = path.join(out, 'samsung'), lg = path.join(out, 'lg');
for (const d of [sam, lg]) fs.cpSync(app, d, { recursive: true });
fs.writeFileSync(path.join(sam, 'config.xml'), ver(read(path.join(__dirname, 'config.xml'))));
fs.writeFileSync(path.join(lg, 'appinfo.json'), ver(read(path.join(__dirname, 'appinfo.json'))));
for (const n of ['icon80.png', 'icon130.png']) fs.copyFileSync(path.join(__dirname, 'img', n), path.join(lg, n));
execFileSync('zip', ['-qr9X', path.join(out, 'Radio-Samsung-unsigned.wgt'), '.'], { cwd: sam });
execFileSync(process.execPath, [path.join(mod, '@webos-tools/cli/bin/ares-package.js'), lg, '-o', out, '--no-minify'], { stdio: 'inherit' });
fs.renameSync(path.join(out, `com.pakersoft.radio_${version}_all.ipk`), path.join(out, 'Radio-LG.ipk'));
console.log('OK', version, fs.readdirSync(out).join(' '));
