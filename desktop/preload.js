const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('companion', {
  current: () => ipcRenderer.invoke('setup:current'),
  test: (url, key) => ipcRenderer.invoke('setup:test', { url, key }),
  connect: (url, apiKey) => ipcRenderer.invoke('setup:connect', { url, apiKey }),
  login: (url, username, password) =>
    ipcRenderer.invoke('setup:login', { url, username, password }),
});
