const { app, BrowserWindow, Menu, ipcMain, shell, dialog, session } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_SERVER_URL = 'https://ais-pre-tzhulk6ut3bmlxwq652hns-102563743852.europe-west2.run.app';
const pkg = require('./package.json');
const IS_ADMIN_APP =
  process.argv.includes('--admin') || pkg.atelierMode === 'admin';

function getConfigPath() {
  return path.join(app.getPath('userData'), 'server-config.json');
}

function normalizeServerUrl(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') return parsed.origin;
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return parsed.origin;
    }
    return null;
  } catch {
    return null;
  }
}

function loadServerUrl() {
  const envUrl = normalizeServerUrl(process.env.ATELIER_SERVER_URL);
  if (envUrl) return envUrl;
  try {
    const raw = fs.readFileSync(getConfigPath(), 'utf-8');
    const parsed = JSON.parse(raw);
    return normalizeServerUrl(parsed.serverUrl) || DEFAULT_SERVER_URL;
  } catch {
    return DEFAULT_SERVER_URL;
  }
}

function saveServerUrl(url) {
  const safe = normalizeServerUrl(url);
  if (!safe) return null;
  fs.mkdirSync(app.getPath('userData'), { recursive: true });
  fs.writeFileSync(getConfigPath(), JSON.stringify({ serverUrl: safe }, null, 2), 'utf-8');
  return safe;
}

function buildTargetUrl(mode) {
  const base = loadServerUrl();
  return mode === 'admin' ? `${base}/admin` : `${base}/`;
}

function getIconPath() {
  const localIcon = path.join(__dirname, 'icon.png');
  if (fs.existsSync(localIcon)) return localIcon;
  const publicIcon = path.join(__dirname, '..', 'public', 'atelier-icon-512.png');
  if (fs.existsSync(publicIcon)) return publicIcon;
  return undefined;
}

let mainWindow = null;
let adminWindow = null;

function attachWindowHandlers(win, mode) {
  const expectedOrigin = new URL(loadServerUrl()).origin;

  win.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const parsed = new URL(url);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        if (parsed.origin !== expectedOrigin) {
          void shell.openExternal(url);
          return { action: 'deny' };
        }
      }
    } catch {
      return { action: 'deny' };
    }
    return { action: 'allow' };
  });

  win.webContents.on('will-navigate', (event, url) => {
    if (url.startsWith('file://')) return;
    try {
      const parsed = new URL(url);
      if (parsed.origin !== expectedOrigin && (parsed.protocol === 'https:' || parsed.protocol === 'http:')) {
        event.preventDefault();
        void shell.openExternal(url);
      }
    } catch {
      event.preventDefault();
    }
  });

  win.webContents.on('did-fail-load', (_event, errorCode, _errorDesc, validatedURL, isMainFrame) => {
    if (!isMainFrame) return;
    // Ignore aborted loads triggered by navigation/reload
    if (errorCode === -3) return;
    const offlineFile = path.join(__dirname, 'offline.html');
    void win.loadFile(offlineFile, {
      query: {
        mode,
        target: validatedURL || buildTargetUrl(mode),
      },
    });
  });
}

function createAppWindow(mode = 'company') {
  const isAdmin = mode === 'admin';
  const win = new BrowserWindow({
    width: isAdmin ? 1360 : 1280,
    height: isAdmin ? 860 : 820,
    minWidth: 960,
    minHeight: 640,
    title: isAdmin ? 'Atelier Admin Console' : 'Atelier Business Manager',
    backgroundColor: '#090909',
    icon: getIconPath(),
    autoHideMenuBar: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      partition: isAdmin ? 'persist:atelier-admin' : 'persist:atelier',
    },
  });

  attachWindowHandlers(win, mode);
  void win.loadURL(buildTargetUrl(mode));

  win.on('closed', () => {
    if (isAdmin) {
      adminWindow = null;
    } else {
      mainWindow = null;
    }
  });

  return win;
}

function openOrFocusAdminWindow() {
  if (adminWindow && !adminWindow.isDestroyed()) {
    if (adminWindow.isMinimized()) adminWindow.restore();
    adminWindow.focus();
    return;
  }
  adminWindow = createAppWindow('admin');
}

function buildMenu() {
  const template = [
    {
      label: 'Atelier',
      submenu: [
        {
          label: 'Reload App',
          accelerator: 'CmdOrCtrl+R',
          click: () => {
            const target = BrowserWindow.getFocusedWindow();
            if (target) target.webContents.reloadIgnoringCache();
          },
        },
        {
          label: 'Open Standalone Admin Console',
          accelerator: 'CmdOrCtrl+Shift+A',
          click: () => openOrFocusAdminWindow(),
        },
        { type: 'separator' },
        {
          label: 'Configure Server URL',
          click: async () => {
            const win = BrowserWindow.getFocusedWindow();
            const current = loadServerUrl();
            const offlineFile = path.join(__dirname, 'offline.html');
            if (win) {
              void win.loadFile(offlineFile, {
                query: {
                  mode: win === adminWindow || IS_ADMIN_APP ? 'admin' : 'company',
                  target: current,
                  configure: '1',
                },
              });
            }
          },
        },
        {
          label: 'Clear Cached Assets',
          click: async () => {
            await session.fromPartition('persist:atelier').clearCache();
            await session.fromPartition('persist:atelier-admin').clearCache();
            const win = BrowserWindow.getFocusedWindow();
            if (win) win.webContents.reloadIgnoringCache();
          },
        },
        { type: 'separator' },
        { role: 'quit', label: 'Exit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Help',
      submenu: [
        {
          label: 'About Atelier Business Manager',
          click: () => {
            dialog.showMessageBox({
              type: 'info',
              title: 'Atelier Business Manager',
              message: IS_ADMIN_APP ? 'Atelier Admin Console' : 'Atelier Business Manager',
              detail: `Version: ${app.getVersion()}\nServer: ${loadServerUrl()}`,
            });
          },
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

ipcMain.handle('atelier:get-server-url', () => loadServerUrl());
ipcMain.handle('atelier:set-server-url', (_event, rawUrl) => {
  const saved = saveServerUrl(rawUrl);
  if (!saved) {
    return { ok: false, error: 'Please enter a valid https:// URL (or http://localhost for local testing).' };
  }
  return { ok: true, serverUrl: saved };
});
ipcMain.handle('atelier:open-admin', () => {
  openOrFocusAdminWindow();
  return { ok: true };
});
ipcMain.handle('atelier:navigate-target', (event, mode) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win) return { ok: false };
  const resolvedMode = mode === 'admin' ? 'admin' : 'company';
  void win.loadURL(buildTargetUrl(resolvedMode));
  return { ok: true };
});

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const target = IS_ADMIN_APP ? adminWindow : mainWindow;
    if (target && !target.isDestroyed()) {
      if (target.isMinimized()) target.restore();
      target.focus();
    }
  });

  app.whenReady().then(() => {
    buildMenu();
    if (IS_ADMIN_APP) {
      adminWindow = createAppWindow('admin');
    } else {
      mainWindow = createAppWindow('company');
    }

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        if (IS_ADMIN_APP) adminWindow = createAppWindow('admin');
        else mainWindow = createAppWindow('company');
      }
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
