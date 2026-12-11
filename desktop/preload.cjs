const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('browziraDesktop', {
  isDesktop: true,
  listDrives: () => ipcRenderer.invoke('browzira:list-drives'),
  searchDisk: (params) => ipcRenderer.invoke('browzira:search-disk', params),
  readDocument: (filePath) => ipcRenderer.invoke('browzira:read-document', filePath),
  onOpenTab: (callback) => {
    const listener = (_event, url) => {
      if (typeof url === 'string') callback(url);
    };
    ipcRenderer.on('browzira:open-tab', listener);
    return () => ipcRenderer.removeListener('browzira:open-tab', listener);
  },
});
