const { contextBridge, ipcRenderer } = require('electron');
const sync = (k) => ipcRenderer.sendSync('sync', k);
contextBridge.exposeInMainWorld('paker', {
  version: () => sync('version'),
  platform: () => sync('platform'),
  setLang: (l) => ipcRenderer.send('setLang', String(l)),
  openUrl: (u) => ipcRenderer.send('openUrl', String(u)),
  icyWatch: (u, cc) => ipcRenderer.send('icyWatch', String(u), String(cc || '')),
  icyStop: () => ipcRenderer.send('icyStop'),
  recStart: (u, n) => ipcRenderer.send('recStart', String(u), String(n || '')),
  recStop: () => ipcRenderer.send('recStop'),
  showFile: (f) => ipcRenderer.send('showFile', String(f)),
  onRec: (cb) => { ipcRenderer.on('rec', (e, o) => cb(o || {})); },
  onKey: (cb) => { ipcRenderer.on('key', (e, k) => cb(String(k || ''))); },
  onIcy: (cb) => { ipcRenderer.on('icy', (e, t) => cb(String(t || ''))); },
});
