import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execSync } from 'node:child_process';

const ROOT = process.cwd();
const DIST_DIR = path.join(ROOT, 'dist');
const SERVER_BUNDLE = path.join(ROOT, 'electron', 'server-bundle.mjs');
const ELECTRON_PKG = path.join(ROOT, 'electron', 'package.json');
const OUT_DIR = path.join(ROOT, 'ota-release');
const APP_BUILD_FILE = path.join(ROOT, 'electron', 'app-build.json');

const REPO = process.env.GITHUB_REPOSITORY || 'TobbySmith/Atelier-Business-Manager';
const RELEASE_TAG = process.env.ATELIER_OTA_TAG || 'latest-live';
const BUNDLE_NAME = 'atelier-ota-bundle.json.gz';
const MANIFEST_NAME = 'update-manifest.json';

function resolveCommit() {
  if (process.env.GITHUB_SHA && /^[0-9a-f]{7,40}$/i.test(process.env.GITHUB_SHA)) {
    return process.env.GITHUB_SHA.trim().toLowerCase();
  }
  try {
    return execSync('git rev-parse HEAD', { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] })
      .toString('utf8')
      .trim()
      .toLowerCase();
  } catch {
    return 'local-' + Date.now().toString(36);
  }
}

function collectFiles(dir, prefix, outMap) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      collectFiles(full, rel, outMap);
    } else if (entry.isFile()) {
      outMap[rel.replace(/\\/g, '/')] = fs.readFileSync(full).toString('base64');
    }
  }
}

if (!fs.existsSync(DIST_DIR)) {
  console.error('Missing dist/ folder. Run "npm run build" first.');
  process.exit(1);
}
if (!fs.existsSync(SERVER_BUNDLE)) {
  console.error('Missing electron/server-bundle.mjs. Bundle server.ts first.');
  process.exit(1);
}

const pkg = JSON.parse(fs.readFileSync(ELECTRON_PKG, 'utf8'));
const version = String(pkg.version || '2.0.0');
const commit = resolveCommit();
const shortCommit = commit.slice(0, 7);
const builtAtMs = Date.now();
const builtAt = new Date(builtAtMs).toISOString();

const appBuild = { version, commit, shortCommit, builtAt, builtAtMs };
fs.writeFileSync(APP_BUILD_FILE, JSON.stringify(appBuild, null, 2), 'utf8');

if (!process.argv.includes('--build-meta-only')) {
  const files = {};
  files['server-bundle.mjs'] = fs.readFileSync(SERVER_BUNDLE).toString('base64');
  collectFiles(DIST_DIR, 'dist', files);

  const payload = {
    app: 'atelier-business-manager',
    version,
    commit,
    shortCommit,
    builtAt,
    builtAtMs,
    fileCount: Object.keys(files).length,
    files,
  };

  const jsonBuffer = Buffer.from(JSON.stringify(payload), 'utf8');
  const gzBuffer = zlib.gzipSync(jsonBuffer, { level: 9 });
  const sha256 = crypto.createHash('sha256').update(gzBuffer).digest('hex');

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, BUNDLE_NAME), gzBuffer);

  const manifest = {
    app: 'atelier-business-manager',
    version,
    commit,
    shortCommit,
    builtAt,
    builtAtMs,
    bundleFile: BUNDLE_NAME,
    bundleUrl: `https://github.com/${REPO}/releases/download/${RELEASE_TAG}/${BUNDLE_NAME}`,
    bundleSizeBytes: gzBuffer.length,
    bundleSha256: sha256,
    fileCount: Object.keys(files).length,
    repo: REPO,
    releaseTag: RELEASE_TAG,
  };
  fs.writeFileSync(path.join(OUT_DIR, MANIFEST_NAME), JSON.stringify(manifest, null, 2), 'utf8');

  console.log(
    `OTA bundle created: ${BUNDLE_NAME} (${(gzBuffer.length / 1024 / 1024).toFixed(2)} MB, ${manifest.fileCount} files, sha256=${sha256.slice(0, 12)}…, commit=${shortCommit})`
  );
} else {
  console.log(`Updated electron/app-build.json (v${version}, commit=${shortCommit})`);
}
