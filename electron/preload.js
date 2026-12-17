const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('electronAPI', { saveFile: o => ipcRenderer.invoke('save-file', o) });
