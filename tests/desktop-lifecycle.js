'use strict';
// Run the actual Electron main-process handlers with mock native window and app events.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');
const { createRequire } = require('node:module');
const entry = path.resolve(__dirname, '../desktop/main.js');
const realRequire = createRequire(entry);
let window, tray, quits = 0, unregistered = false; const keys = new Set(), ipc = {};
class Window extends EventEmitter {
  constructor() {
    super(); window = this;
    this.webContents = new EventEmitter();
    this.webContents.setWindowOpenHandler = () => {};
    this.webContents.setAudioMuted = (v) => { this.muted = v; };
    this.webContents.send = () => {};
  }
  loadFile() {}
  hide() { this.hidden = true; }
  show() {}
}
class Tray extends EventEmitter {
  constructor() { super(); tray = this; }
  setToolTip() {}
  setContextMenu() {}
}
const app = Object.assign(new EventEmitter(), {
  requestSingleInstanceLock: () => true, whenReady: () => Promise.resolve(),
  getLocale: () => 'en', getVersion: () => 'test',
  quit: () => { quits++; app.emit('before-quit'); app.emit('will-quit'); },
});
const session = { setPermissionRequestHandler() {}, setPermissionCheckHandler() {}, webRequest: { onBeforeRedirect() {}, onBeforeRequest() {}, onBeforeSendHeaders() {}, onHeadersReceived() {} } };
const electron = { app, BrowserWindow: Window, Tray, ipcMain: { on(n, f) { ipc[n] = f; }, handle() {} },
  Menu: { setApplicationMenu() {}, buildFromTemplate: x => x }, shell: {},
  session: { defaultSession: session }, nativeImage: { createFromPath: () => ({ isEmpty: () => true }) },
  globalShortcut: { register(k) { keys.add(k); }, unregister(k) { keys.delete(k); }, unregisterAll() { unregistered = true; } },
};
const context = { require: n => n === 'electron' ? electron : n === './menu-pol.js' ? {} : n === './paker-folder' ? () => () => '/tmp' : realRequire(n), __dirname: path.dirname(entry), process, console, setTimeout, clearTimeout, setInterval, clearInterval, URL, Buffer };
vm.runInNewContext(fs.readFileSync(entry, 'utf8'), context, { filename: entry });
(async () => {
  await Promise.resolve();
  assert.ok(window && tray, 'window and tray created');
  assert.equal(keys.size, 3, 'media keys start a silent radio');
  assert.ok(ipc.sounding, 'renderer reports sound');
  window.emit('minimize', {});
  assert.equal(window.muted, undefined);
  assert.equal(window.hidden, undefined);
  assert.equal(quits, 0);
  let prevented = false;
  window.emit('close', { preventDefault() { prevented = true; } });
  assert.equal(prevented, false, 'X must not hide a window in the tray');
  assert.equal(window.hidden, undefined);
  assert.equal(window.muted, true, 'X immediately silences local audio');
  window.emit('closed');
  app.emit('window-all-closed');
  assert.equal(quits, 1, 'last window exits application');
  assert.ok(unregistered);
  console.log('desktop lifecycle tests OK');
})().catch(err => { console.error(err); process.exitCode = 1; });
