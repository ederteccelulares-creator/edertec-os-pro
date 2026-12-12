const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('epartsWhatsApp', {
  start: () => ipcRenderer.invoke('wa:start'),
  stop: () => ipcRenderer.invoke('wa:stop'),
  getState: () => ipcRenderer.invoke('wa:get-state'),
  onState: callback => ipcRenderer.on('wa:state', (_event, state) => callback(state))
});