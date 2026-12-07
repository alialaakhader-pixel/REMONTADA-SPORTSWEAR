const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('notifier', {
  getState: () => ipcRenderer.invoke('notifier:state'),
  save: (cfg) => ipcRenderer.invoke('notifier:save', cfg),
  checkNow: () => ipcRenderer.invoke('notifier:check'),
  openOrder: (num) => ipcRenderer.invoke('notifier:open-order', num),
  onState: (cb) => ipcRenderer.on('notifier:state', (_e, s) => cb(s)),
});
