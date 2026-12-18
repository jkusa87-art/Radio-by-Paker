/* Radio by Paker — komputer (Electron).
   Okno pokazuje wspólny interfejs (app/). Proces główny: odczyt „teraz gra” ze strumienia (metadane ICY),
   nagłówki CORS dla strumieni HLS, własny User-Agent dla katalogu stacji. */
const { app, BrowserWindow, ipcMain, Menu, shell, session } = require('electron');
const path = require('path');
const http = require('http');
const https = require('https');

let win = null;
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
  win.on('closed', () => { win = null; icyStop(); });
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

Menu.setApplicationMenu(null);
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  ipcMain.on('sync', (e, k) => { e.returnValue = k === 'version' ? app.getVersion() : k === 'platform' ? process.platform : null; });
  ipcMain.on('setLang', (e, l) => { if (win) win.setTitle(appTitle(String(l))); });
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
  });
  app.on('window-all-closed', () => app.quit());
}
