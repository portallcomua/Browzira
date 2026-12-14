const { execFile } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { app, BrowserWindow, Menu, ipcMain, clipboard } = require('electron');

process.env.BROWZIRA_EMBEDDED = '1';
process.env.NODE_ENV = 'production';
process.env.BROWZIRA_DIST_DIR = path.join(__dirname, 'dist');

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
let serverHandle = null;
let activeSearchToken = 0;

const SKIP_DIRS = new Set([
  '$recycle.bin',
  'system volume information',
  'windows',
  'program files',
  'program files (x86)',
  'programdata',
  'recovery',
  'msocache',
  'perflogs',
  'appdata',
  'node_modules',
  '.git',
  '.svn',
  '.vscode',
  '.idea',
  '__pycache__',
  '$windows.~bt',
  'windows.old',
]);

const TEXT_CONTENT_EXTS = new Set([
  'txt',
  'md',
  'markdown',
  'csv',
  'tsv',
  'json',
  'xml',
  'html',
  'htm',
  'log',
  'ini',
  'conf',
  'sql',
  'php',
  'js',
  'jsx',
  'ts',
  'tsx',
  'css',
  'yml',
  'yaml',
]);

const NAME_ONLY_EXTS = new Set(['pdf', 'doc', 'xls', 'xlsx', 'odt', 'ods', 'ppt', 'pptx']);

function getExt(filename) {
  const idx = filename.lastIndexOf('.');
  return idx >= 0 ? filename.slice(idx + 1).toLowerCase() : '';
}

function decodeXmlEntities(str) {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function extractDocxTextFromBuffer(buf) {
  let offset = 0;
  while (offset + 30 < buf.length) {
    if (buf.readUInt32LE(offset) !== 0x04034b50) break;
    const flags = buf.readUInt16LE(offset + 6);
    const method = buf.readUInt16LE(offset + 8);
    let compSize = buf.readUInt32LE(offset + 18);
    const nameLen = buf.readUInt16LE(offset + 26);
    const extraLen = buf.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const nameEnd = nameStart + nameLen;
    if (nameEnd > buf.length) break;

    const entryName = buf.toString('utf-8', nameStart, nameEnd);
    const dataStart = nameEnd + extraLen;

    if ((flags & 0x08) !== 0 && compSize === 0) {
      let scan = dataStart;
      while (scan + 4 <= buf.length) {
        const sig = buf.readUInt32LE(scan);
        if (sig === 0x08074b50) {
          compSize = buf.readUInt32LE(scan + 8);
          break;
        }
        if (sig === 0x04034b50 || sig === 0x02014b50) {
          compSize = scan - dataStart;
          break;
        }
        scan++;
      }
    }

    const dataEnd = dataStart + compSize;
    if (dataEnd > buf.length) break;

    if (entryName === 'word/document.xml') {
      const payload = buf.subarray(dataStart, dataEnd);
      const xmlBytes =
        method === 0 ? payload : method === 8 ? zlib.inflateRawSync(payload) : Buffer.alloc(0);
      const xmlText = xmlBytes.toString('utf-8');
      return decodeXmlEntities(
        xmlText
          .replace(/<\/w:p>/g, '\n')
          .replace(/<w:br[^>]*\/>/g, '\n')
          .replace(/<w:tab[^>]*\/>/g, '\t')
          .replace(/<[^>]+>/g, '')
      )
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    }

    offset = dataEnd;
    if ((flags & 0x08) !== 0 && offset + 16 <= buf.length && buf.readUInt32LE(offset) === 0x08074b50) {
      offset += 16;
    }
  }
  return '';
}

function extractRtfText(raw) {
  return raw
    .replace(/\\par[d]?/g, '\n')
    .replace(/\\tab/g, '\t')
    .replace(/\\'([0-9a-fA-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\u(-?\d+)\??/g, (_, num) => {
      const code = Number(num);
      return code >= 0 ? String.fromCharCode(code) : '';
    })
    .replace(/\\[a-zA-Z]+-?\d*\s?/g, '')
    .replace(/[{}]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function readSearchableFileText(filePath, ext, sizeBytes) {
  if (sizeBytes > 5_242_880) return '';
  if (ext === 'docx') {
    const buf = await fs.promises.readFile(filePath);
    return extractDocxTextFromBuffer(buf);
  }
  if (ext === 'rtf') {
    const raw = await fs.promises.readFile(filePath, 'utf-8');
    return extractRtfText(raw);
  }
  if (TEXT_CONTENT_EXTS.has(ext)) {
    return await fs.promises.readFile(filePath, 'utf-8');
  }
  return '';
}

async function listAvailableDrives() {
  if (process.platform !== 'win32') {
    return [{ letter: '/', path: '/', label: 'Локальний диск /', driveType: 'Fixed' }];
  }

  const foundLetters = [];
  for (let code = 65; code <= 90; code++) {
    const letter = String.fromCharCode(code);
    const rootPath = `${letter}:\\`;
    try {
      fs.statSync(rootPath);
      foundLetters.push(letter);
    } catch {
      // drive not mounted
    }
  }

  const volumeInfoMap = new Map();
  await new Promise((resolve) => {
    execFile(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        'Get-Volume | Where-Object { $_.DriveLetter } | Select-Object DriveLetter,FileSystemLabel,DriveType | ConvertTo-Json -Compress',
      ],
      { timeout: 1800, windowsHide: true },
      (err, stdout) => {
        if (!err && stdout) {
          try {
            const parsed = JSON.parse(stdout.trim());
            const list = Array.isArray(parsed) ? parsed : [parsed];
            for (const item of list) {
              if (item && item.DriveLetter) {
                volumeInfoMap.set(String(item.DriveLetter).toUpperCase(), {
                  label: item.FileSystemLabel ? String(item.FileSystemLabel) : '',
                  driveType: item.DriveType ? String(item.DriveType) : 'Fixed',
                });
              }
            }
          } catch {
            // ignore JSON parse issues
          }
        }
        resolve();
      }
    );
  });

  return foundLetters.map((letter) => {
    const info = volumeInfoMap.get(letter);
    const typeUa =
      info?.driveType === 'Removable'
        ? 'Знімний диск / Флешка'
        : info?.driveType === 'CD-ROM'
        ? 'Оптичний диск'
        : 'Локальний диск';
    const label = info?.label ? `${info.label} (${typeUa})` : typeUa;
    return {
      letter,
      path: `${letter}:\\`,
      label,
      driveType: info?.driveType || 'Fixed',
    };
  });
}

async function searchDrivesOnDisk({ drives, query }) {
  const token = ++activeSearchToken;
  const started = performance.now();
  const cleanQuery = (query || '').trim();
  if (!cleanQuery || !Array.isArray(drives) || drives.length === 0) {
    return { hits: [], searchMs: 0, scannedFiles: 0 };
  }

  const lowerQuery = cleanQuery.toLowerCase();
  const words = lowerQuery.split(/\s+/).filter((w) => w.length >= 2);
  const hits = [];
  let scannedFiles = 0;
  const MAX_SCAN_FILES = 18000;
  const MAX_TIME_MS = 12000;

  async function walkDir(dirPath) {
    if (token !== activeSearchToken) return;
    if (scannedFiles >= MAX_SCAN_FILES || performance.now() - started > MAX_TIME_MS) return;

    let entries;
    try {
      entries = await fs.promises.readdir(dirPath, { withFileTypes: true });
    } catch {
      return;
    }

    const subDirs = [];
    for (const entry of entries) {
      if (token !== activeSearchToken) return;
      if (scannedFiles >= MAX_SCAN_FILES || performance.now() - started > MAX_TIME_MS) break;

      const lowerName = entry.name.toLowerCase();
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(lowerName) && !lowerName.startsWith('.')) {
          subDirs.push(path.join(dirPath, entry.name));
        }
        continue;
      }

      if (!entry.isFile()) continue;
      const ext = getExt(entry.name);
      const isTextContent = ext === 'docx' || ext === 'rtf' || TEXT_CONTENT_EXTS.has(ext);
      const isNameOnly = NAME_ONLY_EXTS.has(ext);
      if (!isTextContent && !isNameOnly) continue;

      scannedFiles++;
      if (scannedFiles % 50 === 0) {
        await new Promise((r) => setImmediate(r));
      }

      const fullPath = path.join(dirPath, entry.name);
      let stat;
      try {
        stat = await fs.promises.stat(fullPath);
      } catch {
        continue;
      }

      const nameMatch = lowerName.includes(lowerQuery);
      let score = nameMatch ? 35 : 0;
      let matchCount = nameMatch ? 1 : 0;
      let snippet = '';

      if (isTextContent && stat.size <= 3_500_000) {
        try {
          const content = await readSearchableFileText(fullPath, ext, stat.size);
          if (content) {
            const lowerContent = content.toLowerCase();
            let pos = lowerContent.indexOf(lowerQuery);
            let firstMatchIdx = pos;
            if (pos !== -1) {
              score += 55;
              let count = 0;
              while (pos !== -1 && count < 100) {
                count++;
                pos = lowerContent.indexOf(lowerQuery, pos + lowerQuery.length);
              }
              matchCount = Math.max(matchCount, count);
            } else if (words.length > 1) {
              let matchedWords = 0;
              for (const w of words) {
                const idx = lowerContent.indexOf(w);
                if (idx !== -1) {
                  matchedWords++;
                  if (firstMatchIdx === -1 || idx < firstMatchIdx) firstMatchIdx = idx;
                }
              }
              if (matchedWords === words.length) {
                score += 25;
                matchCount = Math.max(matchCount, matchedWords);
              }
            }

            if (firstMatchIdx !== -1) {
              const start = Math.max(0, firstMatchIdx - 75);
              const end = Math.min(content.length, firstMatchIdx + lowerQuery.length + 130);
              const slice = content.slice(start, end).replace(/\s+/g, ' ').trim();
              snippet = `${start > 0 ? '...' : ''}${slice}${end < content.length ? '...' : ''}`;
            } else if (score > 0) {
              const preview = content.slice(0, 170).replace(/\s+/g, ' ').trim();
              snippet = preview + (content.length > 170 ? '...' : '');
            }
          }
        } catch {
          // skip unreadable file
        }
      } else if (nameMatch) {
        snippet = `Збіг у назві файлу: ${entry.name}`;
      }

      if (score > 0) {
        hits.push({
          id: fullPath,
          name: entry.name,
          fullPath,
          ext,
          sizeBytes: stat.size,
          lastModified: stat.mtimeMs,
          score,
          matchCount,
          snippet: snippet || entry.name,
        });
      }
    }

    for (const sub of subDirs) {
      if (token !== activeSearchToken) return;
      if (scannedFiles >= MAX_SCAN_FILES || performance.now() - started > MAX_TIME_MS) break;
      await walkDir(sub);
    }
  }

  for (const driveRoot of drives) {
    if (typeof driveRoot === 'string' && driveRoot.length > 0) {
      await walkDir(driveRoot);
    }
  }

  hits.sort((a, b) => b.score - a.score || b.matchCount - a.matchCount);
  const searchMs = Math.max(1, Math.round(performance.now() - started));
  return { hits: hits.slice(0, 80), searchMs, scannedFiles };
}

ipcMain.handle('browzira:list-drives', async () => {
  return await listAvailableDrives();
});

ipcMain.handle('browzira:search-disk', async (_event, params) => {
  return await searchDrivesOnDisk(params || {});
});

ipcMain.handle('browzira:read-document', async (_event, filePath) => {
  if (typeof filePath !== 'string' || !path.isAbsolute(filePath)) {
    throw new Error('Некоректний шлях до файлу');
  }
  const stat = await fs.promises.stat(filePath);
  if (!stat.isFile()) {
    throw new Error('Файл не знайдено');
  }
  const name = path.basename(filePath);
  const ext = getExt(name);
  let content = '';
  if (ext === 'docx' || ext === 'rtf' || TEXT_CONTENT_EXTS.has(ext)) {
    content = await readSearchableFileText(filePath, ext, stat.size);
    if (!content && stat.size > 5_242_880) {
      content = 'Файл занадто великий для швидкого перегляду (> 5 МБ).';
    }
  } else {
    content = `Формат .${ext || 'file'} знайдено на диску: ${filePath}\nРозмір: ${stat.size} байт.`;
  }
  return {
    name,
    fullPath: filePath,
    ext,
    sizeBytes: stat.size,
    content,
  };
});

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

    const canBack = contents.navigationHistory
      ? contents.navigationHistory.canGoBack()
      : typeof contents.canGoBack === 'function' && contents.canGoBack();
    const canForward = contents.navigationHistory
      ? contents.navigationHistory.canGoForward()
      : typeof contents.canGoForward === 'function' && contents.canGoForward();

    template.push(
      {
        label: 'Назад',
        enabled: canBack,
        click: () =>
          contents.navigationHistory
            ? contents.navigationHistory.goBack()
            : typeof contents.goBack === 'function' && contents.goBack(),
      },
      {
        label: 'Вперед',
        enabled: canForward,
        click: () =>
          contents.navigationHistory
            ? contents.navigationHistory.goForward()
            : typeof contents.goForward === 'function' && contents.goForward(),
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

async function createBrowziraWindow() {
  const { startServer } = require('./server.cjs');
  try {
    serverHandle = await startServer(45912, '127.0.0.1');
  } catch {
    serverHandle = await startServer(0, '127.0.0.1');
  }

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

  // Intercept any popup / new-window request & attach right-click context menu for webviews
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

app.whenReady().then(createBrowziraWindow);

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
