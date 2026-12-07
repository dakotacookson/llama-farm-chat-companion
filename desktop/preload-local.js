const { contextBridge, ipcRenderer } = require('electron');

const listen = (channel) => (cb) => {
  const handler = (_e, v) => { try { cb(v); } catch (_) {} };
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
};

contextBridge.exposeInMainWorld('companion', {
  switchMode: (m) => ipcRenderer.invoke('mode:switch', m),
  downloadService: () => ipcRenderer.invoke('service:download'),
  state: () => ipcRenderer.invoke('shell:state'),
  onState: listen('app:state'),
  // first-run setup
  folderInfo: (p) => ipcRenderer.invoke('setup:folder-info', p),
  pickFolder: () => ipcRenderer.invoke('setup:pick-folder'),
  chooseFolder: (p) => ipcRenderer.invoke('setup:choose-folder', p),
  components: () => ipcRenderer.invoke('setup:components'),
  install: (ids) => ipcRenderer.invoke('setup:install', ids),
  onSetupEvent: listen('setup:event'),
  finishSetup: () => ipcRenderer.invoke('setup:finish'),
  openSetup: () => ipcRenderer.invoke('setup:open'),
  retry: () => ipcRenderer.invoke('app:retry'),
  // window
  reload: () => ipcRenderer.invoke('app:reload'),
  pickWorkspace: () => ipcRenderer.invoke('workspace:pick'),
  openExternal: (url) => ipcRenderer.invoke('app:open-external', url),
  openTheme: () => ipcRenderer.invoke('app:open-theme'),
  openChat: () => ipcRenderer.invoke('app:open-chat'),
  setView: (view) => ipcRenderer.invoke('view:set', view),
  notifications: () => ipcRenderer.invoke('notifications:list'),
  clearNotifications: () => ipcRenderer.invoke('notifications:clear'),
  removeNotification: (id) => ipcRenderer.invoke('notifications:remove', id),
  openNotification: (n) => ipcRenderer.invoke('notifications:open', n),
  onNotifications: listen('app:notifications'),
  runUpdate: () => ipcRenderer.invoke('update:run'),
  installHarness: () => ipcRenderer.invoke('harness:install'),
});
