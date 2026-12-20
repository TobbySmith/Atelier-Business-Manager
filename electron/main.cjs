const { app, BrowserWindow, Menu, ipcMain, shell, dialog, session } = require('electron');
const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const DEFAULT_LOCAL_PORT = 45821;
const pkg = require('./package.json');
const IS_ADMIN_APP =
  process.argv.includes('--admin') || pkg.atelierMode === 'admin';

let mainWindow = null;
let adminWindow = null;
let localServerProcess = null;
let activeLocalBaseUrl = null;
let activeServerOrigin = null;

function getSharedDataDir() {
  return path.join(app.getPath('appData'), 'AtelierBusinessManager', 'data');
}

function getConfigPath() {
  return path.join(app.getPath('userData'), 'server-config.json');
}

function getOrCreateSessionSecret(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });
  const secretPath = path.join(dataDir, 'session.secret');
  try {
    const existing = fs.readFileSync(secretPath, 'utf-8').trim();
    if (existing.length >= 32) return existing;
  } catch {
    // create below
  }
  const created = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(secretPath, created, { encoding: 'utf-8', mode: 0o600 });
  return created;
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

function loadCustomRemoteUrl() {
  const envUrl = normalizeServerUrl(process.env.ATELIER_SERVER_URL);
  if (envUrl) return envUrl;
  try {
    const raw = fs.readFileSync(getConfigPath(), 'utf-8');
    const parsed = JSON.parse(raw);
    return normalizeServerUrl(parsed.remoteServerUrl);
  } catch {
    return null;
  }
}

function saveCustomRemoteUrl(url) {
  fs.mkdirSync(app.getPath('userData'), { recursive: true });
  if (!url || !String(url).trim()) {
    try {
      fs.unlinkSync(getConfigPath());
    } catch {
      // ignore
    }
    return { ok: true, mode: 'local', serverUrl: activeLocalBaseUrl || `http://127.0.0.1:${DEFAULT_LOCAL_PORT}` };
  }
  const safe = normalizeServerUrl(url);
  if (!safe) {
    return { ok: false, error: 'Please enter a valid https:// URL (or leave empty to use the on-device local database).' };
  }
  fs.writeFileSync(getConfigPath(), JSON.stringify({ remoteServerUrl: safe }, null, 2), 'utf-8');
  return { ok: true, mode: 'remote', serverUrl: safe };
}

function resolveEmbeddedPaths() {
  const candidates = [
    {
      bundle: path.join(process.resourcesPath || '', 'server-bundle.mjs'),
      dist: path.join(process.resourcesPath || '', 'dist'),
    },
    {
      bundle: path.join(__dirname, 'server-bundle.mjs'),
      dist: path.join(__dirname, 'dist'),
    },
  ];
  for (const c of candidates) {
    if (c.bundle && fs.existsSync(c.bundle) && fs.existsSync(c.dist)) {
      return c;
    }
  }
  return null;
}

function checkHealth(baseUrl, timeoutMs = 900) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (ok) => {
      if (!settled) {
        settled = true;
        resolve(ok);
      }
    };
    try {
      const req = http.get(`${baseUrl}/api/health`, { timeout: timeoutMs }, (res) => {
        let body = '';
        res.on('data', (chunk) => {
          body += chunk;
        });
        res.on('end', () => {
          if (res.statusCode !== 200) return done(false);
          try {
            const parsed = JSON.parse(body);
            done(Boolean(parsed && parsed.ok && parsed.app === 'atelier-business-manager'));
          } catch {
            done(false);
          }
        });
      });
      req.on('error', () => done(false));
      req.on('timeout', () => {
        req.destroy();
        done(false);
      });
    } catch {
      done(false);
    }
  });
}

async function waitForHealth(baseUrl, attempts = 50, delayMs = 200) {
  for (let i = 0; i < attempts; i++) {
    if (await checkHealth(baseUrl)) return true;
    await new Promise((r) => setTimeout(r, delayMs));
  }
  return false;
}

function spawnEmbeddedServer(bundlePath, distDir, port) {
  const dataDir = getSharedDataDir();
  const sessionSecret = getOrCreateSessionSecret(dataDir);

  return new Promise((resolve, reject) => {
    let resolvedUrl = port > 0 ? `http://127.0.0.1:${port}` : null;
    let stderrBuf = '';

    const child = spawn(process.execPath, [bundlePath], {
      env: {
        ...process.env,
        ELECTRON_RUN_AS_NODE: '1',
        NODE_ENV: 'production',
        PORT: String(port),
        ATELIER_HOST: '127.0.0.1',
        ATELIER_DATA_DIR: dataDir,
        ATELIER_DIST_DIR: distDir,
        SESSION_SECRET: sessionSecret,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });

    let settled = false;
    const finish = (err, info) => {
      if (settled) return;
      settled = true;
      if (err) reject(err);
      else resolve(info);
    };

    child.stdout.on('data', (chunk) => {
      const text = chunk.toString('utf-8');
      const m = text.match(/http:\/\/127\.0\.0\.1:(\d+)/);
      if (m) {
        resolvedUrl = `http://127.0.0.1:${m[1]}`;
        finish(null, { child, url: resolvedUrl });
      }
    });

    child.stderr.on('data', (chunk) => {
      stderrBuf += chunk.toString('utf-8');
    });

    child.once('error', (err) => finish(err));
    child.once('exit', (code) => {
      if (localServerProcess === child) {
        localServerProcess = null;
      }
      if (!settled) {
        finish(new Error(`Local server exited early (code ${code}). ${stderrBuf.slice(0, 300)}`));
      }
    });

    // Safety timer in case stdout buffering delays the match
    setTimeout(() => {
      if (!settled && resolvedUrl) {
        finish(null, { child, url: resolvedUrl });
      } else if (!settled) {
        finish(new Error(`Timed out starting embedded server. ${stderrBuf.slice(0, 300)}`));
      }
    }, 8000);
  });
}

async function ensureLocalServer() {
  if (activeLocalBaseUrl && (await checkHealth(activeLocalBaseUrl))) {
    return activeLocalBaseUrl;
  }

  const defaultUrl = `http://127.0.0.1:${DEFAULT_LOCAL_PORT}`;
  if (await checkHealth(defaultUrl)) {
    activeLocalBaseUrl = defaultUrl;
    return defaultUrl;
  }

  const embedded = resolveEmbeddedPaths();
  if (!embedded) {
    throw new Error(
      'Embedded application files (server-bundle.mjs / dist) are missing from this installation.'
    );
  }

  let started;
  try {
    started = await spawnEmbeddedServer(embedded.bundle, embedded.dist, DEFAULT_LOCAL_PORT);
  } catch {
    // Fallback to any free local port if 45821 is occupied by another program
    started = await spawnEmbeddedServer(embedded.bundle, embedded.dist, 0);
  }

  localServerProcess = started.child;
  const ready = await waitForHealth(started.url);
  if (!ready) {
    throw new Error(`Embedded server did not become ready at ${started.url}`);
  }
  activeLocalBaseUrl = started.url;
  return started.url;
}

async function resolveActiveBaseUrl() {
  const customRemote = loadCustomRemoteUrl();
  if (customRemote) {
    activeServerOrigin = new URL(customRemote).origin;
    return customRemote;
  }
  const localUrl = await ensureLocalServer();
  activeServerOrigin = new URL(localUrl).origin;
  return localUrl;
}

function buildTargetUrl(baseUrl, mode) {
  return mode === 'admin' ? `${baseUrl}/admin` : `${baseUrl}/`;
}

function stopLocalServer() {
  if (localServerProcess && !localServerProcess.killed) {
    try {
      localServerProcess.kill();
    } catch {
      // ignore
    }
    localServerProcess = null;
  }
}

function getIconPath() {
  const localIcon = path.join(__dirname, 'icon.png');
  if (fs.existsSync(localIcon)) return localIcon;
  const publicIcon = path.join(__dirname, '..', 'public', 'atelier-icon-512.png');
  if (fs.existsSync(publicIcon)) return publicIcon;
  return undefined;
}

function attachWindowHandlers(win, mode) {
  win.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const parsed = new URL(url);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        if (activeServerOrigin && parsed.origin !== activeServerOrigin) {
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
      if (
        activeServerOrigin &&
        parsed.origin !== activeServerOrigin &&
        (parsed.protocol === 'https:' || parsed.protocol === 'http:')
      ) {
        event.preventDefault();
        void shell.openExternal(url);
      }
    } catch {
      event.preventDefault();
    }
  });

  win.webContents.on('did-fail-load', (_event, errorCode, errorDesc, validatedURL, isMainFrame) => {
    if (!isMainFrame) return;
    if (errorCode === -3) return;
    const offlineFile = path.join(__dirname, 'offline.html');
    void win.loadFile(offlineFile, {
      query: {
        mode,
        target: validatedURL || activeLocalBaseUrl || '',
        error: errorDesc || '',
      },
    });
  });
}

async function createAppWindow(mode = 'company') {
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

  try {
    const baseUrl = await resolveActiveBaseUrl();
    void win.loadURL(buildTargetUrl(baseUrl, mode));
  } catch (err) {
    const offlineFile = path.join(__dirname, 'offline.html');
    void win.loadFile(offlineFile, {
      query: {
        mode,
        error: err instanceof Error ? err.message : 'Failed to start local Atelier server.',
      },
    });
  }

  win.on('closed', () => {
    if (isAdmin) {
      adminWindow = null;
    } else {
      mainWindow = null;
    }
  });

  return win;
}

async function openOrFocusAdminWindow() {
  if (adminWindow && !adminWindow.isDestroyed()) {
    if (adminWindow.isMinimized()) adminWindow.restore();
    adminWindow.focus();
    return;
  }
  adminWindow = await createAppWindow('admin');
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
          click: () => {
            void openOrFocusAdminWindow();
          },
        },
        { type: 'separator' },
        {
          label: 'Open Local Data Folder',
          click: () => {
            const dataDir = getSharedDataDir();
            fs.mkdirSync(dataDir, { recursive: true });
            void shell.openPath(dataDir);
          },
        },
        {
          label: 'Remote Server Settings (Optional)',
          click: () => {
            const win = BrowserWindow.getFocusedWindow();
            const offlineFile = path.join(__dirname, 'offline.html');
            if (win) {
              void win.loadFile(offlineFile, {
                query: {
                  mode: win === adminWindow || IS_ADMIN_APP ? 'admin' : 'company',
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
            const remote = loadCustomRemoteUrl();
            dialog.showMessageBox({
              type: 'info',
              title: 'Atelier Business Manager',
              message: IS_ADMIN_APP ? 'Atelier Admin Console' : 'Atelier Business Manager',
              detail:
                `Version: ${app.getVersion()}\n` +
                `Mode: ${remote ? 'Custom Remote Server' : 'Standalone On-Device'}\n` +
                `Endpoint: ${remote || activeLocalBaseUrl || 'Starting...'}\n` +
                `Data Folder: ${getSharedDataDir()}`,
            });
          },
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

ipcMain.handle('atelier:get-server-url', () => loadCustomRemoteUrl() || '');
ipcMain.handle('atelier:set-server-url', (_event, rawUrl) => saveCustomRemoteUrl(rawUrl));
ipcMain.handle('atelier:reset-local', () => saveCustomRemoteUrl(''));
ipcMain.handle('atelier:open-admin', async () => {
  await openOrFocusAdminWindow();
  return { ok: true };
});
ipcMain.handle('atelier:navigate-target', async (event, mode) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win) return { ok: false };
  const resolvedMode = mode === 'admin' ? 'admin' : 'company';
  const baseUrl = await resolveActiveBaseUrl();
  void win.loadURL(buildTargetUrl(baseUrl, resolvedMode));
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

  app.whenReady().then(async () => {
    buildMenu();
    if (IS_ADMIN_APP) {
      adminWindow = await createAppWindow('admin');
    } else {
      mainWindow = await createAppWindow('company');
    }

    app.on('activate', async () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        if (IS_ADMIN_APP) adminWindow = await createAppWindow('admin');
        else mainWindow = await createAppWindow('company');
      }
    });
  });

  app.on('before-quit', () => {
    stopLocalServer();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
