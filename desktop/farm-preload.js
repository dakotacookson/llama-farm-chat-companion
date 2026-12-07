// Preload for the farm view. Exposes ONE native helper, a file picker, and
// main.js honours it only while the view shows this computer's own local
// Harness (loopback, launch token). A remote farm page gets a refusal: it
// can never open dialogs or learn paths on this computer.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('companionLocal', {
  pickFile: (opts) => ipcRenderer.invoke('local:pick-file', opts || {}),
});
