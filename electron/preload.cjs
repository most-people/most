const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('electronAPI', {
  platform: process.platform,
  isElectron: true,
  // A clicked notification brings back the window hidden in the tray.
  showWindow: () => ipcRenderer.send('show-window'),
})
