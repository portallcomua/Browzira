const path = require('node:path');
const { app, BrowserWindow, Menu, clipboard } = require('electron');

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

function sendOpenTab(url, activate = true) {
  if (!mainWindow || (!url.startsWith('http://') && !url.startsWith('https://'))) return;
  mainWindow.webContents.send('browzira:open-tab', { url, activate });
}

function attachWebviewContextMenu(contents) {
  contents.on('context-menu', (_event, params) => {
    const template = [];

    if (params.linkURL && (params.linkURL.startsWith('http://') || params.linkURL.startsWith('https://'))) {
      template.push(
        {
          label: 'Відкрити посилання у новій вкладці',
          click: () => sendOpenTab(params.linkURL, false),
        },
        {
          label: 'Відкрити посилання та перейти',
          click: () => sendOpenTab(params.linkURL, true),
        },
        {
          label: 'Копіювати адресу посилання',
          click: () => clipboard.writeText(params.linkURL),
        },
        { type: 'separator' }
      );
    }

    if (params.mediaType === 'image' && params.srcURL) {
      template.push(
        {
          label: 'Відкрити зображення у новій вкладці',
          click: () => sendOpenTab(params.srcURL, true),
        },
        {
          label: 'Копіювати посилання на зображення',
          click: () => clipboard.writeText(params.srcURL),
        },
        { type: 'separator' }
      );
    }

    if (params.isEditable) {
      template.push(
        { label: 'Вирізати', role: 'cut', enabled: params.editFlags.canCut },
        { label: 'Копіювати', role: 'copy', enabled: params.editFlags.canCopy },
        { label: 'Вставити', role: 'paste', enabled: params.editFlags.canPaste },
        { label: 'Виділити все', role: 'selectAll', enabled: params.editFlags.canSelectAll },
        { type: 'separator' }
      );
    } else if (params.selectionText && params.selectionText.trim()) {
      const selected = params.selectionText.trim();
      const preview = selected.length > 24 ? `${selected.slice(0, 24)}...` : selected;
      template.push(
        { label: 'Копіювати', role: 'copy' },
        {
          label: `Шукати «${preview}» в Google`,
          click: () => sendOpenTab(`https://www.google.com/search?q=${encodeURIComponent(selected)}`, true),
        },
        { type: 'separator' }
      );
    }

    template.push(
      {
        label: 'Назад',
        enabled: contents.navigationHistory ? contents.navigationHistory.canGoBack() : false,
        click: () => contents.navigationHistory && contents.navigationHistory.goBack(),
      },
      {
        label: 'Вперед',
        enabled: contents.navigationHistory ? contents.navigationHistory.canGoForward() : false,
        click: () => contents.navigationHistory && contents.navigationHistory.goForward(),
      },
      {
        label: 'Оновити сторінку',
        click: () => contents.reload(),
      }
    );

    const menu = Menu.buildFromTemplate(template);
    if (mainWindow) {
      menu.popup({ window: mainWindow });
    }
  });
}

function attachShellInputContextMenu(contents) {
  contents.on('context-menu', (_event, params) => {
    if (!params.isEditable && !params.selectionText) return;
    const template = [];
    if (params.isEditable) {
      template.push(
        { label: 'Вирізати', role: 'cut', enabled: params.editFlags.canCut },
        { label: 'Копіювати', role: 'copy', enabled: params.editFlags.canCopy },
        { label: 'Вставити', role: 'paste', enabled: params.editFlags.canPaste },
        { label: 'Виділити все', role: 'selectAll', enabled: params.editFlags.canSelectAll }
      );
    } else if (params.selectionText) {
      template.push({ label: 'Копіювати', role: 'copy' });
    }
    if (template.length > 0 && mainWindow) {
      Menu.buildFromTemplate(template).popup({ window: mainWindow });
    }
  });
}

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

  attachShellInputContextMenu(mainWindow.webContents);

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  app.on('web-contents-created', (_event, contents) => {
    if (contents.getType() === 'webview') {
      attachWebviewContextMenu(contents);
      contents.setWindowOpenHandler(({ url, disposition }) => {
        const activate = disposition !== 'background-tab';
        sendOpenTab(url, activate);
        return { action: 'deny' };
      });
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url, disposition }) => {
    const activate = disposition !== 'background-tab';
    sendOpenTab(url, activate);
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
