const { contextBridge, ipcRenderer } = require('electron');
const sync = (k) => ipcRenderer.sendSync('sync', k);
contextBridge.exposeInMainWorld('paker', {
  version: () => sync('version'),
  platform: () => sync('platform'),
  setLang: (l) => ipcRenderer.send('setLang', String(l)),
  openUrl: (u) => ipcRenderer.send('openUrl', String(u)),
  icyWatch: (u, cc) => ipcRenderer.send('icyWatch', String(u), String(cc || '')),
  icyStop: () => ipcRenderer.send('icyStop'),
  onIcy: (cb) => { ipcRenderer.on('icy', (e, t) => cb(String(t || ''))); },
});
