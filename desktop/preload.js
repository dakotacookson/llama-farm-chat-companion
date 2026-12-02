const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('companion', {
  current: () => ipcRenderer.invoke('setup:current'),
  test: (url, key) => ipcRenderer.invoke('setup:test', { url, key }),
  connect: (url, apiKey, harness) => ipcRenderer.invoke('setup:connect', { url, apiKey: apiKey, harness: harness }),
  login: (url, username, password, harness) =>
    ipcRenderer.invoke('setup:login', { url, username, password, harness: harness }),
  reload: () => ipcRenderer.invoke('app:reload'),
  openSetup: () => ipcRenderer.invoke('app:open-setup'),
  openExternal: (url) => ipcRenderer.invoke('app:open-external', url),
  openTheme: () => ipcRenderer.invoke('app:open-theme'),
  openChat: () => ipcRenderer.invoke('app:open-chat'),
  logout: () => ipcRenderer.invoke('app:logout'),
  onState: (cb) => {
    const handler = (_e, state) => { try { cb(state); } catch (_) {} };
    ipcRenderer.on('app:state', handler);
    return () => ipcRenderer.removeListener('app:state', handler);
  },
});
