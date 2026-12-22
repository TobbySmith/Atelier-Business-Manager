const { app, BrowserWindow, Menu, ipcMain, shell, dialog, session, nativeImage } = require('electron');
const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');

const DEFAULT_LOCAL_PORT = 45821;
const DEFAULT_OTA_MANIFEST_URL =
  'https://github.com/TobbySmith/Atelier-Business-Manager/releases/download/latest-live/update-manifest.json';
const OTA_POLL_INTERVAL_MS = 60 * 1000;
const pkg = require('./package.json');
const IS_ADMIN_APP =
  process.argv.includes('--admin') || pkg.atelierMode === 'admin';
if (process.platform === 'win32' && typeof app.setAppUserModelId === 'function') {
  app.setAppUserModelId(
    IS_ADMIN_APP ? 'rw.atelier.adminconsole' : 'rw.atelier.businessmanager'
  );
}

let mainWindow = null;
let adminWindow = null;
let localServerProcess = null;
let activeLocalBaseUrl = null;
let activeServerOrigin = null;
let activeRunningOtaCommit = null;
let otaCheckInFlight = false;
let otaPollTimer = null;
let otaState = {
  status: 'idle',
  currentVersion: pkg.version || '2.0.0',
  currentCommit: '',
  currentBuiltAt: '',
  source: 'bundled',
  availableVersion: null,
  availableCommit: null,
  availableBuiltAt: null,
  lastCheckedAt: null,
  error: null,
};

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

function getOtaRootDir() {
  return path.join(getSharedDataDir(), 'ota');
}

function getOtaReleasesDir() {
  return path.join(getOtaRootDir(), 'releases');
}

function getOtaActiveManifestPath() {
  return path.join(getOtaRootDir(), 'active-manifest.json');
}

function getOtaFailedCommitsPath() {
  return path.join(getOtaRootDir(), 'failed-commits.json');
}

function getOtaManifestUrl() {
  if (typeof process.env.ATELIER_UPDATE_MANIFEST_URL === 'string') {
    const u = normalizeSupabaseUrl(process.env.ATELIER_UPDATE_MANIFEST_URL);
    if (u) return process.env.ATELIER_UPDATE_MANIFEST_URL.trim();
  }
  try {
    const raw = fs.readFileSync(path.join(getSharedDataDir(), 'ota-config.json'), 'utf-8');
    const parsed = JSON.parse(raw);
    if (typeof parsed.manifestUrl === 'string' && parsed.manifestUrl.startsWith('https://')) {
      return parsed.manifestUrl.trim();
    }
  } catch {
    // use default GitHub Release URL
  }
  return DEFAULT_OTA_MANIFEST_URL;
}

function readJsonSafe(filePath, fallback = null) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  } catch {
    return fallback;
  }
}

function writeJsonSafe(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tmp, filePath);
}

function getFailedOtaCommits() {
  const arr = readJsonSafe(getOtaFailedCommitsPath(), []);
  return Array.isArray(arr) ? arr : [];
}

function markOtaCommitFailed(commit) {
  if (!commit) return;
  const list = getFailedOtaCommits();
  if (!list.includes(commit)) {
    list.push(commit);
    writeJsonSafe(getOtaFailedCommitsPath(), list.slice(-20));
  }
}

function readBakedBuildMeta() {
  const candidates = [
    path.join(process.resourcesPath || '', 'app-build.json'),
    path.join(__dirname, 'app-build.json'),
  ];
  for (const p of candidates) {
    const meta = readJsonSafe(p, null);
    if (meta && typeof meta === 'object') {
      return {
        version: String(meta.version || pkg.version || '2.0.0'),
        commit: String(meta.commit || ''),
        shortCommit: String(meta.shortCommit || String(meta.commit || '').slice(0, 7)),
        builtAt: String(meta.builtAt || ''),
        builtAtMs: Number(meta.builtAtMs || 0),
      };
    }
  }
  return {
    version: String(pkg.version || '2.0.0'),
    commit: '',
    shortCommit: '',
    builtAt: '',
    builtAtMs: 0,
  };
}

function readValidActiveOta() {
  const manifest = readJsonSafe(getOtaActiveManifestPath(), null);
  if (!manifest || !manifest.dir || !manifest.commit) return null;
  if (getFailedOtaCommits().includes(manifest.commit)) return null;
  const bundle = path.join(manifest.dir, 'server-bundle.mjs');
  const dist = path.join(manifest.dir, 'dist');
  const indexHtml = path.join(dist, 'index.html');
  const adminHtml = path.join(dist, 'admin.html');
  if (
    fs.existsSync(bundle) &&
    fs.existsSync(dist) &&
    fs.existsSync(indexHtml) &&
    fs.existsSync(adminHtml)
  ) {
    return { manifest, bundle, dist };
  }
  return null;
}

function broadcastOtaState(patch) {
  otaState = { ...otaState, ...patch };
  for (const w of BrowserWindow.getAllWindows()) {
    if (!w.isDestroyed()) {
      try {
        w.webContents.send('atelier:update-state', otaState);
      } catch {
        // window closing
      }
    }
  }
}

function httpsGetBuffer(url, maxRedirects = 6, timeoutMs = 30000) {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      {
        timeout: timeoutMs,
        headers: {
          'User-Agent': `Atelier-Desktop/${pkg.version || '2.0.0'}`,
          'Cache-Control': 'no-cache',
          Pragma: 'no-cache',
        },
      },
      (res) => {
        const status = res.statusCode || 0;
        if (
          [301, 302, 303, 307, 308].includes(status) &&
          res.headers.location &&
          maxRedirects > 0
        ) {
          res.resume();
          const nextUrl = new URL(res.headers.location, url).toString();
          if (!nextUrl.startsWith('https://')) {
            return reject(new Error('Refusing insecure redirect target.'));
          }
          return resolve(httpsGetBuffer(nextUrl, maxRedirects - 1, timeoutMs));
        }
        if (status < 200 || status >= 300) {
          res.resume();
          const err = new Error(`HTTP ${status} fetching update`);
          err.statusCode = status;
          return reject(err);
        }
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve(Buffer.concat(chunks)));
        res.on('error', reject);
      }
    );
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Timed out checking for live updates.'));
    });
  });
}

function pruneOldOtaReleases(keepCommit) {
  try {
    const releasesDir = getOtaReleasesDir();
    if (!fs.existsSync(releasesDir)) return;
    const dirs = fs
      .readdirSync(releasesDir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => ({
        name: d.name,
        full: path.join(releasesDir, d.name),
        mtime: fs.statSync(path.join(releasesDir, d.name)).mtimeMs,
      }))
      .sort((a, b) => b.mtime - a.mtime);
    for (let i = 2; i < dirs.length; i++) {
      if (keepCommit && dirs[i].name.includes(keepCommit.slice(0, 7))) continue;
      try {
        fs.rmSync(dirs[i].full, { recursive: true, force: true });
      } catch {
        // ignore busy dir on Windows
      }
    }
  } catch {
    // non-fatal cleanup
  }
}

function extractVerifiedOtaBundle(gzBuffer, manifest) {
  const actualSha = crypto.createHash('sha256').update(gzBuffer).digest('hex');
  if (manifest.bundleSha256 && actualSha.toLowerCase() !== String(manifest.bundleSha256).toLowerCase()) {
    throw new Error('Update integrity check failed (SHA-256 mismatch).');
  }
  const decoded = zlib.gunzipSync(gzBuffer).toString('utf-8');
  const payload = JSON.parse(decoded);
  if (!payload || !payload.files || typeof payload.files !== 'object') {
    throw new Error('Invalid OTA update bundle structure.');
  }
  if (!payload.files['server-bundle.mjs'] || !payload.files['dist/index.html'] || !payload.files['dist/admin.html']) {
    throw new Error('OTA bundle is missing required application files.');
  }

  const safeFolderName = String(manifest.shortCommit || manifest.commit || Date.now()).replace(/[^a-zA-Z0-9._-]/g, '');
  const releasesDir = getOtaReleasesDir();
  fs.mkdirSync(releasesDir, { recursive: true });
  const stageDir = path.join(releasesDir, `.stage-${safeFolderName}-${Date.now()}`);
  const finalDir = path.join(releasesDir, `${safeFolderName}-${Number(manifest.builtAtMs || Date.now())}`);
  fs.mkdirSync(stageDir, { recursive: true });

  const resolvedStage = path.resolve(stageDir);
  for (const [relPath, b64] of Object.entries(payload.files)) {
    const cleanRel = String(relPath).replace(/\\/g, '/').replace(/^\/+/, '');
    if (!cleanRel || cleanRel.includes('..') || cleanRel.includes(':')) {
      throw new Error(`Unsafe file path in update bundle: ${cleanRel}`);
    }
    const targetPath = path.resolve(stageDir, cleanRel);
    if (!targetPath.startsWith(resolvedStage + path.sep)) {
      throw new Error(`Blocked path traversal in update bundle: ${cleanRel}`);
    }
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, Buffer.from(String(b64), 'base64'));
  }

  if (fs.existsSync(finalDir)) {
    fs.rmSync(finalDir, { recursive: true, force: true });
  }
  fs.renameSync(stageDir, finalDir);

  const savedManifest = {
    version: String(manifest.version || payload.version || pkg.version || '2.0.0'),
    commit: String(manifest.commit || payload.commit || ''),
    shortCommit: String(manifest.shortCommit || payload.shortCommit || ''),
    builtAt: String(manifest.builtAt || payload.builtAt || new Date().toISOString()),
    builtAtMs: Number(manifest.builtAtMs || payload.builtAtMs || Date.now()),
    sha256: actualSha,
    dir: finalDir,
  };
  writeJsonSafe(getOtaActiveManifestPath(), savedManifest);
  pruneOldOtaReleases(savedManifest.commit);
  return savedManifest;
}

function getEffectiveBuildInfo() {
  const baked = readBakedBuildMeta();
  const ota = readValidActiveOta();
  if (ota && Number(ota.manifest.builtAtMs || 0) >= Number(baked.builtAtMs || 0)) {
    return {
      source: 'ota',
      version: ota.manifest.version,
      commit: ota.manifest.commit,
      shortCommit: ota.manifest.shortCommit,
      builtAt: ota.manifest.builtAt,
      builtAtMs: Number(ota.manifest.builtAtMs || 0),
    };
  }
  return {
    source: 'bundled',
    version: baked.version,
    commit: baked.commit,
    shortCommit: baked.shortCommit,
    builtAt: baked.builtAt,
    builtAtMs: Number(baked.builtAtMs || 0),
  };
}

async function checkForLiveUpdates({ manual = false } = {}) {
  if (otaCheckInFlight) return otaState;
  otaCheckInFlight = true;
  const current = getEffectiveBuildInfo();
  const nowIso = new Date().toISOString();

  if (manual) {
    broadcastOtaState({
      status: 'checking',
      currentVersion: current.version,
      currentCommit: current.shortCommit,
      currentBuiltAt: current.builtAt,
      source: current.source,
      error: null,
    });
  }

  try {
    const manifestUrl = `${getOtaManifestUrl()}?t=${Date.now()}`;
    const rawBuf = await httpsGetBuffer(manifestUrl, 6, 15000);
    const remote = JSON.parse(rawBuf.toString('utf-8'));

    if (!remote || !remote.bundleUrl || !remote.commit) {
      broadcastOtaState({
        status: 'up_to_date',
        currentVersion: current.version,
        currentCommit: current.shortCommit,
        currentBuiltAt: current.builtAt,
        source: current.source,
        lastCheckedAt: nowIso,
        error: null,
      });
      return otaState;
    }

    const remoteMs = Number(remote.builtAtMs || 0);
    const currentMs = Number(current.builtAtMs || 0);
    const isSameCommit =
      current.commit && remote.commit && String(remote.commit).toLowerCase() === String(current.commit).toLowerCase();
    const isAlreadyStaged =
      otaState.status === 'ready' &&
      otaState.availableCommit &&
      String(otaState.availableCommit).toLowerCase() === String(remote.shortCommit || remote.commit).toLowerCase();
    const isFailed = getFailedOtaCommits().includes(remote.commit);

    if (isSameCommit || (currentMs > 0 && remoteMs > 0 && remoteMs <= currentMs) || isFailed) {
      broadcastOtaState({
        status: 'up_to_date',
        currentVersion: current.version,
        currentCommit: current.shortCommit,
        currentBuiltAt: current.builtAt,
        source: current.source,
        availableVersion: null,
        availableCommit: null,
        availableBuiltAt: null,
        lastCheckedAt: nowIso,
        error: null,
      });
      return otaState;
    }

    if (isAlreadyStaged) {
      broadcastOtaState({ lastCheckedAt: nowIso });
      return otaState;
    }

    broadcastOtaState({
      status: 'downloading',
      availableVersion: String(remote.version || current.version),
      availableCommit: String(remote.shortCommit || String(remote.commit).slice(0, 7)),
      availableBuiltAt: String(remote.builtAt || ''),
      lastCheckedAt: nowIso,
      error: null,
    });

    const bundleUrl = `${remote.bundleUrl}${remote.bundleUrl.includes('?') ? '&' : '?'}t=${Date.now()}`;
    const gzBuffer = await httpsGetBuffer(bundleUrl, 6, 90000);
    const saved = extractVerifiedOtaBundle(gzBuffer, remote);

    broadcastOtaState({
      status: 'ready',
      availableVersion: saved.version,
      availableCommit: saved.shortCommit,
      availableBuiltAt: saved.builtAt,
      lastCheckedAt: new Date().toISOString(),
      error: null,
    });
    return otaState;
  } catch (err) {
    const status = err && typeof err === 'object' ? err.statusCode : 0;
    const msg =
      status === 404
        ? 'No published live update found yet. Push to GitHub main to publish the first live update.'
        : err instanceof Error
          ? err.message
          : 'Could not check for live updates.';
    broadcastOtaState({
      status: manual ? 'error' : otaState.status === 'ready' ? 'ready' : 'idle',
      currentVersion: current.version,
      currentCommit: current.shortCommit,
      currentBuiltAt: current.builtAt,
      source: current.source,
      lastCheckedAt: nowIso,
      error: manual ? msg : null,
    });
    return otaState;
  } finally {
    otaCheckInFlight = false;
  }
}

async function applyDownloadedOtaUpdate() {
  try {
    const ota = readValidActiveOta();
    if (!ota) {
      return { ok: false, error: 'No verified live update is ready to apply.' };
    }
    const ownedServer = Boolean(localServerProcess);
    if (ownedServer) {
      await restartEmbeddedServer();
    }
    for (const w of BrowserWindow.getAllWindows()) {
      if (!w.isDestroyed()) {
        w.webContents.reloadIgnoringCache();
      }
    }
    const info = getEffectiveBuildInfo();
    broadcastOtaState({
      status: 'up_to_date',
      currentVersion: info.version,
      currentCommit: info.shortCommit,
      currentBuiltAt: info.builtAt,
      source: info.source,
      availableVersion: null,
      availableCommit: null,
      availableBuiltAt: null,
      error: null,
    });
    return { ok: true, reloaded: true, version: info.version, commit: info.shortCommit };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to apply live update.',
    };
  }
}

function resolveEmbeddedPaths() {
  const baked = readBakedBuildMeta();
  const ota = readValidActiveOta();
  if (ota && Number(ota.manifest.builtAtMs || 0) >= Number(baked.builtAtMs || 0)) {
    return { bundle: ota.bundle, dist: ota.dist, source: 'ota', commit: ota.manifest.commit };
  }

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
      return { ...c, source: 'bundled', commit: baked.commit };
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
  let usedSource = embedded.source;
  let usedCommit = embedded.commit;
  try {
    started = await spawnEmbeddedServer(embedded.bundle, embedded.dist, DEFAULT_LOCAL_PORT);
  } catch {
    try {
      started = await spawnEmbeddedServer(embedded.bundle, embedded.dist, 0);
    } catch (otaErr) {
      if (embedded.source === 'ota' && embedded.commit) {
        markOtaCommitFailed(embedded.commit);
        const fallback = resolveEmbeddedPaths();
        if (fallback && fallback.source === 'bundled') {
          started = await spawnEmbeddedServer(fallback.bundle, fallback.dist, 0);
          usedSource = 'bundled';
          usedCommit = fallback.commit;
        } else {
          throw otaErr;
        }
      } else {
        throw otaErr;
      }
    }
  }

  localServerProcess = started.child;
  const ready = await waitForHealth(started.url);
  if (!ready) {
    stopLocalServer();
    if (usedSource === 'ota' && usedCommit) {
      markOtaCommitFailed(usedCommit);
      const fallback = resolveEmbeddedPaths();
      if (fallback && fallback.source === 'bundled') {
        const recovered = await spawnEmbeddedServer(fallback.bundle, fallback.dist, 0);
        localServerProcess = recovered.child;
        const recoveredReady = await waitForHealth(recovered.url);
        if (recoveredReady) {
          activeLocalBaseUrl = recovered.url;
          activeRunningOtaCommit = null;
          return recovered.url;
        }
      }
    }
    throw new Error(`Embedded server did not become ready at ${started.url}`);
  }
  activeRunningOtaCommit = usedSource === 'ota' ? usedCommit : null;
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

function getIconPath(mode = 'company') {
  if (mode === 'admin') {
    const candidates =
      process.platform === 'win32'
        ? [
            path.join(__dirname, 'admin-icon.ico'),
            path.join(__dirname, 'admin-icon.png'),
            path.join(__dirname, '..', 'public', 'atelier-admin-favicon.ico'),
            path.join(__dirname, '..', 'public', 'atelier-admin-icon-512.png'),
          ]
        : [
            path.join(__dirname, 'admin-icon.png'),
            path.join(__dirname, '..', 'public', 'atelier-admin-icon-512.png'),
          ];
    for (const c of candidates) {
      if (fs.existsSync(c)) return c;
    }
  }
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

  win.webContents.on('before-input-event', (event, input) => {
    if (
      input.type === 'keyDown' &&
      (input.control || input.meta) &&
      !input.alt &&
      !input.shift &&
      typeof input.key === 'string' &&
      input.key.toLowerCase() === 'p'
    ) {
      event.preventDefault();
      void openPrintPreviewForWindow(win, win.getTitle() || 'Atelier-Statement');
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
  const iconPath = getIconPath(mode);
  const win = new BrowserWindow({
    width: isAdmin ? 1360 : 1280,
    height: isAdmin ? 860 : 820,
    minWidth: 380,
    minHeight: 520,
    title: isAdmin ? 'Atelier Admin Console' : 'Atelier Business Manager',
    backgroundColor: '#090909',
    icon: iconPath,
    autoHideMenuBar: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      partition: isAdmin ? 'persist:atelier-admin' : 'persist:atelier',
    },
  });
  if (iconPath && process.platform === 'win32') {
    try {
      const img = nativeImage.createFromPath(iconPath);
      if (!img.isEmpty()) win.setIcon(img);
    } catch {
      // ignore if icon could not be loaded dynamically
    }
  }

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
          label: 'Check for Live Updates Now',
          click: async () => {
            const win = BrowserWindow.getFocusedWindow();
            const res = await checkForLiveUpdates({ manual: true });
            if (res.status === 'ready') {
              const choice = await dialog.showMessageBox(win || undefined, {
                type: 'info',
                title: 'Live Update Ready',
                message: `Atelier update v${res.availableVersion} (${res.availableCommit}) is downloaded and verified.`,
                detail: 'Click "Update & Reload" to apply it immediately without re-running the installer.',
                buttons: ['Update & Reload', 'Later'],
                defaultId: 0,
              });
              if (choice.response === 0) {
                await applyDownloadedOtaUpdate();
              }
            } else if (res.status === 'up_to_date') {
              dialog.showMessageBox(win || undefined, {
                type: 'info',
                title: 'Up to Date',
                message: 'You are already running the latest version.',
                detail: `Build: v${res.currentVersion}${res.currentCommit ? ' (' + res.currentCommit + ')' : ''}\nSource: ${res.source === 'ota' ? 'Live OTA Update' : 'Installed Release'}`,
              });
            } else if (res.status === 'error') {
              dialog.showMessageBox(win || undefined, {
                type: 'warning',
                title: 'Update Check',
                message: 'Could not download live updates right now.',
                detail: res.error || 'Check your internet connection and confirm the GitHub release exists.',
              });
            }
          },
        },
        {
          label: 'About Atelier Business Manager',
          click: () => {
            const remote = loadCustomRemoteUrl();
            const supa = loadSupabaseConfig();
            const info = getEffectiveBuildInfo();
            dialog.showMessageBox({
              type: 'info',
              title: 'Atelier Business Manager',
              message: IS_ADMIN_APP ? 'Atelier Admin Console' : 'Atelier Business Manager',
              detail:
                `Version: ${info.version}${info.shortCommit ? ' (' + info.shortCommit + ')' : ''}\n` +
                `Build Source: ${info.source === 'ota' ? 'Live OTA Update (auto-updated)' : 'Installed Release'}\n` +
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
ipcMain.handle('atelier:get-update-state', () => {
  const info = getEffectiveBuildInfo();
  return {
    ...otaState,
    currentVersion: info.version,
    currentCommit: info.shortCommit,
    currentBuiltAt: info.builtAt,
    source: info.source,
  };
});
ipcMain.handle('atelier:check-for-updates', () => checkForLiveUpdates({ manual: true }));
ipcMain.handle('atelier:apply-update-now', () => applyDownloadedOtaUpdate());
async function renderCleanPdf(win) {
  const wasDark = await win.webContents
    .executeJavaScript(
      "(() => { const el = document.documentElement; const had = el.classList.contains('dark'); if (had) el.classList.remove('dark'); return had; })()"
    )
    .catch(() => false);
  try {
    if (wasDark) {
      await new Promise((r) => setTimeout(r, 60));
    }
    return await win.webContents.printToPDF({
      printBackground: true,
      pageSize: 'A4',
      preferCSSPageSize: true,
    });
  } finally {
    if (wasDark && !win.isDestroyed()) {
      await win.webContents
        .executeJavaScript("document.documentElement.classList.add('dark')")
        .catch(() => undefined);
    }
  }
}

async function openPrintPreviewForWindow(win, suggestedName) {
  if (!win || win.isDestroyed()) return { ok: false, error: 'Window not available.' };
  try {
    const safeName = String(suggestedName || 'Atelier-Statement')
      .replace(/[^a-zA-Z0-9._-]/g, '-')
      .replace(/-+/g, '-')
      .slice(0, 64);
    const pdfBuffer = await renderCleanPdf(win);
    const pdfPath = path.join(os.tmpdir(), `${safeName}-${Date.now()}.pdf`);
    fs.writeFileSync(pdfPath, pdfBuffer);
    const openErr = await shell.openPath(pdfPath);
    if (openErr) {
      // Fallback: let the user save the PDF if no default PDF viewer is registered
      const saveRes = await dialog.showSaveDialog(win, {
        title: 'Save Statement PDF for Printing',
        defaultPath: `${safeName}.pdf`,
        filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
      });
      if (!saveRes.canceled && saveRes.filePath) {
        fs.writeFileSync(saveRes.filePath, pdfBuffer);
        return { ok: true, mode: 'saved', path: saveRes.filePath };
      }
      return { ok: false, error: openErr };
    }
    return { ok: true, mode: 'opened', path: pdfPath };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Could not generate PDF print preview.',
    };
  }
}

ipcMain.handle('atelier:print-preview', async (event, suggestedName) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  return openPrintPreviewForWindow(win, suggestedName);
});
ipcMain.handle('atelier:save-pdf', async (event, suggestedName) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win || win.isDestroyed()) return { ok: false, error: 'Window not available.' };
  try {
    const safeName = String(suggestedName || 'Atelier-Statement')
      .replace(/[^a-zA-Z0-9._-]/g, '-')
      .replace(/-+/g, '-')
      .slice(0, 64);
    const saveRes = await dialog.showSaveDialog(win, {
      title: 'Save PDF',
      defaultPath: `${safeName}.pdf`,
      filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
    });
    if (saveRes.canceled || !saveRes.filePath) {
      return { ok: false, canceled: true };
    }
    const pdfBuffer = await renderCleanPdf(win);
    fs.writeFileSync(saveRes.filePath, pdfBuffer);
    return { ok: true, path: saveRes.filePath };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Could not save PDF.',
    };
  }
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
    const info = getEffectiveBuildInfo();
    otaState = {
      ...otaState,
      currentVersion: info.version,
      currentCommit: info.shortCommit,
      currentBuiltAt: info.builtAt,
      source: info.source,
    };

    buildMenu();
    if (IS_ADMIN_APP) {
      adminWindow = await createAppWindow('admin');
    } else {
      mainWindow = await createAppWindow('company');
    }

    // Check for live OTA updates shortly after launch and every 60 seconds in the background
    setTimeout(() => {
      void checkForLiveUpdates({ manual: false });
    }, 5000);
    otaPollTimer = setInterval(() => {
      void checkForLiveUpdates({ manual: false });
    }, OTA_POLL_INTERVAL_MS);

    app.on('activate', async () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        if (IS_ADMIN_APP) adminWindow = await createAppWindow('admin');
        else mainWindow = await createAppWindow('company');
      }
    });
  });

  app.on('before-quit', () => {
    if (otaPollTimer) {
      clearInterval(otaPollTimer);
      otaPollTimer = null;
    }
    stopLocalServer();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
