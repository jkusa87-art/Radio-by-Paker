/* Radio by Paker — komputer (Electron).
   Okno pokazuje wspólny interfejs (app/). Proces główny: odczyt „teraz gra” ze strumienia (metadane ICY),
   nagłówki CORS dla strumieni HLS, własny User-Agent dla katalogu stacji. */
const { app, BrowserWindow, ipcMain, Menu, shell, session, Tray, nativeImage, globalShortcut } = require('electron');
require('./menu-pol.js'); // Wklej pod prawym przyciskiem
const fs = require('fs');
const path = require('path');
const saveDir = require('./paker-folder')('Radio', 'Radio'); // Pulpit/Paker/<nazwa>, do zmiany w ustawieniach
const http = require('http');
const https = require('https');
const { pathToFileURL } = require('url');
const { randomBytes } = require('crypto');
const S = require('./security');
const pilot = require('./pilot'); // Telepilot: sterowanie z drugiego telefonu
const mowa = require('./mowa'); // szukanie stacji głosem
const APP_URL = pathToFileURL(path.join(__dirname, 'app', 'index.html')).href;
const trusted = e => win && !win.isDestroyed() && e.sender === win.webContents && e.senderFrame === win.webContents.mainFrame && e.senderFrame.url === APP_URL;
let streamRoot = null, streamHttp = false, allowed = new Set();
const rejectedRedirects = new Set();
function authorize(u) {
  const safe = S.streamUrl(u, streamHttp);
  if (!streamRoot || !safe || (streamRoot.startsWith('https:') && !safe.startsWith('https:')) || allowed.size > 4096) return false;
  allowed.add(safe); return true;
}
function streamRequest(d) {
  return win && d.webContentsId === win.webContents.id && ['media', 'xhr'].includes(d.resourceType) && allowed.has(d.url);
}

let win = null, tray = null, curLang = '';
const openExternal = u => { const safe = S.streamUrl(u, true); if (safe) shell.openExternal(safe).catch(() => {}); };
const UA = () => 'RadioByPaker/' + app.getVersion();
function appTitle(l) {
  try { const I = require(path.join(__dirname, 'app', 'i18n.js')); return I.APP_NAMES[l || I.pick('', [app.getLocale()])] || I.APP_NAMES.en; }
  catch { return 'Radio by Paker'; }
}
function createWindow() {
  win = new BrowserWindow({
    width: 1180, height: 760, minWidth: 420, minHeight: 520, backgroundColor: '#0b101b',
    title: appTitle(), icon: path.join(__dirname, 'icon.png'), show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false },
  });
  win.once('ready-to-show', () => win.show());
  win.loadFile(path.join(__dirname, 'app', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => { openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (url !== APP_URL) e.preventDefault(); });
  // Minimize uses the native taskbar behavior, with playback unchanged.
  // Closing destroys the renderer (including its audio/HLS player) and quits Electron.
  win.on('close', () => {
    win.webContents.setAudioMuted(true);
    icyStop(); recStop(); tsStop();
    allowed.clear(); streamRoot = null;
  });
  win.on('closed', () => { win = null; });
}

/* ---------- „teraz gra”: krótko łączymy się ze strumieniem i czytamy pierwszy blok metadanych ICY ---------- */
const CE = new Set(['PL', 'CZ', 'SK', 'HU', 'SI', 'HR', 'RO', 'BA', 'RS', 'AL']);
const CYR = new Set(['RU', 'UA', 'BY', 'BG', 'MK', 'KZ']);
function decode(buf, cc) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); }
  catch { try { return new TextDecoder(CE.has(cc) ? 'windows-1250' : CYR.has(cc) ? 'windows-1251' : 'windows-1252').decode(buf); } catch { return buf.toString('latin1'); } }
}
function icyOnce(url, cc, hops = 0) {
  return new Promise((resolve) => {
    let done = false, req; const deadline = setTimeout(() => fin(null), 12000);
    const fin = (v) => { if (done) return; done = true; clearTimeout(deadline); try { req && req.destroy(); } catch { /* ignoruj */ } resolve(v); };
    let u; try { const safe = S.streamUrl(url, streamHttp); if (!safe) throw Error('URL'); u = new URL(safe); } catch { return fin(null); }
    const mod = u.protocol === 'https:' ? https : u.protocol === 'http:' ? http : null;
    if (!mod) return fin(null);
    req = mod.get(u, { headers: { 'Icy-MetaData': '1', 'User-Agent': UA(), Accept: '*/*' }, timeout: 12000, lookup: S.checkedLookup }, (r) => {
      if ([301, 302, 303, 307, 308].includes(r.statusCode) && r.headers.location && hops < 5) {
        const next = S.redirect(u.href, r.headers.location, streamHttp, hops); if (!next) return fin(null);
        done = true; clearTimeout(deadline); req.destroy(); icyOnce(next, cc, hops + 1).then(resolve); return;
      }
      const mi = S.icyInterval(r.headers['icy-metaint']);
      if (r.statusCode !== 200 || !mi || mi > 512000) { r.resume(); return fin(null); }
      let chunks = [], len = 0;
      r.on('data', (c) => {
        c = c.subarray(0, Math.max(0, mi + 4081 - len)); chunks.push(c); len += c.length;
        if (len <= mi) return;
        const buf = Buffer.concat(chunks); chunks = [buf];
        const L = buf[mi] * 16;
        if (L === 0) return fin('');
        if (buf.length >= mi + 1 + L) {
          const s = decode(buf.subarray(mi + 1, mi + 1 + L), cc).replace(/\0+$/, '');
          const m = /StreamTitle='([\s\S]*?)';/.exec(s);
          fin(m ? m[1].trim() : '');
        }
      });
      r.on('error', () => fin(null));
      r.on('end', () => fin(null));
    });
    req.on('timeout', () => fin(null));
    req.on('error', () => fin(null));
  });
}
let icyTimer = null, icySeq = 0, icyLast = null;
function icyStop() { icySeq++; if (icyTimer) clearInterval(icyTimer); icyTimer = null; icyLast = null; }
function icyWatch(url, cc) {
  icyStop();
  const seq = icySeq; let fails = 0, busy = false;
  const tick = async () => {
    if (busy) return; busy = true;
    const t = await icyOnce(url, cc); busy = false;
    if (seq !== icySeq) return;
    if (t === null) { if (++fails >= 3) { if (win) win.webContents.send('icy', ''); icyStop(); } return; }
    fails = 0;
    icyLast = t; if (win) win.webContents.send('icy', t);
  };
  tick(); icyTimer = setInterval(tick, 20000);
}

/* ---------- zasobnik systemowy: sterowanie podczas minimalizacji ---------- */
function tr(k) {
  try { const I = require(path.join(__dirname, 'app', 'i18n.js')); return I.translator(curLang || I.pick('', [app.getLocale()]))(k); } catch { return k; }
}
function showWin() { if (!win) return; if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
/* Klawisze multimedialne bierzemy tylko wtedy, gdy radio milczy (żeby je włączyć). Gdy gra, obsługuje je silnik przeglądarki,
   a on przy okazji mówi systemowi, co leci: widać to w panelu Windows i na pasku zadań. Zajęte klawisze wyłączają to zgłaszanie. */
let keysOn = false;
function mediaKeys(on) {
  if (on === keysOn) return; keysOn = on;
  for (const [key, k] of [['MediaPlayPause', 'toggle'], ['MediaNextTrack', 'next'], ['MediaPreviousTrack', 'prev']]) {
    try { if (on) globalShortcut.register(key, () => sendKey(k)); else globalShortcut.unregister(key); } catch { /* klawisz zajęty */ }
  }
}
function sendKey(k) { if (win) win.webContents.send('key', k); }
function buildTray() {
  if (tray) { tray.setToolTip(appTitle(curLang)); tray.setContextMenu(Menu.buildFromTemplate(trayMenu())); return; }
  let img = nativeImage.createFromPath(path.join(__dirname, 'icon.png'));
  if (!img.isEmpty()) img = img.resize({ width: 32, height: 32 });
  tray = new Tray(img);
  tray.on('click', showWin);
  buildTray();
}
function trayMenu() {
  return [
    { label: tr('Pokaż okno'), click: showWin },
    { type: 'separator' },
    { label: tr('Poprzednia stacja'), click: () => sendKey('prev') },
    { label: tr('Odtwórz') + ' / ' + tr('Zatrzymaj'), click: () => sendKey('toggle') },
    { label: tr('Następna stacja'), click: () => sendKey('next') },
    { type: 'separator' },
    { label: tr('Zakończ program'), click: () => app.quit() },
  ];
}

/* ---------- nagrywanie strumienia do pliku (bez HLS) ---------- */
let rec = null, recPending = null, recSeq = 0;
function safeName(n) { return String(n || 'radio').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'radio'; }
function recSend(o) { if (win) win.webContents.send('rec', o); }
function recStop() {
  recSeq++; if (recPending) { recPending.destroy(); recPending = null; }
  if (!rec) return;
  const r = rec; rec = null;
  try { r.req.destroy(); } catch { /* ignoruj */ }
  try { r.out.end(); } catch { /* ignoruj */ }
  recSend({ on: false, file: r.file, bytes: r.bytes });
}
function recStart(url, name, hops = 0, seq = 0) {
  if (hops === 0) { recStop(); seq = recSeq; }
  let u; try { const safe = S.streamUrl(url, streamHttp); if (!safe) throw Error('URL'); u = new URL(safe); } catch { return recSend({ on: false, error: 1 }); }
  const mod = u.protocol === 'https:' ? https : u.protocol === 'http:' ? http : null;
  if (!mod) return recSend({ on: false, error: 1 });
  const req = mod.get(u, { headers: { 'User-Agent': UA(), Accept: '*/*' }, timeout: 15000, lookup: S.checkedLookup }, (r) => {
    if (seq !== recSeq) { r.destroy(); return; }
    recPending = null;
    if ([301, 302, 303, 307, 308].includes(r.statusCode)) { const next = S.redirect(u.href, r.headers.location, streamHttp, hops); r.destroy(); if (!next) return recSend({ on: false, error: 1 }); return recStart(next, name, hops + 1, seq); }
    if (r.statusCode !== 200) { r.destroy(); return recSend({ on: false, error: 1 }); }
    const ct = String(r.headers['content-type'] || '').toLowerCase();
    if (/mpegurl|m3u8/.test(ct)) { r.destroy(); return recSend({ on: false, error: 2 }); }
    if (!/^(audio\/|application\/ogg)/i.test(ct)) { r.destroy(); return recSend({ on: false, error: 1 }); }
    const ext = /aac|mp4|m4a/.test(ct) ? 'aac' : /ogg|opus|vorbis/.test(ct) ? 'ogg' : 'mp3';
    const dir = saveDir();
    const d = new Date(), z = (n) => String(n).padStart(2, '0');
    const file = path.join(dir, safeName(name) + ' ' + d.getFullYear() + z(d.getMonth() + 1) + z(d.getDate()) + '-' + z(d.getHours()) + z(d.getMinutes()) + z(d.getSeconds()) + '.' + ext);
    const out = fs.createWriteStream(file, { flags: 'wx' });
    rec = { req, out, file, bytes: 0 };
    const mine = rec;
    r.on('data', (c) => { mine.bytes += c.length; });
    out.on('error', () => { if (rec === mine) { recStop(); recSend({ on: false, error: 1 }); } });
    r.pipe(out);
    r.on('end', () => { if (rec === mine) recStop(); });
    r.on('error', () => { if (rec === mine) recStop(); });
    recSend({ on: true, file, bytes: 0 });
  });
  recPending = req;
  req.on('timeout', () => req.destroy(new Error('timeout')));
  req.on('error', () => { if (seq !== recSeq) return; recPending = null; if (!rec) recSend({ on: false, error: 1 }); else recStop(); });
}

/* ---------- Telepilot: pytania z telefonu odpowiada okno programu ---------- */
let pilotN = 0; const pilotWait = new Map();
const pilotFile = () => path.join(app.getPath('userData'), 'telepilot.json');
const pilotRead = () => { try { return JSON.parse(fs.readFileSync(pilotFile(), 'utf8')) || {}; } catch { return {}; } };
const pilotAsk = (c) => new Promise((ok, no) => { if (!win || win.isDestroyed()) return no(new Error('okno')); const n = ++pilotN, t = setTimeout(() => { pilotWait.delete(n); no(new Error('czas')); }, 14000); pilotWait.set(n, (s) => { clearTimeout(t); pilotWait.delete(n); if (s) ok(s); else no(new Error('odmowa')); }); win.webContents.send('pilot', n, c); });
async function pilotSet(on, fresh) {
  const o = pilotRead(); if (fresh) { pilot.stop(); o.key = ''; } if (on) try { o.key = await pilot.start(o.key, pilotAsk); } catch { on = false; } else pilot.stop();
  o.on = on; try { fs.mkdirSync(path.dirname(pilotFile()), { recursive: true }); fs.writeFileSync(pilotFile(), JSON.stringify(o)); } catch { /* tylko do odczytu */ } return pilot.state();
}

/* ---------- Chromecast: wyszukiwanie urządzeń w sieci i przesyłanie strumienia ---------- */
let castClient = null;
function castList() { return castClient ? castClient.devices.map((d) => ({ host: d.host, name: d.friendlyName || d.name || d.host })) : []; }
function castSend(o) { if (win) win.webContents.send('cast', Object.assign({ devices: castList() }, o || {})); }
function castScan() {
  try {
    if (!castClient) {
      const Chromecast = require('chromecast-api');
      castClient = new Chromecast();
      castClient.on('device', () => castSend());
    } else castClient.update();
  } catch { castClient = null; return castSend({ error: 1 }); }
  castSend();
}
const castDev = (host) => (castClient ? castClient.devices.find((d) => d.host === host) : null);
function castPlay(host, url, name, logo, codec) {
  const dev = castDev(host); if (!dev) return castSend({ error: 1 });
  const ct = /aac|mp4|m4a/i.test(codec || '') || /\.(aac|m4a)(\?|$)/i.test(url) ? 'audio/aac' : /ogg|opus|vorbis/i.test(codec || '') ? 'audio/ogg' : /m3u8/i.test(url) ? 'application/vnd.apple.mpegurl' : 'audio/mpeg';
  const media = { url, contentType: ct, cover: { title: name || 'Radio', url: /^https?:\/\//i.test(logo || '') ? logo : undefined } };
  dev.play(media, (err) => { if (err) castSend({ error: 1 }); else castSend({ playing: host }); });
}
function castStop(host) {
  const dev = castDev(host); if (!dev) return;
  try { dev.stop(() => { try { dev.close(); } catch { /* ignoruj */ } }); } catch { /* ignoruj */ }
}
function castVolume(host, v) { const dev = castDev(host); if (dev) { try { dev.setVolume(Math.max(0, Math.min(1, +v || 0)), () => {}); } catch { /* ignoruj */ } } }

/* ---------- Cofanie transmisji: lokalny bufor strumienia (do ok. 48 MB) serwowany z 127.0.0.1 ---------- */
const TS_MAX = 48 * 1024 * 1024;
let ts = null, tsSrv = null, tsPort = 0, tsToken = randomBytes(24).toString('hex'), tsSeq = 0, tsPending = null;
function tsStop() {
  tsSeq++; if (tsPending) { tsPending.destroy(); tsPending = null; }
  if (!ts) return;
  const t = ts; ts = null;
  try { t.req.destroy(); } catch { /* ignoruj */ }
  t.clients.forEach((c) => { try { c.res.end(); } catch { /* ignoruj */ } });
}
function tsPump(t, c) {
  if (c.busy) return; c.busy = true;
  const step = () => {
    while (c.pos < t.total) {
      if (c.pos < t.base) c.pos = t.base;
      const ch = t.chunks.find((x) => c.pos >= x.off && c.pos < x.off + x.buf.length);
      if (!ch) { c.pos = t.base; if (!t.chunks.length) break; continue; }
      const part = ch.buf.subarray(c.pos - ch.off);
      c.pos += part.length;
      if (!c.res.write(part)) { c.res.once('drain', step); return; }
    }
    c.busy = false;
  };
  step();
}
function tsServe(req, res) {
  const t = ts;
  if (!t || req.method !== 'GET' || !req.url.startsWith('/' + tsToken + '/live?') || t.clients.size >= 8) { res.writeHead(404); return res.end(); }
  const back = Math.max(0, +new URL(req.url, 'http://x').searchParams.get('back') || 0);
  res.writeHead(200, { 'Content-Type': t.ct, 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' });
  const c = { res, pos: Math.max(t.base, t.total - back), busy: false };
  t.clients.add(c);
  res.on('close', () => t.clients.delete(c));
  tsPump(t, c);
}
function tsRate(t) { const sec = (Date.now() - t.t0) / 1000; return sec > 12 && t.total > 0 ? t.total / sec : 16000; }
function tsLink(back) { return 'http://127.0.0.1:' + tsPort + '/' + tsToken + '/live?n=' + Date.now() + '&back=' + Math.max(0, Math.round(back)); }
function tsOpen(url, hops = 0, seq = 0) {
  return new Promise((resolve) => {
    if (hops === 0) { tsStop(); seq = tsSeq; }
    let u; try { const safe = S.streamUrl(url, streamHttp); if (!safe) throw Error('URL'); u = new URL(safe); } catch { return resolve(null); }
    const mod = u.protocol === 'https:' ? https : u.protocol === 'http:' ? http : null;
    if (!mod) return resolve(null);
    const go = () => {
      if (seq !== tsSeq) return resolve(null);
      const req = mod.get(u, { headers: { 'User-Agent': UA(), Accept: '*/*' }, timeout: 15000, lookup: S.checkedLookup }, (r) => {
        if (seq !== tsSeq) { r.destroy(); return resolve(null); }
        tsPending = null;
        if ([301, 302, 303, 307, 308].includes(r.statusCode)) { const next = S.redirect(u.href, r.headers.location, streamHttp, hops); r.destroy(); return resolve(next ? tsOpen(next, hops + 1, seq) : null); }
        const ct = String(r.headers['content-type'] || 'audio/mpeg');
        if (r.statusCode !== 200 || /mpegurl|m3u8/i.test(ct) || !/^(audio\/|application\/ogg)/i.test(ct)) { r.destroy(); return resolve(null); }
        const t = { req, ct, chunks: [], base: 0, total: 0, t0: Date.now(), clients: new Set() };
        ts = t;
        r.on('data', (b) => {
          t.chunks.push({ off: t.total, buf: b }); t.total += b.length;
          while (t.total - t.base > TS_MAX && t.chunks.length > 1) { t.chunks.shift(); t.base = t.chunks[0].off; }
          t.clients.forEach((c) => tsPump(t, c));
        });
        const end = () => { if (ts === t) t.clients.forEach((c) => { try { c.res.end(); } catch { /* ignoruj */ } }); };
        r.on('end', end); r.on('error', end);
        resolve({ url: tsLink(0) });
      });
      tsPending = req;
      req.on('timeout', () => req.destroy(new Error('timeout')));
      req.on('error', () => { if (tsPending === req) tsPending = null; resolve(null); });
    };
    if (tsSrv && tsPort) go();
    else if (tsSrv) { tsSrv.once('listening', go); tsSrv.once('error', () => resolve(null)); }
    else { tsSrv = http.createServer(tsServe); tsSrv.once('error', () => { tsSrv = null; tsPort = 0; resolve(null); }); tsSrv.listen(0, '127.0.0.1', () => { tsPort = tsSrv.address().port; go(); }); }
  });
}
function tsBack(sec) {
  const t = ts; if (!t) return null;
  const rate = tsRate(t), have = (t.total - t.base) / rate;
  const behind = Math.max(0, Math.min(+sec || 0, have - 2));
  return { url: tsLink(behind * rate), behind: Math.round(behind), have: Math.round(have) };
}

const safeOn = (name, fn) => ipcMain.on(name, (e, ...args) => { if (trusted(e)) fn(e, ...args); else if (['sync','streamStart','streamRequest'].includes(name)) e.returnValue = null; });
const safeHandle = (name, fn) => ipcMain.handle(name, (e, ...args) => trusted(e) ? fn(e, ...args) : null);
Menu.setApplicationMenu(null);
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  safeOn('sync', (e, k) => { e.returnValue = k === 'version' ? app.getVersion() : k === 'platform' ? process.platform : null; });
  safeOn('setLang', (e, l) => { curLang = String(l); if (win) win.setTitle(appTitle(curLang)); buildTray(); });
  safeOn('streamStart', (e, u, httpOk) => { allowed.clear(); streamHttp = httpOk === true; streamRoot = S.streamUrl(u, streamHttp); e.returnValue = !!streamRoot && authorize(streamRoot); });
  safeOn('streamRequest', (e, u) => { e.returnValue = authorize(u); });
  safeOn('streamStop', () => { allowed.clear(); streamRoot = null; });
  safeOn('recStart', (e, u, n) => { if (authorize(u)) recStart(String(u), String(n || '')); });
  safeOn('recStop', () => recStop());
  safeHandle('tsOpen', (e, u) => authorize(u) ? tsOpen(String(u)) : null);
  safeHandle('tsBack', (e, sec) => tsBack(sec));
  safeOn('tsStop', () => tsStop());
  safeHandle('voice', async (e, l, t) => {
    const s = (x) => String(x || '').slice(0, 200), b = win.getBounds();
    const r = await mowa.listen({ lang: String(l), text: { say: s(t && t.say), listen: s(t && t.listen), allow: s(t && t.allow) }, profile: path.join(app.getPath('userData'), 'mowa'), bounds: { x: Math.max(0, b.x + (b.width - 440) / 2), y: Math.max(0, b.y + (b.height - 320) / 2) } });
    if (win && !win.isDestroyed()) win.focus(); return r;
  });
  safeOn('voiceStop', () => mowa.stop());
  safeHandle('pilot', (e, on, fresh) => pilotSet(on === true, fresh === true));
  safeHandle('pilotState', () => pilot.state());
  safeOn('pilotRe', (e, n, s) => { const f = pilotWait.get(n); if (f) f(typeof s === 'string' ? s : ''); });
  safeOn('castScan', () => castScan());
  safeOn('castPlay', (e, h, u, n, l, c) => authorize(u) && castPlay(String(h), String(u), String(n || ''), String(l || ''), String(c || '')));
  safeOn('castStop', (e, h) => castStop(String(h)));
  safeOn('castVolume', (e, h, v) => castVolume(String(h), v));
  safeOn('showFile', (e, f) => { if (typeof f === 'string') { if (/\.(mp3|aac|ogg)$/i.test(f) && path.isAbsolute(f) && fs.existsSync(f)) shell.showItemInFolder(f); } });
  safeOn('openUrl', (e, u) => { openExternal(String(u)); });
  safeOn('icyWatch', (e, u, cc) => authorize(u) && icyWatch(String(u), String(cc || '')));
  safeHandle('icyPeek', (e, u, cc) => (streamRoot ? icyOnce(String(u), String(cc || '')) : null)); // ucieczka od reklam: co teraz leci na innej ulubionej stacji
  safeOn('icyStop', () => icyStop());
  safeOn('sounding', (e, on) => mediaKeys(on !== true));

  app.whenReady().then(() => {
    const ses = session.defaultSession;
    ses.setPermissionRequestHandler((wc, permission, cb) => cb(!!win && wc === win.webContents && wc.getURL() === APP_URL && permission === 'clipboard-sanitized-write'));
    ses.setPermissionCheckHandler((wc, permission) => !!win && wc === win.webContents && wc.getURL() === APP_URL && permission === 'clipboard-sanitized-write');
    ses.webRequest.onBeforeRedirect({ urls: ['http://*/*', 'https://*/*'] }, d => {
      if (streamRequest(d) && !authorize(S.redirect(d.url, d.redirectURL, streamHttp, 0))) rejectedRedirects.add(d.id);
    });
    ses.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (d, cb) => cb({ cancel: rejectedRedirects.delete(d.id) }));
    ses.webRequest.onBeforeSendHeaders({ urls: ['http://*/*', 'https://*/*'] }, (d, cb) => {
      const h = d.requestHeaders;
      const u = new URL(d.url);
      if (u.protocol === 'https:' && /^(all|de1|de2|fi1)\.api\.radio-browser\.info$/.test(u.hostname)) h['User-Agent'] = UA();
      if (u.protocol === 'https:' && u.hostname === 'musicbrainz.org') h['User-Agent'] = UA() + ' (pakersoft@gmail.com)';
      if (streamRequest(d)) for (const k of Object.keys(h)) if (/^(cookie|authorization|proxy-authorization|referer)$/i.test(k)) delete h[k];
      cb({ requestHeaders: h });
    });
    ses.webRequest.onHeadersReceived({ urls: ['http://*/*', 'https://*/*'] }, (d, cb) => {
      if (!streamRequest(d) || !['GET','HEAD'].includes(d.method)) return cb({});
      const h = { ...d.responseHeaders };
      for (const k of Object.keys(h)) if (/^(access-control-|set-cookie)/i.test(k)) delete h[k];
      h['Access-Control-Allow-Origin'] = ['*'];
      h['Access-Control-Expose-Headers'] = ['Content-Length, Content-Range, Content-Type, Accept-Ranges'];
      cb({ responseHeaders: h });
    });
    createWindow();
    if (pilotRead().on) pilotSet(true);
    try { buildTray(); } catch { tray = null; }
    mediaKeys(true);
  });
  app.on('will-quit', () => { globalShortcut.unregisterAll(); pilot.stop(); mowa.quit(); recStop(); tsStop(); if (tsSrv) tsSrv.close(); try { if (castClient) castClient.devices.forEach((d) => { try { d.close(); } catch { /* ignoruj */ } }); } catch { /* ignoruj */ } });
  app.on('window-all-closed', () => app.quit());
}
