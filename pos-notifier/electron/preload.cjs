const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('notifier', {
  getState: () => ipcRenderer.invoke('notifier:state'),
  save: (cfg) => ipcRenderer.invoke('notifier:save', cfg),
  checkNow: () => ipcRenderer.invoke('notifier:check'),
  openOrder: (num) => ipcRenderer.invoke('notifier:open-order', num),
  openExternal: (url) => ipcRenderer.invoke('notifier:open-external', url),
  clearAlerts: () => ipcRenderer.invoke('notifier:clear-alerts'),
  setStatus: (num, st) => ipcRenderer.invoke('notifier:set-status', num, st),
  onState: (cb) => ipcRenderer.on('notifier:state', (_e, s) => cb(s)),
});
