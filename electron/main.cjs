const { app, BrowserWindow, Menu, ipcMain, shell, dialog, session } = require('electron');
const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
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

function getSupabaseConfigPath() {
  return path.join(getSharedDataDir(), 'supabase.json');
}

function normalizeSupabaseUrl(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

function loadSupabaseConfig() {
  const envUrl = normalizeSupabaseUrl(process.env.SUPABASE_URL);
  const envKey = typeof process.env.SUPABASE_SERVICE_ROLE_KEY === 'string'
    ? process.env.SUPABASE_SERVICE_ROLE_KEY.trim()
    : '';
  if (envUrl && envKey) {
    return { url: envUrl, serviceKey: envKey, source: 'env' };
  }
  try {
    const raw = fs.readFileSync(getSupabaseConfigPath(), 'utf-8');
    const parsed = JSON.parse(raw);
    const url = normalizeSupabaseUrl(parsed.supabaseUrl);
    const serviceKey = typeof parsed.supabaseServiceKey === 'string'
      ? parsed.supabaseServiceKey.trim()
      : '';
    if (url && serviceKey) {
      return { url, serviceKey, source: 'file' };
    }
  } catch {
    // not configured
  }
  return { url: '', serviceKey: '', source: 'none' };
}

function saveSupabaseConfig(url, serviceKey) {
  const dataDir = getSharedDataDir();
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(
    getSupabaseConfigPath(),
    JSON.stringify({ supabaseUrl: url, supabaseServiceKey: serviceKey }, null, 2),
    { encoding: 'utf-8', mode: 0o600 }
  );
}

function clearSupabaseConfig() {
  try {
    fs.unlinkSync(getSupabaseConfigPath());
  } catch {
    // ignore
  }
}

function detectSupabaseKeyRole(serviceKey) {
  if (!serviceKey || typeof serviceKey !== 'string') return 'missing';
  const key = serviceKey.trim();
  if (key.startsWith('sb_secret_')) return 'secret_key';
  if (key.startsWith('sb_publishable_')) return 'anon';
  const parts = key.split('.');
  if (parts.length === 3) {
    try {
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
      if (payload && payload.role === 'service_role') return 'service_role';
      if (payload && payload.role === 'anon') return 'anon';
    } catch {
      // ignore malformed token
    }
  }
  return 'unknown';
}

function testSupabaseConnection(supabaseUrl, serviceKey) {
  return new Promise((resolve) => {
    const role = detectSupabaseKeyRole(serviceKey);
    if (role === 'anon') {
      resolve({
        ok: false,
        error:
          'You pasted the public anon / publishable key, which is blocked by Row Level Security. In Supabase Dashboard → Project Settings → API Keys, copy the private service_role (or sb_secret_...) key instead.',
      });
      return;
    }
    try {
      const target = new URL('/rest/v1/platform_config?select=id&limit=1', supabaseUrl);
      const req = https.request(
        target,
        {
          method: 'GET',
          timeout: 8000,
          headers: {
            apikey: serviceKey,
            Authorization: `Bearer ${serviceKey}`,
            Accept: 'application/json',
          },
        },
        (res) => {
          let body = '';
          res.on('data', (c) => {
            body += c;
          });
          res.on('end', () => {
            if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300) {
              resolve({ ok: true });
            } else if (res.statusCode === 401 || res.statusCode === 403) {
              resolve({ ok: false, error: 'Authentication failed (HTTP ' + res.statusCode + '). Check your SUPABASE_SERVICE_ROLE_KEY.' });
            } else if (res.statusCode === 404) {
              resolve({ ok: false, error: 'Tables not found yet (HTTP 404). Run supabase/schema.sql in your Supabase SQL Editor first.' });
            } else {
              resolve({ ok: false, error: 'Supabase returned HTTP ' + res.statusCode + ': ' + body.slice(0, 160) });
            }
          });
        }
      );
      req.on('error', (err) => {
        resolve({ ok: false, error: 'Network error reaching Supabase: ' + err.message });
      });
      req.on('timeout', () => {
        req.destroy();
        resolve({ ok: false, error: 'Connection to Supabase timed out.' });
      });
      req.end();
    } catch (err) {
      resolve({ ok: false, error: err instanceof Error ? err.message : 'Invalid Supabase URL.' });
    }
  });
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

function fetchHealth(baseUrl, timeoutMs = 900) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (val) => {
      if (!settled) {
        settled = true;
        resolve(val);
      }
    };
    try {
      const req = http.get(`${baseUrl}/api/health`, { timeout: timeoutMs }, (res) => {
        let body = '';
        res.on('data', (chunk) => {
          body += chunk;
        });
        res.on('end', () => {
          if (res.statusCode !== 200) return done(null);
          try {
            const parsed = JSON.parse(body);
            if (parsed && parsed.ok && parsed.app === 'atelier-business-manager') {
              return done(parsed);
            }
            done(null);
          } catch {
            done(null);
          }
        });
      });
      req.on('error', () => done(null));
      req.on('timeout', () => {
        req.destroy();
        done(null);
      });
    } catch {
      done(null);
    }
  });
}

async function waitForHealth(baseUrl, attempts = 50, delayMs = 200) {
  for (let i = 0; i < attempts; i++) {
    const h = await fetchHealth(baseUrl);
    if (h) return h;
    await new Promise((r) => setTimeout(r, delayMs));
  }
  return null;
}

function spawnEmbeddedServer(bundlePath, distDir, port) {
  const dataDir = getSharedDataDir();
  const sessionSecret = getOrCreateSessionSecret(dataDir);
  const supa = loadSupabaseConfig();

  const childEnv = {
    ...process.env,
    ELECTRON_RUN_AS_NODE: '1',
    NODE_ENV: 'production',
    PORT: String(port),
    ATELIER_HOST: '127.0.0.1',
    ATELIER_DATA_DIR: dataDir,
    ATELIER_DIST_DIR: distDir,
    SESSION_SECRET: sessionSecret,
  };
  if (supa.url && supa.serviceKey) {
    childEnv.SUPABASE_URL = supa.url;
    childEnv.SUPABASE_SERVICE_ROLE_KEY = supa.serviceKey;
  } else {
    delete childEnv.SUPABASE_URL;
    delete childEnv.SUPABASE_SERVICE_ROLE_KEY;
  }

  return new Promise((resolve, reject) => {
    let resolvedUrl = port > 0 ? `http://127.0.0.1:${port}` : null;
    let stderrBuf = '';

    const child = spawn(process.execPath, [bundlePath], {
      env: childEnv,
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

    setTimeout(() => {
      if (!settled && resolvedUrl) {
        finish(null, { child, url: resolvedUrl });
      } else if (!settled) {
        finish(new Error(`Timed out starting embedded server. ${stderrBuf.slice(0, 300)}`));
      }
    }, 8000);
  });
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
  activeLocalBaseUrl = null;
}

async function restartEmbeddedServer() {
  stopLocalServer();
  await new Promise((r) => setTimeout(r, 250));
  return ensureLocalServer();
}

async function ensureLocalServer() {
  if (activeLocalBaseUrl && (await fetchHealth(activeLocalBaseUrl))) {
    return activeLocalBaseUrl;
  }

  const defaultUrl = `http://127.0.0.1:${DEFAULT_LOCAL_PORT}`;
  if (await fetchHealth(defaultUrl)) {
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
    minWidth: 380,
    minHeight: 520,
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
          label: 'Connect Supabase Database (Real-Time)',
          click: () => {
            const win = BrowserWindow.getFocusedWindow();
            const cfgFile = path.join(__dirname, 'supabase-config.html');
            if (win) {
              void win.loadFile(cfgFile, {
                query: {
                  mode: win === adminWindow || IS_ADMIN_APP ? 'admin' : 'company',
                },
              });
            }
          },
        },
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
            const supa = loadSupabaseConfig();
            dialog.showMessageBox({
              type: 'info',
              title: 'Atelier Business Manager',
              message: IS_ADMIN_APP ? 'Atelier Admin Console' : 'Atelier Business Manager',
              detail:
                `Version: ${app.getVersion()}\n` +
                `Database: ${supa.url ? 'Supabase Cloud (Real-Time)' : 'Local On-Device Storage'}\n` +
                `Mode: ${remote ? 'Custom Remote Server' : 'Standalone Desktop Engine'}\n` +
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
ipcMain.handle('atelier:get-supabase-config', () => {
  const supa = loadSupabaseConfig();
  return {
    configured: Boolean(supa.url && supa.serviceKey),
    url: supa.url,
    hasKey: Boolean(supa.serviceKey),
    keyRole: detectSupabaseKeyRole(supa.serviceKey),
    source: supa.source,
  };
});
ipcMain.handle('atelier:test-and-save-supabase', async (_event, payload) => {
  const current = loadSupabaseConfig();
  const cleanUrl = normalizeSupabaseUrl(payload?.supabaseUrl);
  const rawKey = typeof payload?.supabaseServiceKey === 'string'
    ? payload.supabaseServiceKey.trim()
    : '';
  const keyToUse = rawKey || current.serviceKey;

  if (!cleanUrl) {
    return { ok: false, error: 'Please enter a valid https:// Supabase project URL.' };
  }
  if (!keyToUse) {
    return { ok: false, error: 'Please paste your Supabase Service Role Key.' };
  }
  const check = await testSupabaseConnection(cleanUrl, keyToUse);
  if (!check.ok) {
    return check;
  }
  saveSupabaseConfig(cleanUrl, keyToUse);
  const ownedServer = Boolean(localServerProcess);
  try {
    if (ownedServer) {
      await restartEmbeddedServer();
      for (const w of BrowserWindow.getAllWindows()) {
        if (!w.isDestroyed()) {
          w.webContents.reloadIgnoringCache();
        }
      }
    }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Saved, but failed to restart local engine.' };
  }
  return { ok: true, url: cleanUrl, restarted: ownedServer };
});
ipcMain.handle('atelier:clear-supabase-config', async () => {
  clearSupabaseConfig();
  try {
    if (localServerProcess) {
      await restartEmbeddedServer();
      for (const w of BrowserWindow.getAllWindows()) {
        if (!w.isDestroyed()) {
          w.webContents.reloadIgnoringCache();
        }
      }
    }
  } catch {
    // ignore restart fallback
  }
  return { ok: true };
});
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
