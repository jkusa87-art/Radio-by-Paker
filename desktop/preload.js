const { contextBridge, ipcRenderer } = require('electron');
const sync = (k) => ipcRenderer.sendSync('sync', k);
contextBridge.exposeInMainWorld('paker', {
  streamStart: (u, httpOk) => ipcRenderer.sendSync('streamStart', u, httpOk),
  streamRequest: (u) => ipcRenderer.sendSync('streamRequest', u),
  streamStop: () => ipcRenderer.send('streamStop'),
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
  tsOpen: (u) => ipcRenderer.invoke('tsOpen', String(u)),
  tsBack: (sec) => ipcRenderer.invoke('tsBack', +sec),
  tsStop: () => ipcRenderer.send('tsStop'),
  castScan: () => ipcRenderer.send('castScan'),
  castPlay: (h, u, n, l, c) => ipcRenderer.send('castPlay', String(h), String(u), String(n || ''), String(l || ''), String(c || '')),
  castStop: (h) => ipcRenderer.send('castStop', String(h)),
  castVolume: (h, v) => ipcRenderer.send('castVolume', String(h), +v),
  onCast: (cb) => { ipcRenderer.on('cast', (e, o) => cb(o || {})); },
  onIcy: (cb) => { ipcRenderer.on('icy', (e, t) => cb(String(t || ''))); },
});
contextBridge.exposeInMainWorld('pakerFolder', (a) => ipcRenderer.invoke('paker-folder', a));
