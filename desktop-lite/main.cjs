const path = require('node:path');
const { app, BrowserWindow, Menu } = require('electron');

if (process.argv.includes('--no-gpu')) {
  app.disableHardwareAcceleration();
}

// Keep standard browser User-Agent so Google and sites render cleanly inside webview
app.userAgentFallback = app.userAgentFallback.replace(/\sElectron\/[^\s]+/g, '');

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

let mainWindow = null;

async function createLiteWindow() {
  Menu.setApplicationMenu(null);

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 800,
    minHeight: 520,
    title: 'Browzira Lite',
    icon: path.join(__dirname, 'icon.png'),
    autoHideMenuBar: true,
    backgroundColor: '#ffffff',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webviewTag: true,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  app.on('web-contents-created', (_event, contents) => {
    if (contents.getType() === 'webview') {
      contents.setWindowOpenHandler(({ url }) => {
        if (mainWindow && (url.startsWith('http://') || url.startsWith('https://'))) {
          mainWindow.webContents.send('browzira:open-tab', url);
        }
        return { action: 'deny' };
      });
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (mainWindow && (url.startsWith('http://') || url.startsWith('https://'))) {
      mainWindow.webContents.send('browzira:open-tab', url);
    }
    return { action: 'deny' };
  });

  await mainWindow.loadFile(path.join(__dirname, 'dist', 'index.html'), {
    query: { lite: '1' },
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

app.whenReady().then(createLiteWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
