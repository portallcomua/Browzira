const path = require('node:path');
const { app, BrowserWindow, Menu, shell, dialog } = require('electron');
const { autoUpdater } = require('electron-updater');

process.env.BROWZIRA_EMBEDDED = '1';
process.env.NODE_ENV = 'production';
process.env.BROWZIRA_DIST_DIR = path.join(__dirname, 'dist');

// Optimize for older hardware / low-end GPUs if requested via --no-gpu
if (process.argv.includes('--no-gpu')) {
  app.disableHardwareAcceleration();
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

let mainWindow = null;
let serverHandle = null;

async function createBrowziraWindow() {
  const { startServer } = require('./server.cjs');
  serverHandle = await startServer(0, '127.0.0.1');

  Menu.setApplicationMenu(null);

  mainWindow = new BrowserWindow({
    width: 1320,
    height: 840,
    minWidth: 880,
    minHeight: 560,
    title: 'Browzira',
    icon: path.join(__dirname, 'icon.png'),
    autoHideMenuBar: true,
    backgroundColor: '#f8fafc',
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  await mainWindow.loadURL(`http://127.0.0.1:${serverHandle.port}`);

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

app.whenReady().then(async () => {
  await createBrowziraWindow();

  if (app.isPackaged) {
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.on('update-downloaded', async (info) => {
      const options = {
        type: 'info',
        buttons: ['Перезапустити зараз', 'Пізніше'],
        defaultId: 0,
        cancelId: 1,
        title: 'Оновлення Browzira',
        message: 'Завантажено нову версію Browzira ' + info.version + '. Перезапустити програму для встановлення?',
      };
      const result = mainWindow
        ? await dialog.showMessageBox(mainWindow, options)
        : await dialog.showMessageBox(options);
      if (result.response === 0) autoUpdater.quitAndInstall();
    });
    autoUpdater.on('error', (error) => {
      console.warn('Browzira update check failed:', error.message);
    });
    autoUpdater.checkForUpdates().catch((error) => {
      console.warn('Browzira update check failed:', error.message);
    });
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('will-quit', async () => {
  if (serverHandle && typeof serverHandle.close === 'function') {
    try {
      await serverHandle.close();
    } catch {
      // ignore
    }
  }
});
