const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('browziraDesktop', {
  isDesktop: true,
  listDrives: () => ipcRenderer.invoke('browzira:list-drives'),
  searchDisk: (params) => ipcRenderer.invoke('browzira:search-disk', params),
  readDocument: (filePath) => ipcRenderer.invoke('browzira:read-document', filePath),
  onOpenTab: (callback) => {
    const listener = (_event, payload) => {
      if (typeof payload === 'string') {
        callback({ url: payload, activate: true });
      } else if (payload && typeof payload.url === 'string') {
        callback({ url: payload.url, activate: payload.activate !== false });
      }
    };
    ipcRenderer.on('browzira:open-tab', listener);
    return () => ipcRenderer.removeListener('browzira:open-tab', listener);
  },
});
