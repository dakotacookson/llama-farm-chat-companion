const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('companion', {
  current: () => ipcRenderer.invoke('setup:current'),
  test: (url, key) => ipcRenderer.invoke('setup:test', { url, key }),
  connect: (url, apiKey, harness, workspace) =>
    ipcRenderer.invoke('setup:connect', { url, apiKey, harness, workspace }),
  login: (url, username, password, harness, workspace) =>
    ipcRenderer.invoke('setup:login', { url, username, password, harness, workspace }),
  pickWorkspace: () => ipcRenderer.invoke('workspace:pick'),
  nodeStatus: () => ipcRenderer.invoke('node:status'),
  installNode: () => ipcRenderer.invoke('node:install'),
  pairLink: (data) => {
    const q = new URLSearchParams({
      url: String(data?.url || ''),
      key: String(data?.key || ''),
      harness: data?.harness === false ? '0' : '1',
      workspace: String(data?.workspace || ''),
    });
    return 'llamafarm-companion://connect?' + q.toString();
  },
  reload: () => ipcRenderer.invoke('app:reload'),
  openSetup: () => ipcRenderer.invoke('app:open-setup'),
  openExternal: (url) => ipcRenderer.invoke('app:open-external', url),
  openTheme: () => ipcRenderer.invoke('app:open-theme'),
  notifications: () => ipcRenderer.invoke('notifications:list'),
  clearNotifications: () => ipcRenderer.invoke('notifications:clear'),
  removeNotification: (id) => ipcRenderer.invoke('notifications:remove', id),
  openNotification: (n) => ipcRenderer.invoke('notifications:open', n),
  setView: (view) => ipcRenderer.invoke('view:set', view),
  onNotifications: (cb) => {
    const handler = (_e, items) => { try { cb(items); } catch (_) {} };
    ipcRenderer.on('app:notifications', handler);
    return () => ipcRenderer.removeListener('app:notifications', handler);
  },
  openChat: () => ipcRenderer.invoke('app:open-chat'),
  runUpdate: () => ipcRenderer.invoke('update:run'),
  installHarness: () => ipcRenderer.invoke('harness:install'),
  logout: () => ipcRenderer.invoke('app:logout'),
  onState: (cb) => {
    const handler = (_e, state) => { try { cb(state); } catch (_) {} };
    ipcRenderer.on('app:state', handler);
    return () => ipcRenderer.removeListener('app:state', handler);
  },
});
