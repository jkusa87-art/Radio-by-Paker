/* Radio by Paker — komputer (Electron).
   Okno pokazuje wspólny interfejs (app/). Proces główny: odczyt „teraz gra” ze strumienia (metadane ICY),
   nagłówki CORS dla strumieni HLS, własny User-Agent dla katalogu stacji. */
const { app, BrowserWindow, ipcMain, Menu, shell, session, Tray, nativeImage, globalShortcut } = require('electron');
const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');

let win = null, tray = null, quitting = false, curLang = '';
const OK_URL = /^(https?:|mailto:)/i;
const UA = () => 'RadioByPaker/' + app.getVersion();
function appTitle(l) {
  try { const I = require(path.join(__dirname, 'app', 'i18n.js')); return I.APP_NAMES[l || I.pick('', [app.getLocale()])] || I.APP_NAMES.en; }
  catch { return 'Radio by Paker'; }
}
function createWindow() {
  win = new BrowserWindow({
    width: 1180, height: 760, minWidth: 420, minHeight: 520, backgroundColor: '#0d1526',
    title: appTitle(), icon: path.join(__dirname, 'icon.png'), show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false },
  });
  win.once('ready-to-show', () => win.show());
  win.loadFile(path.join(__dirname, 'app', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => { if (OK_URL.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file:')) { e.preventDefault(); if (OK_URL.test(url)) shell.openExternal(url); } });
  win.on('close', (e) => { if (!quitting && tray) { e.preventDefault(); win.hide(); } });
  win.on('closed', () => { win = null; icyStop(); recStop(); });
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
    let done = false, req;
    const fin = (v) => { if (done) return; done = true; try { req && req.destroy(); } catch { /* ignoruj */ } resolve(v); };
    let u; try { u = new URL(url); } catch { return fin(null); }
    const mod = u.protocol === 'https:' ? https : u.protocol === 'http:' ? http : null;
    if (!mod) return fin(null);
    req = mod.get(u, { headers: { 'Icy-MetaData': '1', 'User-Agent': UA(), Accept: '*/*' }, timeout: 12000 }, (r) => {
      if ([301, 302, 303, 307, 308].includes(r.statusCode) && r.headers.location && hops < 5) {
        r.resume(); const next = new URL(r.headers.location, u).href; done = true; try { req.destroy(); } catch { /* ignoruj */ }
        icyOnce(next, cc, hops + 1).then(resolve); return;
      }
      const mi = parseInt(r.headers['icy-metaint'] || '0', 10);
      if (r.statusCode !== 200 || !mi || mi > 512000) { r.resume(); return fin(null); }
      let chunks = [], len = 0;
      r.on('data', (c) => {
        chunks.push(c); len += c.length;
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
  const seq = icySeq; let fails = 0;
  const tick = async () => {
    const t = await icyOnce(url, cc);
    if (seq !== icySeq) return;
    if (t === null) { if (++fails >= 3) icyStop(); return; }
    fails = 0;
    if (t !== icyLast) { icyLast = t; if (win) win.webContents.send('icy', t); }
  };
  tick(); icyTimer = setInterval(tick, 20000);
}

/* ---------- zasobnik systemowy: radio gra dalej po zamknięciu okna ---------- */
function tr(k) {
  try { const I = require(path.join(__dirname, 'app', 'i18n.js')); return I.translator(curLang || I.pick('', [app.getLocale()]))(k); } catch { return k; }
}
function showWin() { if (!win) return; if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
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
    { label: tr('Zakończ program'), click: () => { quitting = true; app.quit(); } },
  ];
}

/* ---------- nagrywanie strumienia do pliku (bez HLS) ---------- */
let rec = null;
function safeName(n) { return String(n || 'radio').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'radio'; }
function recSend(o) { if (win) win.webContents.send('rec', o); }
function recStop() {
  if (!rec) return;
  const r = rec; rec = null;
  try { r.req.destroy(); } catch { /* ignoruj */ }
  try { r.out.end(); } catch { /* ignoruj */ }
  recSend({ on: false, file: r.file, bytes: r.bytes });
}
function recStart(url, name, hops = 0) {
  if (hops === 0) recStop();
  let u; try { u = new URL(url); } catch { return recSend({ on: false, error: 1 }); }
  const mod = u.protocol === 'https:' ? https : u.protocol === 'http:' ? http : null;
  if (!mod) return recSend({ on: false, error: 1 });
  const req = mod.get(u, { headers: { 'User-Agent': UA(), Accept: '*/*' }, timeout: 15000 }, (r) => {
    if ([301, 302, 303, 307, 308].includes(r.statusCode) && r.headers.location && hops < 5) { r.resume(); return recStart(new URL(r.headers.location, u).href, name, hops + 1); }
    if (r.statusCode !== 200) { r.resume(); return recSend({ on: false, error: 1 }); }
    const ct = String(r.headers['content-type'] || '').toLowerCase();
    if (/mpegurl|m3u8/.test(ct)) { r.resume(); return recSend({ on: false, error: 2 }); }
    const ext = /aac|mp4|m4a/.test(ct) ? 'aac' : /ogg|opus|vorbis/.test(ct) ? 'ogg' : 'mp3';
    const dir = path.join(app.getPath('music'), 'Radio by Paker');
    try { fs.mkdirSync(dir, { recursive: true }); } catch { /* ignoruj */ }
    const d = new Date(), z = (n) => String(n).padStart(2, '0');
    const file = path.join(dir, safeName(name) + ' ' + d.getFullYear() + z(d.getMonth() + 1) + z(d.getDate()) + '-' + z(d.getHours()) + z(d.getMinutes()) + z(d.getSeconds()) + '.' + ext);
    const out = fs.createWriteStream(file);
    rec = { req, out, file, bytes: 0 };
    const mine = rec;
    r.on('data', (c) => { mine.bytes += c.length; });
    r.pipe(out);
    r.on('end', () => { if (rec === mine) recStop(); });
    r.on('error', () => { if (rec === mine) recStop(); });
    recSend({ on: true, file, bytes: 0 });
  });
  req.on('timeout', () => { req.destroy(); });
  req.on('error', () => { if (!rec) recSend({ on: false, error: 1 }); else recStop(); });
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
let ts = null, tsSrv = null, tsPort = 0;
function tsStop() {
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
  if (!t) { res.writeHead(404); return res.end(); }
  const back = Math.max(0, +new URL(req.url, 'http://x').searchParams.get('back') || 0);
  res.writeHead(200, { 'Content-Type': t.ct, 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' });
  const c = { res, pos: Math.max(t.base, t.total - back), busy: false };
  t.clients.add(c);
  res.on('close', () => t.clients.delete(c));
  tsPump(t, c);
}
function tsRate(t) { const sec = (Date.now() - t.t0) / 1000; return sec > 12 && t.total > 0 ? t.total / sec : 16000; }
function tsLink(back) { return 'http://127.0.0.1:' + tsPort + '/live?n=' + Date.now() + '&back=' + Math.max(0, Math.round(back)); }
function tsOpen(url, hops = 0) {
  return new Promise((resolve) => {
    if (hops === 0) tsStop();
    let u; try { u = new URL(url); } catch { return resolve(null); }
    const mod = u.protocol === 'https:' ? https : u.protocol === 'http:' ? http : null;
    if (!mod) return resolve(null);
    const go = () => {
      const req = mod.get(u, { headers: { 'User-Agent': UA(), Accept: '*/*' }, timeout: 15000 }, (r) => {
        if ([301, 302, 303, 307, 308].includes(r.statusCode) && r.headers.location && hops < 5) { r.resume(); return resolve(tsOpen(new URL(r.headers.location, u).href, hops + 1)); }
        const ct = String(r.headers['content-type'] || 'audio/mpeg');
        if (r.statusCode !== 200 || /mpegurl|m3u8/i.test(ct)) { r.resume(); return resolve(null); }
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
      req.on('timeout', () => req.destroy());
      req.on('error', () => resolve(null));
    };
    if (tsSrv) go(); else { tsSrv = http.createServer(tsServe); tsSrv.on('error', () => resolve(null)); tsSrv.listen(0, '127.0.0.1', () => { tsPort = tsSrv.address().port; go(); }); }
  });
}
function tsBack(sec) {
  const t = ts; if (!t) return null;
  const rate = tsRate(t), have = (t.total - t.base) / rate;
  const behind = Math.max(0, Math.min(+sec || 0, have - 2));
  return { url: tsLink(behind * rate), behind: Math.round(behind), have: Math.round(have) };
}

Menu.setApplicationMenu(null);
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  ipcMain.on('sync', (e, k) => { e.returnValue = k === 'version' ? app.getVersion() : k === 'platform' ? process.platform : null; });
  ipcMain.on('setLang', (e, l) => { curLang = String(l); if (win) win.setTitle(appTitle(curLang)); buildTray(); });
  ipcMain.on('recStart', (e, u, n) => recStart(String(u), String(n || '')));
  ipcMain.on('recStop', () => recStop());
  ipcMain.handle('tsOpen', (e, u) => tsOpen(String(u)));
  ipcMain.handle('tsBack', (e, sec) => tsBack(sec));
  ipcMain.on('tsStop', () => tsStop());
  ipcMain.on('castScan', () => castScan());
  ipcMain.on('castPlay', (e, h, u, n, l, c) => castPlay(String(h), String(u), String(n || ''), String(l || ''), String(c || '')));
  ipcMain.on('castStop', (e, h) => castStop(String(h)));
  ipcMain.on('castVolume', (e, h, v) => castVolume(String(h), v));
  ipcMain.on('showFile', (e, f) => { if (typeof f === 'string' && f.startsWith(app.getPath('music'))) shell.showItemInFolder(f); });
  ipcMain.on('openUrl', (e, u) => { if (OK_URL.test(String(u))) shell.openExternal(String(u)); });
  ipcMain.on('icyWatch', (e, u, cc) => icyWatch(String(u), String(cc || '')));
  ipcMain.on('icyStop', () => icyStop());

  app.whenReady().then(() => {
    const ses = session.defaultSession;
    ses.setPermissionRequestHandler((wc, permission, cb) => cb(permission === 'clipboard-sanitized-write' || permission === 'media'));
    ses.webRequest.onBeforeSendHeaders({ urls: ['http://*/*', 'https://*/*'] }, (d, cb) => {
      const h = d.requestHeaders;
      if (/\.radio-browser\.info\//.test(d.url)) h['User-Agent'] = UA();
      else if (!/^https:\/\/(jkusa87-art\.github\.io|api\.github\.com)\//.test(d.url)) { delete h.Origin; delete h.Referer; }
      cb({ requestHeaders: h });
    });
    /* Serwery radiowe zwykle nie wysyłają nagłówków CORS – bez nich nie zagrają stacje HLS. */
    ses.webRequest.onHeadersReceived({ urls: ['http://*/*', 'https://*/*'] }, (d, cb) => {
      const h = {};
      for (const k of Object.keys(d.responseHeaders || {})) if (!/^access-control-/i.test(k)) h[k] = d.responseHeaders[k];
      h['Access-Control-Allow-Origin'] = ['*'];
      h['Access-Control-Allow-Headers'] = ['*'];
      h['Access-Control-Allow-Methods'] = ['GET, HEAD, OPTIONS'];
      h['Access-Control-Expose-Headers'] = ['*'];
      cb({ responseHeaders: h, statusLine: d.method === 'OPTIONS' ? 'HTTP/1.1 200 OK' : d.statusLine });
    });
    createWindow();
    try { buildTray(); } catch { tray = null; }
    for (const [key, k] of [['MediaPlayPause', 'toggle'], ['MediaNextTrack', 'next'], ['MediaPreviousTrack', 'prev']]) {
      try { globalShortcut.register(key, () => sendKey(k)); } catch { /* klawisz zajęty */ }
    }
  });
  app.on('before-quit', () => { quitting = true; });
  app.on('will-quit', () => { globalShortcut.unregisterAll(); recStop(); tsStop(); try { if (castClient) castClient.devices.forEach((d) => { try { d.close(); } catch { /* ignoruj */ } }); } catch { /* ignoruj */ } });
  app.on('window-all-closed', () => app.quit());
}
