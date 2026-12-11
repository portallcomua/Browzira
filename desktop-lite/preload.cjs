const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('browziraDesktop', {
  isDesktop: true,
  isLite: true,
  onOpenTab: (callback) => {
    const listener = (_event, url) => {
      if (typeof url === 'string') callback(url);
    };
    ipcRenderer.on('browzira:open-tab', listener);
    return () => ipcRenderer.removeListener('browzira:open-tab', listener);
  },
});
