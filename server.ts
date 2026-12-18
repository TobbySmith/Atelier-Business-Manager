import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { WebSocketServer, WebSocket } from 'ws';
import type {
  BusinessData,
  BusinessSettings,
  Expense,
  Product,
  Purchase,
  Sale,
  StockMovement,
} from './src/types/business.ts';

import { getLiveRwandaInflation } from './server/rwandaInflation.ts';
import {
  buildCompanySubscriptionView,
  computeAdminAnalytics,
  DEFAULT_ACTIVE_COMPANY_ID,
  generatePaymentId,
  PlatformStore,
  sanitizeCompany,
  sanitizePlatformState,
  slugifyCompanyId,
  type StoredCompanyRecord,
  type StoredPlatformState,
} from './server/platformStore.ts';
import type {
  AdminOverviewPayload,
  BillingPaymentMethod,
  SubscriptionPayment,
  SubscriptionStatus,
} from './src/types/platform.ts';
import {
  reconcileBusinessData,
  type DeletedTombstones,
  type PendingMutationOp,
  type SyncCollection,
} from './src/utils/syncEngine.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.resolve(__dirname, '.data');
const DATA_FILE = path.resolve(DATA_DIR, 'business-data.json');
const SYNC_META_FILE = path.resolve(DATA_DIR, 'sync-meta.json');
const AUTH_FILE = path.resolve(DATA_DIR, 'auth.json');

const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

const DEFAULT_SETTINGS: BusinessSettings = {
  businessName: 'Rafotech',
  logoDataUrl: null,
  currency: 'RWF',
  dateFormat: 'YYYY-MM-DD',
  showRwandaInflation: true,
  themeMode: 'light',
};

function createEmptyData(): BusinessData {
  return {
    products: [],
    sales: [],
    purchases: [],
    expenses: [],
    stockMovements: [],
    settings: { ...DEFAULT_SETTINGS },
  };
}

// ---------- Supabase Server Client ----------
const supabaseUrl = process.env.SUPABASE_URL?.trim() || '';
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '';
const isSupabaseEnabled = Boolean(supabaseUrl && supabaseServiceKey);

const supabase: SupabaseClient | null = isSupabaseEnabled
  ? createClient(supabaseUrl, supabaseServiceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
  : null;

function getSupabaseKeyRole(): 'service_role' | 'anon' | 'secret_key' | 'unknown' | 'missing' {
  if (!supabaseServiceKey) return 'missing';
  if (supabaseServiceKey.startsWith('sb_secret_')) return 'secret_key';
  const parts = supabaseServiceKey.split('.');
  if (parts.length === 3) {
    try {
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as { role?: string };
      if (payload.role === 'service_role') return 'service_role';
      if (payload.role === 'anon') return 'anon';
    } catch {
      // ignore malformed token
    }
  }
  return 'unknown';
}

const REQUIRED_SUPABASE_TABLES = [
  'platform_config',
  'platform_companies',
  'subscription_payments',
  'products',
  'sales',
  'purchases',
  'expenses',
  'stock_movements',
  'business_settings',
] as const;

const MULTI_TENANT_TABLES = new Set([
  'products',
  'sales',
  'purchases',
  'expenses',
  'stock_movements',
  'business_settings',
]);

let supabaseRealtimeStatus: string = isSupabaseEnabled ? 'INITIALIZING' : 'DISABLED';
let lastDbWriteError: string | null = null;
let lastDbWriteAt: string | null = null;

async function diagnoseSupabase(options?: { runWriteProbe?: boolean }) {
  const keyRole = getSupabaseKeyRole();
  if (!supabase) {
    return {
      configured: false,
      keyRole,
      realtimeStatus: 'DISABLED',
      allReady: false,
      lastWriteError: lastDbWriteError || platformStore.lastWriteError,
      lastWriteAt: lastDbWriteAt || platformStore.lastWriteAt,
      writeProbeOk: null as boolean | null,
      writeProbeError: null as string | null,
      tables: [] as Array<{
        table: string;
        ok: boolean;
        count: number | null;
        hasCompanyId: boolean | null;
        missingColumns: string[];
        errorCode: string | null;
        issue: string | null;
      }>,
    };
  }

  const extraColumnChecks: Record<string, string[]> = {
    platform_companies: ['login_email', 'password_hash'],
    business_settings: ['show_rwanda_inflation', 'theme_mode', 'pin_hash'],
  };

  const tables = await Promise.all(
    REQUIRED_SUPABASE_TABLES.map(async (table) => {
      try {
        const res = await supabase.from(table).select('*', { count: 'exact', head: true });
        if (res.error) {
          const code = String((res.error as { code?: string }).code || '');
          const msg = String(res.error.message || '');
          let issue = 'query_error';
          if (code === '42P01' || code === 'PGRST205' || msg.includes('Could not find the table')) {
            issue = 'table_missing';
          } else if (code === '42501' || msg.toLowerCase().includes('permission denied')) {
            issue = 'rls_denied';
          }
          return {
            table,
            ok: false,
            count: null,
            hasCompanyId: null,
            missingColumns: [] as string[],
            errorCode: code || 'ERR',
            issue,
          };
        }

        let hasCompanyId: boolean | null = null;
        if (MULTI_TENANT_TABLES.has(table)) {
          const colCheck = await supabase.from(table).select('company_id').limit(1);
          if (colCheck.error) {
            hasCompanyId = false;
            return {
              table,
              ok: false,
              count: res.count ?? 0,
              hasCompanyId: false,
              missingColumns: ['company_id'],
              errorCode: String((colCheck.error as { code?: string }).code || 'COL'),
              issue: 'missing_company_id',
            };
          }
          hasCompanyId = true;
        }

        const missingColumns: string[] = [];
        const extras = extraColumnChecks[table] || [];
        for (const col of extras) {
          const cRes = await supabase.from(table).select(col).limit(1);
          if (cRes.error) missingColumns.push(col);
        }

        return {
          table,
          ok: missingColumns.length === 0,
          count: res.count ?? 0,
          hasCompanyId,
          missingColumns,
          errorCode: missingColumns.length > 0 ? 'COL' : null,
          issue: missingColumns.length > 0 ? 'missing_columns' : null,
        };
      } catch {
        return {
          table,
          ok: false,
          count: null,
          hasCompanyId: null,
          missingColumns: [] as string[],
          errorCode: 'NET',
          issue: 'connection_error',
        };
      }
    })
  );

  let writeProbeOk: boolean | null = null;
  let writeProbeError: string | null = null;
  if (options?.runWriteProbe) {
    const probeId = `__probe_${Date.now().toString(36)}`;
    try {
      const { error: upErr } = await supabase.from('products').upsert(
        {
          id: probeId,
          company_id: '__probe__',
          name: 'Health Probe',
          category: 'Probe',
          purchase_price: 0,
          selling_price: 0,
          quantity: 1,
          min_stock_level: 0,
          supplier: 'Probe',
          date_added: new Date().toISOString().slice(0, 10),
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'id' }
      );
      if (upErr) throw upErr;
      const { data: readBack, error: rdErr } = await supabase
        .from('products')
        .select('id')
        .eq('id', probeId)
        .maybeSingle();
      if (rdErr) throw rdErr;
      writeProbeOk = Boolean(readBack?.id === probeId);
      if (!writeProbeOk) {
        writeProbeError = 'Write probe row was not visible on immediate read-back.';
      }
    } catch (err) {
      writeProbeOk = false;
      writeProbeError =
        err && typeof err === 'object' && 'message' in err
          ? String((err as { message?: string }).message)
          : String(err);
    } finally {
      await supabase.from('products').delete().eq('id', probeId);
    }
  }

  return {
    configured: true,
    keyRole,
    realtimeStatus: supabaseRealtimeStatus,
    allReady: tables.every((t) => t.ok) && writeProbeOk !== false,
    lastWriteError: lastDbWriteError || platformStore.lastWriteError,
    lastWriteAt: lastDbWriteAt || platformStore.lastWriteAt,
    writeProbeOk,
    writeProbeError,
    tables,
  };
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function readLocalFileJson<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf-8');
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeLocalFileJson(filePath: string, value: unknown): void {
  ensureDataDir();
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(value, null, 2), 'utf-8');
  fs.renameSync(tmpPath, filePath);
}

// ---------- PIN Security (scrypt + timingSafeEqual + rate limiting) ----------
function isValidPinFormat(pin: string): boolean {
  return /^\d{4,8}$/.test(pin);
}

function hashPin(pin: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(pin, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPinHash(pin: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const actualBuf = crypto.scryptSync(pin, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function constantTimeStringMatch(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

async function getStoredPinHash(): Promise<string | null> {
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('business_settings')
        .select('pin_hash')
        .eq('id', 'default')
        .maybeSingle();
      if (!error && data && typeof data.pin_hash === 'string' && data.pin_hash) {
        return data.pin_hash;
      }
    } catch (err) {
      console.error('Supabase pin_hash lookup failed:', err);
    }
  }
  const authDoc = readLocalFileJson<{ pinHash?: string }>(AUTH_FILE, {});
  return typeof authDoc.pinHash === 'string' && authDoc.pinHash ? authDoc.pinHash : null;
}

async function saveStoredPinHash(pinHash: string): Promise<void> {
  writeLocalFileJson(AUTH_FILE, { pinHash, updatedAt: new Date().toISOString() });
  if (supabase) {
    const { error } = await supabase.from('business_settings').upsert(
      {
        id: 'default',
        pin_hash: pinHash,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' }
    );
    if (error) {
      console.error('Failed to persist pin_hash to Supabase:', error);
    }
  }
}

// Brute-force protection per IP
const failedAttempts = new Map<string, { count: number; lockedUntil: number }>();

function checkRateLimit(ip: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const entry = failedAttempts.get(ip);
  if (!entry) return { allowed: true, retryAfterSec: 0 };
  if (entry.lockedUntil > now) {
    return { allowed: false, retryAfterSec: Math.ceil((entry.lockedUntil - now) / 1000) };
  }
  if (entry.count >= 5) {
    failedAttempts.delete(ip);
  }
  return { allowed: true, retryAfterSec: 0 };
}

function recordFailedAttempt(ip: string): void {
  const now = Date.now();
  const prev = failedAttempts.get(ip);
  const count = (prev && prev.lockedUntil <= now ? prev.count : prev ? prev.count : 0) + 1;
  if (count >= 5) {
    failedAttempts.set(ip, { count, lockedUntil: now + 30_000 });
  } else {
    failedAttempts.set(ip, { count, lockedUntil: 0 });
  }
}

function clearFailedAttempts(ip: string): void {
  failedAttempts.delete(ip);
}

// ---------- HMAC Bearer Session Tokens (Multi-Tenant Scoped) ----------
interface SessionClaims {
  companyId: string;
  companyName: string;
  email?: string;
  authMethod: 'company' | 'pin';
  exp: number;
}

interface AuthedRequest extends Request {
  session?: SessionClaims;
}

function getReqCompanyId(req: Request): string {
  return (req as AuthedRequest).session?.companyId || DEFAULT_ACTIVE_COMPANY_ID;
}

function sanitizeCompanyIdParam(raw: string): string {
  const clean = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '');
  return clean || DEFAULT_ACTIVE_COMPANY_ID;
}

function isValidEmailFormat(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && email.length <= 120;
}

function signSessionToken(claims?: {
  companyId?: string;
  companyName?: string;
  email?: string;
  authMethod?: 'company' | 'pin';
}): string {
  const payload = JSON.stringify({
    companyId: sanitizeCompanyIdParam(claims?.companyId || DEFAULT_ACTIVE_COMPANY_ID),
    companyName: (claims?.companyName || 'Rafotech').slice(0, 80),
    email: claims?.email ? claims.email.toLowerCase().slice(0, 120) : undefined,
    authMethod: claims?.authMethod === 'company' ? 'company' : 'pin',
    jti: crypto.randomBytes(12).toString('hex'),
    iat: Date.now(),
    exp: Date.now() + 24 * 60 * 60 * 1000,
  });
  const encoded = Buffer.from(payload, 'utf-8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token: string): SessionClaims | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const decoded = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as Partial<SessionClaims>;
    if (typeof decoded.exp !== 'number' || decoded.exp <= Date.now()) return null;
    return {
      companyId: sanitizeCompanyIdParam(decoded.companyId || DEFAULT_ACTIVE_COMPANY_ID),
      companyName: typeof decoded.companyName === 'string' ? decoded.companyName : 'Rafotech',
      email: typeof decoded.email === 'string' ? decoded.email : undefined,
      authMethod: decoded.authMethod === 'company' ? 'company' : 'pin',
      exp: decoded.exp,
    };
  } catch {
    return null;
  }
}

function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const claims = verifySessionToken(token);
  if (!claims) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }
  (req as AuthedRequest).session = claims;
  next();
}

// ---------- Admin Session Auth (email + scrypt password + HMAC admin token, strictly in memory on client) ----------
function getStoredAdminPasswordHash(): string | null {
  const authDoc = readLocalFileJson<{ adminPasswordHash?: string }>(AUTH_FILE, {});
  return typeof authDoc.adminPasswordHash === 'string' && authDoc.adminPasswordHash
    ? authDoc.adminPasswordHash
    : null;
}

function getStoredAdminEmail(): string | null {
  const authDoc = readLocalFileJson<{ adminEmail?: string }>(AUTH_FILE, {});
  return typeof authDoc.adminEmail === 'string' && authDoc.adminEmail.trim()
    ? authDoc.adminEmail.trim().toLowerCase()
    : null;
}

function getExpectedAdminEmail(): string {
  const envEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase() || '';
  return envEmail || getStoredAdminEmail() || '';
}

function saveStoredAdminPasswordHash(hash: string): void {
  const existing = readLocalFileJson<Record<string, unknown>>(AUTH_FILE, {});
  writeLocalFileJson(AUTH_FILE, {
    ...existing,
    adminPasswordHash: hash,
    adminUpdatedAt: new Date().toISOString(),
  });
}

function saveStoredAdminEmail(email: string): void {
  const existing = readLocalFileJson<Record<string, unknown>>(AUTH_FILE, {});
  writeLocalFileJson(AUTH_FILE, {
    ...existing,
    adminEmail: email.trim().toLowerCase(),
    adminEmailUpdatedAt: new Date().toISOString(),
  });
}

function signAdminToken(): string {
  const payload = JSON.stringify({
    role: 'admin',
    jti: crypto.randomBytes(12).toString('hex'),
    iat: Date.now(),
    exp: Date.now() + 12 * 60 * 60 * 1000,
  });
  const encoded = Buffer.from(payload, 'utf-8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(`admin:${encoded}`)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyAdminToken(token: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return false;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(`admin:${encoded}`)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return false;
  }
  try {
    const decoded = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as {
      role?: string;
      exp?: number;
    };
    return decoded.role === 'admin' && typeof decoded.exp === 'number' && decoded.exp > Date.now();
  } catch {
    return false;
  }
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const rawToken = req.headers['x-admin-token'];
  const token = typeof rawToken === 'string' ? rawToken.trim() : '';
  if (!token || !verifyAdminToken(token)) {
    res.status(403).json({ error: 'Admin access required. Please sign in to Admin Console.' });
    return;
  }
  next();
}

const platformStore = new PlatformStore(DATA_DIR, supabase);

// ---------- Multi-Tenant Business Data Store (Supabase + Local JSON mirror) ----------
const TENANTS_DIR = path.resolve(DATA_DIR, 'tenants');

interface SyncMeta {
  version: number;
  updatedAt: string;
  stateHash: string;
  tombstones: DeletedTombstones;
}

const VALID_SYNC_COLLECTIONS = new Set<SyncCollection>([
  'products',
  'sales',
  'purchases',
  'expenses',
  'stockMovements',
]);

function createEmptyDataForCompany(companyId: string, fallbackName?: string, currency = 'RWF'): BusinessData {
  if (companyId === DEFAULT_ACTIVE_COMPANY_ID) {
    return createEmptyData();
  }
  return {
    products: [],
    sales: [],
    purchases: [],
    expenses: [],
    stockMovements: [],
    settings: {
      ...DEFAULT_SETTINGS,
      businessName: (fallbackName || 'My Company').trim() || 'My Company',
      currency: (currency || 'RWF').trim().toUpperCase() || 'RWF',
    },
  };
}

function getTenantFiles(companyId: string): { dataFile: string; metaFile: string; dir: string } {
  const safeId = sanitizeCompanyIdParam(companyId);
  if (safeId === DEFAULT_ACTIVE_COMPANY_ID) {
    return { dataFile: DATA_FILE, metaFile: SYNC_META_FILE, dir: DATA_DIR };
  }
  const dir = path.resolve(TENANTS_DIR, safeId);
  if (!dir.startsWith(TENANTS_DIR + path.sep)) {
    throw new Error('Invalid company storage path.');
  }
  return {
    dataFile: path.resolve(dir, 'business-data.json'),
    metaFile: path.resolve(dir, 'sync-meta.json'),
    dir,
  };
}

function toDbId(companyId: string, rawId: string): string {
  const safeId = sanitizeCompanyIdParam(companyId);
  if (safeId === DEFAULT_ACTIVE_COMPANY_ID) return rawId;
  const prefix = `${safeId}::`;
  return rawId.startsWith(prefix) ? rawId : `${prefix}${rawId}`;
}

function fromDbId(companyId: string, dbId: string): string {
  const safeId = sanitizeCompanyIdParam(companyId);
  if (safeId === DEFAULT_ACTIVE_COMPANY_ID) return dbId;
  const prefix = `${safeId}::`;
  return dbId.startsWith(prefix) ? dbId.slice(prefix.length) : dbId;
}

function getSettingsRowId(companyId: string): string {
  const safeId = sanitizeCompanyIdParam(companyId);
  return safeId === DEFAULT_ACTIVE_COMPANY_ID ? 'default' : safeId;
}

function computeStateHash(data: BusinessData): string {
  const canonical = JSON.stringify({
    products: data.products,
    sales: data.sales,
    purchases: data.purchases,
    expenses: data.expenses,
    stockMovements: data.stockMovements,
    settings: data.settings,
  });
  return crypto.createHash('sha256').update(canonical).digest('hex').slice(0, 24);
}

function pruneTombstones(map: DeletedTombstones): DeletedTombstones {
  const entries = Object.entries(map).filter(
    ([k, v]) => typeof k === 'string' && typeof v === 'number' && Number.isFinite(v)
  );
  if (entries.length <= 1000) {
    return Object.fromEntries(entries);
  }
  entries.sort((a, b) => b[1] - a[1]);
  return Object.fromEntries(entries.slice(0, 1000));
}

const tenantMetaCache = new Map<string, SyncMeta>();

function getTenantMeta(companyId: string): SyncMeta {
  const safeId = sanitizeCompanyIdParam(companyId);
  const cached = tenantMetaCache.get(safeId);
  if (cached) return cached;

  const files = getTenantFiles(safeId);
  const raw = readLocalFileJson<Partial<SyncMeta>>(files.metaFile, {});
  const dataFallback = readLocalFileJson<BusinessData>(
    files.dataFile,
    createEmptyDataForCompany(safeId)
  );
  const meta: SyncMeta = {
    version: typeof raw.version === 'number' && raw.version >= 1 ? raw.version : 1,
    updatedAt:
      typeof raw.updatedAt === 'string' && raw.updatedAt
        ? raw.updatedAt
        : new Date().toISOString(),
    stateHash:
      typeof raw.stateHash === 'string' && raw.stateHash
        ? raw.stateHash
        : computeStateHash(dataFallback),
    tombstones:
      raw.tombstones && typeof raw.tombstones === 'object'
        ? pruneTombstones(raw.tombstones)
        : {},
  };
  tenantMetaCache.set(safeId, meta);
  return meta;
}

function persistTenantMeta(
  companyId: string,
  meta: { version: number; updatedAt: string; stateHash: string; tombstones?: DeletedTombstones }
): SyncMeta {
  const safeId = sanitizeCompanyIdParam(companyId);
  const prev = getTenantMeta(safeId);
  const next: SyncMeta = {
    version: meta.version,
    updatedAt: meta.updatedAt,
    stateHash: meta.stateHash,
    tombstones: meta.tombstones ? pruneTombstones(meta.tombstones) : prev.tombstones,
  };
  tenantMetaCache.set(safeId, next);
  const files = getTenantFiles(safeId);
  writeLocalFileJson(files.metaFile, next);
  return next;
}

function validatePendingOps(rawOps: unknown): PendingMutationOp[] {
  if (!Array.isArray(rawOps)) return [];
  const clean: PendingMutationOp[] = [];
  for (const item of rawOps.slice(0, 1000)) {
    if (!item || typeof item !== 'object') continue;
    const op = item as Record<string, unknown>;
    const timestamp =
      typeof op.timestamp === 'number' && Number.isFinite(op.timestamp)
        ? op.timestamp
        : Date.now();
    if (op.kind === 'replace-all') {
      clean.push({ kind: 'replace-all', timestamp });
    } else if (op.kind === 'settings' && op.fields && typeof op.fields === 'object') {
      clean.push({
        kind: 'settings',
        fields: op.fields as Partial<BusinessSettings>,
        timestamp,
      });
    } else if (
      (op.kind === 'upsert' || op.kind === 'delete') &&
      typeof op.collection === 'string' &&
      VALID_SYNC_COLLECTIONS.has(op.collection as SyncCollection) &&
      typeof op.id === 'string' &&
      op.id.length > 0 &&
      op.id.length <= 120
    ) {
      clean.push({
        kind: op.kind,
        collection: op.collection as SyncCollection,
        id: op.id,
        timestamp,
      });
    }
  }
  return clean;
}

const tenantWriteQueues = new Map<string, Promise<void>>();
function enqueueTenantWrite<T>(companyId: string, task: () => Promise<T>): Promise<T> {
  const safeId = sanitizeCompanyIdParam(companyId);
  const prev = tenantWriteQueues.get(safeId) || Promise.resolve();
  const next = prev.then(task, task);
  tenantWriteQueues.set(
    safeId,
    next.then(
      () => undefined,
      () => undefined
    )
  );
  return next;
}

async function syncRowsInTableForCompany(
  companyId: string,
  table: string,
  rows: Record<string, unknown>[],
  incomingDbIds: string[]
): Promise<void> {
  if (!supabase) return;
  const safeId = sanitizeCompanyIdParam(companyId);
  if (rows.length > 0) {
    const { error: upsertErr } = await supabase.from(table).upsert(rows, { onConflict: 'id' });
    if (upsertErr) throw upsertErr;
  }
  const { data: existingRows, error: listErr } = await supabase
    .from(table)
    .select('id')
    .eq('company_id', safeId);
  if (listErr) throw listErr;
  const keepSet = new Set(incomingDbIds);
  const toDelete = (existingRows || [])
    .map((r: { id: string }) => r.id)
    .filter((id: string) => !keepSet.has(id));
  if (toDelete.length > 0) {
    const { error: delErr } = await supabase
      .from(table)
      .delete()
      .eq('company_id', safeId)
      .in('id', toDelete);
    if (delErr) throw delErr;
  }
}

async function deleteTenantData(companyId: string): Promise<void> {
  const safeId = sanitizeCompanyIdParam(companyId);
  if (safeId === DEFAULT_ACTIVE_COMPANY_ID) return;
  tenantMetaCache.delete(safeId);
  tenantWriteQueues.delete(safeId);

  if (supabase) {
    await Promise.allSettled([
      supabase.from('products').delete().eq('company_id', safeId),
      supabase.from('sales').delete().eq('company_id', safeId),
      supabase.from('purchases').delete().eq('company_id', safeId),
      supabase.from('expenses').delete().eq('company_id', safeId),
      supabase.from('stock_movements').delete().eq('company_id', safeId),
      supabase.from('business_settings').delete().eq('company_id', safeId),
    ]);
  }

  try {
    const { dir } = getTenantFiles(safeId);
    if (dir.startsWith(TENANTS_DIR + path.sep) && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  } catch (err) {
    console.error('Failed to remove local tenant directory:', err);
  }
}

async function loadAuthoritativeData(
  companyId = DEFAULT_ACTIVE_COMPANY_ID,
  fallbackName?: string
): Promise<BusinessData> {
  const safeId = sanitizeCompanyIdParam(companyId);
  const files = getTenantFiles(safeId);
  const emptySeed = createEmptyDataForCompany(safeId, fallbackName);

  if (supabase) {
    try {
      const settingsRowId = getSettingsRowId(safeId);
      const [prodRes, saleRes, purRes, expRes, movRes, setRes] = await Promise.all([
        supabase
          .from('products')
          .select('*')
          .eq('company_id', safeId)
          .order('date_added', { ascending: false }),
        supabase
          .from('sales')
          .select('*')
          .eq('company_id', safeId)
          .order('date_time', { ascending: false }),
        supabase
          .from('purchases')
          .select('*')
          .eq('company_id', safeId)
          .order('date', { ascending: false }),
        supabase
          .from('expenses')
          .select('*')
          .eq('company_id', safeId)
          .order('date', { ascending: false }),
        supabase
          .from('stock_movements')
          .select('*')
          .eq('company_id', safeId)
          .order('date', { ascending: false }),
        supabase.from('business_settings').select('*').eq('id', settingsRowId).maybeSingle(),
      ]);

      if (prodRes.error) throw prodRes.error;
      if (saleRes.error) throw saleRes.error;
      if (purRes.error) throw purRes.error;
      if (expRes.error) throw expRes.error;
      if (movRes.error) throw movRes.error;
      if (setRes.error) throw setRes.error;

      const products: Product[] = (prodRes.data || []).map((r) => ({
        id: fromDbId(safeId, String(r.id)),
        name: String(r.name),
        category: String(r.category || 'General'),
        purchasePrice: Number(r.purchase_price || 0),
        sellingPrice: Number(r.selling_price || 0),
        quantity: Number(r.quantity || 0),
        minStockLevel: Number(r.min_stock_level || 0),
        supplier: String(r.supplier || 'Unspecified'),
        dateAdded: String(r.date_added),
      }));

      const sales: Sale[] = (saleRes.data || []).map((r) => ({
        id: fromDbId(safeId, String(r.id)),
        dateTime: String(r.date_time),
        productId: fromDbId(safeId, String(r.product_id)),
        productName: String(r.product_name),
        quantity: Number(r.quantity || 0),
        sellingPrice: Number(r.selling_price || 0),
        totalSales: Number(r.total_sales || 0),
        costPrice: Number(r.cost_price || 0),
        totalCogs: Number(r.total_cogs || 0),
        grossProfit: Number(r.gross_profit || 0),
        paymentMethod: r.payment_method as Sale['paymentMethod'],
        customerName: r.customer_name ? String(r.customer_name) : undefined,
        notes: r.notes ? String(r.notes) : undefined,
      }));

      const purchases: Purchase[] = (purRes.data || []).map((r) => ({
        id: fromDbId(safeId, String(r.id)),
        date: String(r.date),
        supplier: String(r.supplier),
        productId: fromDbId(safeId, String(r.product_id)),
        productName: String(r.product_name),
        quantity: Number(r.quantity || 0),
        unitPrice: Number(r.unit_price || 0),
        totalAmount: Number(r.total_amount || 0),
        paymentMethod: r.payment_method as Purchase['paymentMethod'],
        notes: r.notes ? String(r.notes) : undefined,
      }));

      const expenses: Expense[] = (expRes.data || []).map((r) => ({
        id: fromDbId(safeId, String(r.id)),
        date: String(r.date),
        category: r.category as Expense['category'],
        description: String(r.description),
        amount: Number(r.amount || 0),
        paymentMethod: r.payment_method as Expense['paymentMethod'],
        notes: r.notes ? String(r.notes) : undefined,
      }));

      const stockMovements: StockMovement[] = (movRes.data || []).map((r) => ({
        id: fromDbId(safeId, String(r.id)),
        date: String(r.date),
        productId: fromDbId(safeId, String(r.product_id)),
        productName: String(r.product_name),
        type: r.type as StockMovement['type'],
        quantityChange: Number(r.quantity_change || 0),
        unitCost: Number(r.unit_cost || 0),
        totalValueChange: Number(r.total_value_change || 0),
        balanceAfter: Number(r.balance_after || 0),
        referenceId: fromDbId(safeId, String(r.reference_id)),
        notes: r.notes ? String(r.notes) : undefined,
      }));

      const localMirror = readLocalFileJson<BusinessData>(files.dataFile, emptySeed);
      const sRow = setRes.data;
      const defaultName =
        safeId === DEFAULT_ACTIVE_COMPANY_ID
          ? DEFAULT_SETTINGS.businessName
          : fallbackName || localMirror.settings?.businessName || 'My Company';
      const loadedName = sRow ? String(sRow.business_name || defaultName) : defaultName;

      const settings: BusinessSettings = sRow
        ? {
            businessName:
              safeId === DEFAULT_ACTIVE_COMPANY_ID && loadedName === 'Daily Business Manager'
                ? 'Rafotech'
                : loadedName,
            logoDataUrl: typeof sRow.logo_data_url === 'string' ? sRow.logo_data_url : null,
            currency: String(sRow.currency || DEFAULT_SETTINGS.currency),
            dateFormat:
              sRow.date_format === 'DD/MM/YYYY' ||
              sRow.date_format === 'MMM D, YYYY' ||
              sRow.date_format === 'YYYY-MM-DD'
                ? sRow.date_format
                : DEFAULT_SETTINGS.dateFormat,
            showRwandaInflation:
              typeof sRow.show_rwanda_inflation === 'boolean'
                ? sRow.show_rwanda_inflation
                : typeof localMirror.settings?.showRwandaInflation === 'boolean'
                ? localMirror.settings.showRwandaInflation
                : true,
            themeMode:
              sRow.theme_mode === 'dark' || sRow.theme_mode === 'light'
                ? sRow.theme_mode
                : localMirror.settings?.themeMode === 'dark'
                ? 'dark'
                : 'light',
          }
        : { ...emptySeed.settings, ...localMirror.settings };

      const hydrated: BusinessData = {
        products,
        sales,
        purchases,
        expenses,
        stockMovements,
        settings,
      };
      writeLocalFileJson(files.dataFile, hydrated);
      const meta = getTenantMeta(safeId);
      const hydratedHash = computeStateHash(hydrated);
      if (hydratedHash !== meta.stateHash) {
        persistTenantMeta(safeId, {
          version: meta.version + 1,
          updatedAt: new Date().toISOString(),
          stateHash: hydratedHash,
        });
      }
      return hydrated;
    } catch (err) {
      console.error(`Supabase read failed for ${safeId}, falling back to local mirror:`, err);
    }
  }

  const fallback = readLocalFileJson<BusinessData>(files.dataFile, emptySeed);
  return fallback;
}

let loggedMissingCompanyIdNotice = false;

function isMissingCompanyIdColumnError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const msg = String((err as { message?: string }).message || '');
  const code = String((err as { code?: string }).code || '');
  return (
    (msg.includes('company_id') && (code === '42703' || code === 'PGRST204' || msg.includes('column'))) ||
    msg.includes('Could not find the') && msg.includes('company_id')
  );
}

function toSafeNum(val: unknown): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
}

function toSafeInt(val: unknown): number {
  return Math.round(toSafeNum(val));
}

async function saveAuthoritativeData(
  companyId: string,
  nextData: BusinessData
): Promise<void> {
  const safeId = sanitizeCompanyIdParam(companyId);
  const files = getTenantFiles(safeId);
  writeLocalFileJson(files.dataFile, nextData);

  if (supabase) {
    const nowIso = new Date().toISOString();
    const todayIso = nowIso.slice(0, 10);
    const settingsRowId = getSettingsRowId(safeId);
    const prodDbIds = nextData.products.map((p) => toDbId(safeId, p.id));
    const saleDbIds = nextData.sales.map((s) => toDbId(safeId, s.id));
    const purDbIds = nextData.purchases.map((p) => toDbId(safeId, p.id));
    const expDbIds = nextData.expenses.map((e) => toDbId(safeId, e.id));
    const movDbIds = nextData.stockMovements.map((m) => toDbId(safeId, m.id));

    try {
      await Promise.all([
        syncRowsInTableForCompany(
          safeId,
          'products',
          nextData.products.map((p) => ({
            id: toDbId(safeId, p.id),
            company_id: safeId,
            name: String(p.name || 'Unnamed Product'),
            category: String(p.category || 'General'),
            purchase_price: toSafeNum(p.purchasePrice),
            selling_price: toSafeNum(p.sellingPrice),
            quantity: toSafeInt(p.quantity),
            min_stock_level: toSafeInt(p.minStockLevel),
            supplier: String(p.supplier || 'Unspecified'),
            date_added: String(p.dateAdded || todayIso),
            updated_at: nowIso,
          })),
          prodDbIds
        ),
        syncRowsInTableForCompany(
          safeId,
          'sales',
          nextData.sales.map((s) => ({
            id: toDbId(safeId, s.id),
            company_id: safeId,
            date_time: String(s.dateTime || nowIso),
            product_id: toDbId(safeId, s.productId),
            product_name: String(s.productName || 'Unnamed Product'),
            quantity: toSafeInt(s.quantity),
            selling_price: toSafeNum(s.sellingPrice),
            total_sales: toSafeNum(s.totalSales),
            cost_price: toSafeNum(s.costPrice),
            total_cogs: toSafeNum(s.totalCogs),
            gross_profit: toSafeNum(s.grossProfit),
            payment_method: String(s.paymentMethod || 'Cash'),
            customer_name: s.customerName || null,
            notes: s.notes || null,
            updated_at: nowIso,
          })),
          saleDbIds
        ),
        syncRowsInTableForCompany(
          safeId,
          'purchases',
          nextData.purchases.map((p) => ({
            id: toDbId(safeId, p.id),
            company_id: safeId,
            date: String(p.date || todayIso),
            supplier: String(p.supplier || 'Unspecified'),
            product_id: toDbId(safeId, p.productId),
            product_name: String(p.productName || 'Unnamed Product'),
            quantity: toSafeInt(p.quantity),
            unit_price: toSafeNum(p.unitPrice),
            total_amount: toSafeNum(p.totalAmount),
            payment_method: String(p.paymentMethod || 'Cash'),
            notes: p.notes || null,
            updated_at: nowIso,
          })),
          purDbIds
        ),
        syncRowsInTableForCompany(
          safeId,
          'expenses',
          nextData.expenses.map((e) => ({
            id: toDbId(safeId, e.id),
            company_id: safeId,
            date: String(e.date || todayIso),
            category: String(e.category || 'Other'),
            description: String(e.description || ''),
            amount: toSafeNum(e.amount),
            payment_method: String(e.paymentMethod || 'Cash'),
            notes: e.notes || null,
            updated_at: nowIso,
          })),
          expDbIds
        ),
        syncRowsInTableForCompany(
          safeId,
          'stock_movements',
          nextData.stockMovements.map((m) => ({
            id: toDbId(safeId, m.id),
            company_id: safeId,
            date: String(m.date || todayIso),
            product_id: toDbId(safeId, m.productId),
            product_name: String(m.productName || 'Unnamed Product'),
            type: String(m.type || 'Adjustment'),
            quantity_change: toSafeInt(m.quantityChange),
            unit_cost: toSafeNum(m.unitCost),
            total_value_change: toSafeNum(m.totalValueChange),
            balance_after: toSafeInt(m.balanceAfter),
            reference_id: toDbId(safeId, m.referenceId || m.id),
            notes: m.notes || null,
            updated_at: nowIso,
          })),
          movDbIds
        ),
        (async () => {
          const baseRow = {
            id: settingsRowId,
            company_id: safeId,
            business_name: nextData.settings.businessName,
            logo_data_url: nextData.settings.logoDataUrl,
            currency: nextData.settings.currency,
            date_format: nextData.settings.dateFormat,
            updated_at: nowIso,
          };
          const extendedRes = await supabase.from('business_settings').upsert(
            {
              ...baseRow,
              show_rwanda_inflation: nextData.settings.showRwandaInflation !== false,
              theme_mode: nextData.settings.themeMode === 'dark' ? 'dark' : 'light',
            },
            { onConflict: 'id' }
          );
          if (extendedRes.error) {
            if (isMissingCompanyIdColumnError(extendedRes.error)) {
              throw extendedRes.error;
            }
            const retry = await supabase.from('business_settings').upsert(baseRow, { onConflict: 'id' });
            if (retry.error) throw retry.error;
          }
        })(),
      ]);
      lastDbWriteError = null;
      lastDbWriteAt = nowIso;
    } catch (err) {
      const errMsg =
        err && typeof err === 'object' && 'message' in err
          ? String((err as { message?: string }).message || 'Unknown Supabase write error')
          : String(err);
      lastDbWriteError = errMsg;
      if (isMissingCompanyIdColumnError(err)) {
        if (!loggedMissingCompanyIdNotice) {
          loggedMissingCompanyIdNotice = true;
          console.warn(
            'Supabase tables are missing the multi-tenant company_id column. Run /supabase/schema.sql in Supabase SQL Editor to enable full multi-tenant cloud sync.'
          );
        }
        return;
      }
      console.error(`Supabase write failed for company "${safeId}":`, err);
      throw err;
    }
  }
}

function validateBusinessData(body: unknown): BusinessData | null {
  if (!body || typeof body !== 'object') return null;
  const candidate = body as Partial<BusinessData>;
  if (
    !Array.isArray(candidate.products) ||
    !Array.isArray(candidate.sales) ||
    !Array.isArray(candidate.purchases) ||
    !Array.isArray(candidate.expenses) ||
    !Array.isArray(candidate.stockMovements) ||
    !candidate.settings ||
    typeof candidate.settings !== 'object'
  ) {
    return null;
  }
  return {
    products: candidate.products,
    sales: candidate.sales,
    purchases: candidate.purchases,
    expenses: candidate.expenses,
    stockMovements: candidate.stockMovements,
    settings: {
      businessName:
        String(candidate.settings.businessName || DEFAULT_SETTINGS.businessName) ===
        'Daily Business Manager'
          ? 'Rafotech'
          : String(candidate.settings.businessName || DEFAULT_SETTINGS.businessName),
      logoDataUrl:
        typeof candidate.settings.logoDataUrl === 'string'
          ? candidate.settings.logoDataUrl
          : null,
      currency: String(candidate.settings.currency || DEFAULT_SETTINGS.currency),
      dateFormat:
        candidate.settings.dateFormat === 'DD/MM/YYYY' ||
        candidate.settings.dateFormat === 'MMM D, YYYY' ||
        candidate.settings.dateFormat === 'YYYY-MM-DD'
          ? candidate.settings.dateFormat
          : DEFAULT_SETTINGS.dateFormat,
      showRwandaInflation:
        typeof candidate.settings.showRwandaInflation === 'boolean'
          ? candidate.settings.showRwandaInflation
          : true,
      themeMode:
        candidate.settings.themeMode === 'dark' || candidate.settings.themeMode === 'light'
          ? candidate.settings.themeMode
          : 'light',
    },
  };
}

// ---------- Express + HTTP + WebSocket Server ----------
async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '5mb' }));

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  interface AuthedSocket {
    ws: WebSocket;
    authenticated: boolean;
    companyId: string;
    companyName: string;
    isAdmin: boolean;
    clientId: string;
    isAlive: boolean;
  }

  const clients = new Set<AuthedSocket>();

  const APP_BUILD_ID = `atelier-${Date.now().toString(36)}`;

  function buildAppBranding(state: StoredPlatformState) {
    const systemName = state.config.systemName || 'Atelier Business Manager';
    const shortName = systemName.split(/\s+/)[0]?.slice(0, 12) || 'Atelier';
    return {
      appVersion: APP_BUILD_ID,
      systemName,
      shortName,
      logoUrl: '/atelier-icon-512.png',
      themeColor: '#090909',
      backgroundColor: '#070B0D',
      updatedAt: state.config.updatedAt || new Date().toISOString(),
    };
  }

  function buildAdminOverview(state: StoredPlatformState): AdminOverviewPayload {
    const envAdminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase() || '';
    return {
      state: sanitizePlatformState(state),
      analytics: computeAdminAnalytics(state),
      hasCloudDb: isSupabaseEnabled,
      syncProvider: isSupabaseEnabled ? 'supabase' : 'server-ws',
      serverTime: new Date().toISOString(),
      adminEmail: getExpectedAdminEmail(),
      envAdminEmailActive: Boolean(envAdminEmail),
    };
  }

  function broadcastPlatformUpdate(state: StoredPlatformState): void {
    const adminMsg = JSON.stringify({
      type: 'ADMIN_PLATFORM_UPDATED',
      overview: buildAdminOverview(state),
    });
    const brandingMsg = JSON.stringify({
      type: 'APP_BRANDING_UPDATED',
      branding: buildAppBranding(state),
    });
    for (const c of clients) {
      if (c.ws.readyState !== WebSocket.OPEN) continue;
      if (c.authenticated) {
        const subView = buildCompanySubscriptionView(state, c.companyId);
        c.ws.send(
          JSON.stringify({
            type: 'PLATFORM_SUBSCRIPTION_UPDATED',
            subscription: subView,
          })
        );
        c.ws.send(brandingMsg);
      }
      if (c.isAdmin) {
        c.ws.send(adminMsg);
        c.ws.send(brandingMsg);
      }
    }
  }

  function broadcastState(
    companyId: string,
    data: BusinessData,
    sourceClientId: string,
    stateHash: string
  ): void {
    const safeId = sanitizeCompanyIdParam(companyId);
    const meta = getTenantMeta(safeId);
    const payload = JSON.stringify({
      type: 'STATE_UPDATED',
      companyId: safeId,
      version: meta.version,
      updatedAt: meta.updatedAt,
      stateHash,
      sourceClientId,
      tombstones: meta.tombstones,
      data,
    });
    for (const client of clients) {
      if (
        client.authenticated &&
        client.companyId === safeId &&
        client.ws.readyState === WebSocket.OPEN
      ) {
        client.ws.send(payload);
      }
    }
  }

  function broadcastPresence(companyId?: string): void {
    if (companyId) {
      const safeId = sanitizeCompanyIdParam(companyId);
      let activeCount = 0;
      for (const c of clients) {
        if (c.authenticated && c.companyId === safeId && c.ws.readyState === WebSocket.OPEN) {
          activeCount++;
        }
      }
      const payload = JSON.stringify({ type: 'PRESENCE', connectedDevices: activeCount });
      for (const c of clients) {
        if (c.authenticated && c.companyId === safeId && c.ws.readyState === WebSocket.OPEN) {
          c.ws.send(payload);
        }
      }
      return;
    }

    const companyIds = new Set<string>();
    for (const c of clients) {
      if (c.authenticated && c.ws.readyState === WebSocket.OPEN) {
        companyIds.add(c.companyId);
      }
    }
    for (const cid of companyIds) {
      broadcastPresence(cid);
    }
  }

  function broadcastRwandaInflation(payload: unknown): void {
    const msg = JSON.stringify({
      type: 'RWANDA_INFLATION_SYNC',
      inflation: payload,
    });
    for (const c of clients) {
      if (c.authenticated && c.ws.readyState === WebSocket.OPEN) {
        c.ws.send(msg);
      }
    }
  }

  // Keep connections alive across Cloud Run & mobile proxies and prune stale sockets
  const heartbeatInterval = setInterval(() => {
    let pruned = false;
    for (const client of clients) {
      if (!client.isAlive) {
        clients.delete(client);
        client.ws.terminate();
        pruned = true;
        continue;
      }
      client.isAlive = false;
      if (client.ws.readyState === WebSocket.OPEN) {
        client.ws.ping();
      }
    }
    if (pruned) {
      broadcastPresence();
    }
  }, 25_000);

  // Real-time Rwanda inflation refresh loop (60s) when authenticated devices are connected
  const inflationBroadcastInterval = setInterval(async () => {
    let hasActiveClient = false;
    for (const c of clients) {
      if (c.authenticated && c.ws.readyState === WebSocket.OPEN) {
        hasActiveClient = true;
        break;
      }
    }
    if (!hasActiveClient) return;
    try {
      const inflation = await getLiveRwandaInflation(true);
      broadcastRwandaInflation(inflation);
    } catch {
      // ignore transient upstream errors
    }
  }, 60_000);

  wss.on('close', () => {
    clearInterval(heartbeatInterval);
    clearInterval(inflationBroadcastInterval);
  });

  httpServer.on('upgrade', (request, socket, head) => {
    const reqUrl = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
    if (reqUrl.pathname === '/ws') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } else {
      socket.destroy();
    }
  });

  wss.on('connection', (ws) => {
    const client: AuthedSocket = {
      ws,
      authenticated: false,
      companyId: DEFAULT_ACTIVE_COMPANY_ID,
      companyName: 'Rafotech',
      isAdmin: false,
      clientId: '',
      isAlive: true,
    };
    clients.add(client);

    ws.on('pong', () => {
      client.isAlive = true;
    });

    const authTimeout = setTimeout(() => {
      if (!client.authenticated) {
        ws.close(4001, 'Authentication timeout');
      }
    }, 10_000);

    ws.on('message', async (raw) => {
      try {
        client.isAlive = true;
        const msg = JSON.parse(raw.toString()) as {
          type?: string;
          token?: string;
          clientId?: string;
        };
        if (msg.type === 'PING') {
          const meta = getTenantMeta(client.companyId);
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: 'PONG',
                version: meta.version,
                updatedAt: meta.updatedAt,
                stateHash: meta.stateHash,
              })
            );
          }
          return;
        }
        if (msg.type === 'REQUEST_SYNC' && client.authenticated) {
          try {
            const latest = await loadAuthoritativeData(client.companyId, client.companyName);
            const meta = getTenantMeta(client.companyId);
            const hash = computeStateHash(latest);
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(
                JSON.stringify({
                  type: 'STATE_SYNC',
                  companyId: client.companyId,
                  version: meta.version,
                  updatedAt: meta.updatedAt,
                  stateHash: hash,
                  tombstones: meta.tombstones,
                  data: latest,
                })
              );
            }
          } catch (syncErr) {
            console.error('REQUEST_SYNC failed:', syncErr);
          }
          return;
        }
        if (msg.type === 'ADMIN_AUTH' && typeof msg.token === 'string') {
          if (verifyAdminToken(msg.token)) {
            client.isAdmin = true;
            clearTimeout(authTimeout);
            try {
              const pState = await platformStore.load();
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(
                  JSON.stringify({
                    type: 'ADMIN_PLATFORM_UPDATED',
                    overview: buildAdminOverview(pState),
                  })
                );
                ws.send(
                  JSON.stringify({
                    type: 'APP_BRANDING_UPDATED',
                    branding: buildAppBranding(pState),
                  })
                );
              }
            } catch (err) {
              console.error('Initial admin WS sync failed:', err);
            }
          } else {
            client.isAdmin = false;
            if (!client.authenticated) {
              ws.close(1008, 'Unauthorized');
            }
          }
          return;
        }
        if (msg.type === 'ADMIN_LOGOUT') {
          client.isAdmin = false;
          if (!client.authenticated) {
            ws.close(1000, 'Admin signed out');
          }
          return;
        }
        if (msg.type === 'AUTH' && typeof msg.token === 'string') {
          const claims = verifySessionToken(msg.token);
          if (claims) {
            client.authenticated = true;
            client.companyId = claims.companyId;
            client.companyName = claims.companyName;
            client.clientId = typeof msg.clientId === 'string' ? msg.clientId : '';
            clearTimeout(authTimeout);
            const meta = getTenantMeta(claims.companyId);
            ws.send(
              JSON.stringify({
                type: 'AUTH_OK',
                companyId: claims.companyId,
                version: meta.version,
                stateHash: meta.stateHash,
                tombstones: meta.tombstones,
                appVersion: APP_BUILD_ID,
              })
            );
            broadcastPresence(claims.companyId);
            try {
              const [latest, inflation, pState] = await Promise.all([
                loadAuthoritativeData(claims.companyId, claims.companyName),
                getLiveRwandaInflation(false),
                platformStore.load(),
              ]);
              const updatedMeta = getTenantMeta(claims.companyId);
              const latestHash = computeStateHash(latest);
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(
                  JSON.stringify({
                    type: 'STATE_SYNC',
                    companyId: claims.companyId,
                    version: updatedMeta.version,
                    updatedAt: updatedMeta.updatedAt,
                    stateHash: latestHash,
                    tombstones: updatedMeta.tombstones,
                    data: latest,
                  })
                );
                ws.send(
                  JSON.stringify({
                    type: 'RWANDA_INFLATION_SYNC',
                    inflation,
                  })
                );
                ws.send(
                  JSON.stringify({
                    type: 'PLATFORM_SUBSCRIPTION_UPDATED',
                    subscription: buildCompanySubscriptionView(pState, claims.companyId),
                  })
                );
              }
            } catch (syncErr) {
              console.error('Initial WS state sync failed:', syncErr);
            }
          } else {
            ws.close(4003, 'Invalid session token');
          }
        }
      } catch {
        // ignore malformed websocket frames
      }
    });

    ws.on('close', () => {
      clearTimeout(authTimeout);
      clients.delete(client);
      if (client.authenticated) {
        broadcastPresence(client.companyId);
      }
    });
  });

  // Subscribe to Supabase Realtime Postgres changes so external Supabase updates also push to WebSocket clients
  if (supabase) {
    const realtimeDebounceByCompany = new Map<string, ReturnType<typeof setTimeout>>();
    const handleRemoteDbChange = (payload: {
      new?: Record<string, unknown>;
      old?: Record<string, unknown>;
    }) => {
      const rawCid =
        (typeof payload.new?.company_id === 'string' && payload.new.company_id) ||
        (typeof payload.old?.company_id === 'string' && payload.old.company_id) ||
        DEFAULT_ACTIVE_COMPANY_ID;
      const cid = sanitizeCompanyIdParam(rawCid);

      const prevTimer = realtimeDebounceByCompany.get(cid);
      if (prevTimer) clearTimeout(prevTimer);

      const timer = setTimeout(async () => {
        realtimeDebounceByCompany.delete(cid);
        try {
          const prevMeta = getTenantMeta(cid);
          const fresh = await loadAuthoritativeData(cid);
          const freshHash = computeStateHash(fresh);
          if (freshHash === prevMeta.stateHash) {
            return;
          }
          persistTenantMeta(cid, {
            version: prevMeta.version + 1,
            updatedAt: new Date().toISOString(),
            stateHash: freshHash,
          });
          broadcastState(cid, fresh, 'supabase-realtime', freshHash);
        } catch (err) {
          console.error(`Supabase realtime refresh error for ${cid}:`, err);
        }
      }, 250);
      realtimeDebounceByCompany.set(cid, timer);
    };

    let platformRealtimeDebounce: ReturnType<typeof setTimeout> | null = null;
    const handleRemotePlatformChange = () => {
      if (platformRealtimeDebounce) clearTimeout(platformRealtimeDebounce);
      platformRealtimeDebounce = setTimeout(async () => {
        try {
          const freshPlatform = await platformStore.load();
          broadcastPlatformUpdate(freshPlatform);
        } catch (err) {
          console.error('Supabase platform realtime refresh error:', err);
        }
      }, 250);
    };

    let activeRealtimeChannel: ReturnType<SupabaseClient['channel']> | null = null;
    let reconnectRealtimeTimer: ReturnType<typeof setTimeout> | null = null;
    const subscribeRealtime = () => {
      if (reconnectRealtimeTimer) {
        clearTimeout(reconnectRealtimeTimer);
        reconnectRealtimeTimer = null;
      }
      if (activeRealtimeChannel) {
        void supabase.removeChannel(activeRealtimeChannel);
        activeRealtimeChannel = null;
      }
      activeRealtimeChannel = supabase
        .channel(`server-business-sync-${Date.now().toString(36)}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, handleRemoteDbChange)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'sales' }, handleRemoteDbChange)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'purchases' }, handleRemoteDbChange)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'expenses' }, handleRemoteDbChange)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'stock_movements' }, handleRemoteDbChange)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'business_settings' }, handleRemoteDbChange)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'platform_config' }, handleRemotePlatformChange)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'platform_companies' }, handleRemotePlatformChange)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'subscription_payments' }, handleRemotePlatformChange)
        .subscribe((status, err) => {
          supabaseRealtimeStatus = status;
          if (err) {
            console.error('Supabase Realtime subscription error:', status, err);
          } else {
            console.log(`Supabase Realtime channel status: ${status}`);
          }
          if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            if (!reconnectRealtimeTimer) {
              reconnectRealtimeTimer = setTimeout(subscribeRealtime, 4000);
            }
          }
        });
    };
    subscribeRealtime();
  }

  // ---------- Auth Routes ----------
  app.get('/api/auth/status', async (_req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const envPin = process.env.APP_PIN?.trim() || '';
      const storedHash = await getStoredPinHash();
      res.json({
        hasPin: Boolean(storedHash || envPin),
        hasUserPin: Boolean(storedHash),
        envPinActive: Boolean(envPin && !storedHash),
        syncProvider: isSupabaseEnabled ? 'supabase' : 'server-ws',
        hasCloudDb: isSupabaseEnabled,
      });
    } catch (err) {
      console.error('Auth status error:', err);
      res.status(500).json({ error: 'Unable to check lock status.' });
    }
  });

  // ---------- Multi-Tenant Company Registration & Login ----------
  app.post('/api/auth/register', async (req, res) => {
    const ip = `register:${req.ip || 'unknown'}`;
    const rate = checkRateLimit(ip);
    if (!rate.allowed) {
      res.status(429).json({
        error: `Too many registration attempts. Please try again in ${rate.retryAfterSec}s.`,
      });
      return;
    }

    try {
      const companyName =
        typeof req.body?.companyName === 'string' ? req.body.companyName.trim().slice(0, 80) : '';
      const email =
        typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 120) : '';
      const phone =
        typeof req.body?.phone === 'string' ? req.body.phone.trim().slice(0, 40) : '';
      const rawPin =
        typeof req.body?.pin === 'string'
          ? req.body.pin.trim()
          : typeof req.body?.password === 'string'
          ? req.body.password.trim()
          : '';
      const currencyRaw =
        typeof req.body?.currency === 'string' ? req.body.currency.trim().toUpperCase() : 'RWF';
      const currency = ['RWF', 'USD', 'EUR', 'KES', 'UGX'].includes(currencyRaw) ? currencyRaw : 'RWF';

      if (companyName.length < 2) {
        res.status(400).json({ error: 'Please enter a valid company name (at least 2 characters).' });
        return;
      }
      if (!isValidEmailFormat(email)) {
        res.status(400).json({ error: 'Please enter a valid business email address.' });
        return;
      }
      if (!isValidPinFormat(rawPin)) {
        res.status(400).json({ error: 'PIN must be 4 to 8 numeric digits.' });
        return;
      }

      const passwordHash = hashPin(rawPin);

      const { state, result } = await platformStore.mutate((current) => {
        const duplicate = current.companies.find((c) => {
          const existingEmail = (c.loginEmail || c.ownerEmail || '').trim().toLowerCase();
          return existingEmail && existingEmail === email;
        });
        if (duplicate) {
          throw Object.assign(
            new Error('An account with this email already exists. Please sign in instead.'),
            { statusCode: 409 }
          );
        }

        const nowMs = Date.now();
        const nowIso = new Date(nowMs).toISOString();
        const trialDays = Math.max(1, Number(current.config.trialDays || 30));
        const trialEndsIso = new Date(nowMs + trialDays * 24 * 60 * 60 * 1000).toISOString();
        const companyId = slugifyCompanyId(companyName);

        const newCompany: StoredCompanyRecord = {
          id: companyId,
          name: companyName,
          ownerEmail: email,
          loginEmail: email,
          passwordHash,
          hasPassword: true,
          phone,
          planName: 'Monthly Standard',
          monthlyFeeRwf: Number(current.config.monthlyPriceRwf || 10_000),
          status: 'trial',
          trialStartedAt: nowIso,
          trialEndsAt: trialEndsIso,
          currentPeriodEndsAt: trialEndsIso,
          lastPaidAt: null,
          createdAt: nowIso,
          updatedAt: nowIso,
          notes: `Self-registered company (${trialDays}-day free trial)`,
        };

        return {
          next: {
            ...current,
            companies: [newCompany, ...current.companies],
          },
          result: newCompany,
        };
      });

      const initialData = createEmptyDataForCompany(result.id, result.name, currency);
      await saveAuthoritativeData(result.id, initialData);
      const initialHash = computeStateHash(initialData);
      persistTenantMeta(result.id, {
        version: 1,
        updatedAt: new Date().toISOString(),
        stateHash: initialHash,
        tombstones: {},
      });

      clearFailedAttempts(ip);
      broadcastPlatformUpdate(state);

      const token = signSessionToken({
        companyId: result.id,
        companyName: result.name,
        email,
        authMethod: 'company',
      });

      res.status(201).json({
        ok: true,
        token,
        company: sanitizeCompany(result),
        subscription: buildCompanySubscriptionView(state, result.id),
        syncProvider: isSupabaseEnabled ? 'supabase' : 'server-ws',
        hasCloudDb: isSupabaseEnabled,
      });
    } catch (err) {
      const code = (err as { statusCode?: number })?.statusCode || 500;
      if (code === 500) {
        console.error('Company register error:', err);
      }
      res.status(code).json({
        error: err instanceof Error ? err.message : 'Could not register company account.',
      });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    const identifier =
      typeof req.body?.identifier === 'string'
        ? req.body.identifier.trim().toLowerCase().slice(0, 120)
        : typeof req.body?.email === 'string'
        ? req.body.email.trim().toLowerCase().slice(0, 120)
        : '';
    const secret =
      typeof req.body?.pin === 'string'
        ? req.body.pin.trim()
        : typeof req.body?.password === 'string'
        ? req.body.password.trim()
        : '';
    const ip = `login:${req.ip || 'unknown'}`;
    const rate = checkRateLimit(ip);
    if (!rate.allowed) {
      res.status(429).json({
        error: `Too many failed sign-in attempts. Try again in ${rate.retryAfterSec}s.`,
      });
      return;
    }

    if (!secret) {
      recordFailedAttempt(ip);
      res.status(401).json({ error: 'Enter your 4 to 8 digit PIN.' });
      return;
    }

    try {
      const pState = await platformStore.load();

      // Helper to verify against the primary workspace PIN (env APP_PIN or stored pin_hash)
      const verifyPrimaryWorkspacePin = async (candidate: string): Promise<boolean> => {
        if (!isValidPinFormat(candidate)) return false;
        const envPin = process.env.APP_PIN?.trim() || '';
        const storedHash = await getStoredPinHash();
        if (storedHash) return verifyPinHash(candidate, storedHash);
        if (envPin) return constantTimeStringMatch(candidate, envPin);
        return false;
      };

      // If no company email/name provided, verify against the primary workspace PIN
      if (!identifier) {
        const ok = await verifyPrimaryWorkspacePin(secret);
        if (!ok) {
          recordFailedAttempt(ip);
          res.status(401).json({ error: 'Invalid PIN. If signing in to a registered company, enter your company email or name.' });
          return;
        }
        clearFailedAttempts(ip);
        const primaryCompany =
          pState.companies.find((c) => c.id === DEFAULT_ACTIVE_COMPANY_ID) || pState.companies[0];
        const token = signSessionToken({
          companyId: DEFAULT_ACTIVE_COMPANY_ID,
          companyName: primaryCompany?.name || 'Rafotech',
          authMethod: 'pin',
        });
        res.json({
          ok: true,
          token,
          authMethod: 'pin',
          company: primaryCompany ? sanitizeCompany(primaryCompany) : { id: DEFAULT_ACTIVE_COMPANY_ID, name: 'Rafotech' },
          subscription: buildCompanySubscriptionView(pState, DEFAULT_ACTIVE_COMPANY_ID),
          syncProvider: isSupabaseEnabled ? 'supabase' : 'server-ws',
          hasCloudDb: isSupabaseEnabled,
        });
        return;
      }

      // Match registered company by login email, owner email, slug ID, or exact company name
      const company = pState.companies.find((c) => {
        const loginEmail = (c.loginEmail || '').trim().toLowerCase();
        const ownerEmail = (c.ownerEmail || '').trim().toLowerCase();
        const nameLower = (c.name || '').trim().toLowerCase();
        const idLower = (c.id || '').trim().toLowerCase();
        return (
          (loginEmail && loginEmail === identifier) ||
          (ownerEmail && ownerEmail === identifier) ||
          nameLower === identifier ||
          idLower === identifier
        );
      });

      if (!company) {
        recordFailedAttempt(ip);
        res.status(401).json({ error: 'Invalid company details or PIN.' });
        return;
      }

      let valid = false;
      if (company.passwordHash) {
        valid = verifyPinHash(secret, company.passwordHash);
      } else if (company.id === DEFAULT_ACTIVE_COMPANY_ID) {
        valid = await verifyPrimaryWorkspacePin(secret);
      }

      if (!valid) {
        recordFailedAttempt(ip);
        res.status(401).json({ error: 'Invalid company details or PIN.' });
        return;
      }

      clearFailedAttempts(ip);
      const token = signSessionToken({
        companyId: company.id,
        companyName: company.name,
        email: company.loginEmail || company.ownerEmail || undefined,
        authMethod: 'company',
      });

      res.json({
        ok: true,
        token,
        authMethod: company.id === DEFAULT_ACTIVE_COMPANY_ID ? 'pin' : 'company',
        company: sanitizeCompany(company),
        subscription: buildCompanySubscriptionView(pState, company.id),
        syncProvider: isSupabaseEnabled ? 'supabase' : 'server-ws',
        hasCloudDb: isSupabaseEnabled,
      });
    } catch (err) {
      console.error('Company login error:', err);
      res.status(500).json({ error: 'Could not verify sign-in credentials.' });
    }
  });

  app.post('/api/auth/setup-pin', async (req, res) => {
    try {
      const envPin = process.env.APP_PIN?.trim() || '';
      const existing = await getStoredPinHash();
      if (existing || envPin) {
        res.status(409).json({ error: 'PIN is already configured. Please unlock with your PIN.' });
        return;
      }
      const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
      if (!isValidPinFormat(pin)) {
        res.status(400).json({ error: 'PIN must be 4 to 8 numeric digits.' });
        return;
      }
      const hashed = hashPin(pin);
      await saveStoredPinHash(hashed);
      const token = signSessionToken({
        companyId: DEFAULT_ACTIVE_COMPANY_ID,
        companyName: 'Rafotech',
        authMethod: 'pin',
      });
      res.json({
        token,
        companyId: DEFAULT_ACTIVE_COMPANY_ID,
        companyName: 'Rafotech',
        authMethod: 'pin',
        syncProvider: isSupabaseEnabled ? 'supabase' : 'server-ws',
        hasCloudDb: isSupabaseEnabled,
      });
    } catch (err) {
      console.error('PIN setup error:', err);
      res.status(500).json({ error: 'Could not save PIN.' });
    }
  });

  app.post('/api/auth/verify-pin', async (req, res) => {
    const ip = req.ip || 'unknown';
    const rate = checkRateLimit(ip);
    if (!rate.allowed) {
      res.status(429).json({
        error: `Too many incorrect PIN attempts. Try again in ${rate.retryAfterSec}s.`,
      });
      return;
    }

    try {
      const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
      if (!isValidPinFormat(pin)) {
        recordFailedAttempt(ip);
        res.status(401).json({ error: 'Invalid PIN format.' });
        return;
      }

      const storedHash = await getStoredPinHash();
      const envPin = process.env.APP_PIN?.trim() || '';
      let valid = false;

      if (storedHash) {
        valid = verifyPinHash(pin, storedHash);
      } else if (envPin) {
        valid = constantTimeStringMatch(pin, envPin);
      } else {
        res.status(400).json({ error: 'No PIN configured yet.' });
        return;
      }

      if (!valid) {
        recordFailedAttempt(ip);
        res.status(401).json({ error: 'Incorrect PIN. Please try again.' });
        return;
      }

      clearFailedAttempts(ip);
      const token = signSessionToken({
        companyId: DEFAULT_ACTIVE_COMPANY_ID,
        companyName: 'Rafotech',
        authMethod: 'pin',
      });
      res.json({
        token,
        companyId: DEFAULT_ACTIVE_COMPANY_ID,
        companyName: 'Rafotech',
        authMethod: 'pin',
        syncProvider: isSupabaseEnabled ? 'supabase' : 'server-ws',
        hasCloudDb: isSupabaseEnabled,
      });
    } catch (err) {
      console.error('PIN verify error:', err);
      res.status(500).json({ error: 'Authentication verification failed.' });
    }
  });

  app.post('/api/auth/change-pin', requireAuth, async (req, res) => {
    try {
      const envPin = process.env.APP_PIN?.trim() || '';
      const currentPin =
        typeof req.body?.currentPin === 'string' ? req.body.currentPin.trim() : '';
      const newPin = typeof req.body?.newPin === 'string' ? req.body.newPin.trim() : '';

      if (!isValidPinFormat(currentPin) || !isValidPinFormat(newPin)) {
        res.status(400).json({ error: 'PINs must be 4 to 8 numeric digits.' });
        return;
      }

      const storedHash = await getStoredPinHash();
      let currentValid = false;
      if (storedHash) {
        currentValid = verifyPinHash(currentPin, storedHash);
      } else if (envPin) {
        currentValid = constantTimeStringMatch(currentPin, envPin);
      }

      if (!currentValid) {
        res.status(401).json({ error: 'Current PIN is incorrect.' });
        return;
      }

      await saveStoredPinHash(hashPin(newPin));
      res.json({ ok: true });
    } catch (err) {
      console.error('Change PIN error:', err);
      res.status(500).json({ error: 'Failed to update PIN.' });
    }
  });

  // ---------- Protected Multi-Tenant Business Data Sync Routes ----------
  app.get('/api/business/state', requireAuth, async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const companyId = getReqCompanyId(req);
      const companyName = (req as AuthedRequest).session?.companyName;
      const data = await loadAuthoritativeData(companyId, companyName);
      const meta = getTenantMeta(companyId);
      const stateHash = computeStateHash(data);
      res.json({
        data,
        companyId,
        version: meta.version,
        updatedAt: meta.updatedAt,
        stateHash,
        tombstones: meta.tombstones,
        syncProvider: isSupabaseEnabled ? 'supabase' : 'server-ws',
        hasCloudDb: isSupabaseEnabled,
      });
    } catch (err) {
      console.error('Failed to load business state:', err);
      res.status(500).json({ error: 'Could not load shared business data.' });
    }
  });

  app.post('/api/business/merge', requireAuth, async (req, res) => {
    try {
      const companyId = getReqCompanyId(req);
      const companyName = (req as AuthedRequest).session?.companyName;
      const incoming = validateBusinessData(req.body?.data);
      if (!incoming) {
        res.status(400).json({ error: 'Invalid business data payload.' });
        return;
      }
      const ops = validatePendingOps(req.body?.ops);
      const sourceClientId =
        typeof req.body?.clientId === 'string' ? req.body.clientId : 'unknown';

      const result = await enqueueTenantWrite(companyId, async () => {
        const current = await loadAuthoritativeData(companyId, companyName);
        const meta = getTenantMeta(companyId);
        const currentHash = computeStateHash(current);
        const now = Date.now();
        const hasReplaceAll = ops.some((op) => op.kind === 'replace-all');
        const nextTombstones: DeletedTombstones = hasReplaceAll ? {} : { ...meta.tombstones };

        for (const op of ops) {
          if (op.kind === 'delete') {
            nextTombstones[`${op.collection}:${op.id}`] = op.timestamp || now;
          } else if (op.kind === 'upsert') {
            delete nextTombstones[`${op.collection}:${op.id}`];
          }
        }

        const merged = reconcileBusinessData(current, incoming, ops, meta.tombstones);
        const nextHash = computeStateHash(merged);

        const tombstonesChanged =
          JSON.stringify(pruneTombstones(nextTombstones)) !== JSON.stringify(meta.tombstones);

        if (nextHash !== currentHash || tombstonesChanged) {
          await saveAuthoritativeData(companyId, merged);
          const nowIso = new Date().toISOString();
          const updatedMeta = persistTenantMeta(companyId, {
            version: meta.version + 1,
            updatedAt: nowIso,
            stateHash: nextHash,
            tombstones: nextTombstones,
          });
          broadcastState(companyId, merged, sourceClientId, nextHash);
          return {
            data: merged,
            companyId,
            version: updatedMeta.version,
            updatedAt: nowIso,
            stateHash: nextHash,
            tombstones: updatedMeta.tombstones,
          };
        }

        return {
          data: merged,
          companyId,
          version: meta.version,
          updatedAt: meta.updatedAt,
          stateHash: currentHash,
          tombstones: meta.tombstones,
        };
      });

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        ...result,
        syncProvider: isSupabaseEnabled ? 'supabase' : 'server-ws',
        hasCloudDb: isSupabaseEnabled,
      });
    } catch (err) {
      console.error('Failed to merge business state:', err);
      res.status(500).json({ error: 'Could not merge shared business data.' });
    }
  });

  app.put('/api/business/state', requireAuth, async (req, res) => {
    try {
      const companyId = getReqCompanyId(req);
      const validated = validateBusinessData(req.body?.data);
      if (!validated) {
        res.status(400).json({ error: 'Invalid business data payload.' });
        return;
      }
      const sourceClientId =
        typeof req.body?.clientId === 'string' ? req.body.clientId : 'unknown';

      const result = await enqueueTenantWrite(companyId, async () => {
        const meta = getTenantMeta(companyId);
        const nextHash = computeStateHash(validated);
        await saveAuthoritativeData(companyId, validated);
        const nowIso = new Date().toISOString();
        const updatedMeta = persistTenantMeta(companyId, {
          version: meta.version + 1,
          updatedAt: nowIso,
          stateHash: nextHash,
          tombstones: {},
        });
        broadcastState(companyId, validated, sourceClientId, nextHash);
        return {
          companyId,
          version: updatedMeta.version,
          updatedAt: nowIso,
          stateHash: nextHash,
          tombstones: updatedMeta.tombstones,
        };
      });

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        ...result,
        syncProvider: isSupabaseEnabled ? 'supabase' : 'server-ws',
        hasCloudDb: isSupabaseEnabled,
      });
    } catch (err) {
      console.error('Failed to save business state:', err);
      res.status(500).json({ error: 'Could not persist shared business data.' });
    }
  });

  // ---------- Live Rwanda Inflation API (World Bank + IMF + NISR/BNR) ----------
  app.get('/api/rwanda/inflation', requireAuth, async (req, res) => {
    try {
      const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
      const payload = await getLiveRwandaInflation(forceRefresh);
      if (forceRefresh) {
        broadcastRwandaInflation(payload);
      }
      res.json(payload);
    } catch (err) {
      console.error('Rwanda inflation fetch error:', err);
      res.status(500).json({ error: 'Could not fetch live Rwanda inflation data.' });
    }
  });

  // ---------- Atelier Business Manager — Subscription & MoMo Payment Routes ----------
  app.get('/api/platform/subscription', requireAuth, async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const companyId = getReqCompanyId(req);
      const pState = await platformStore.load();
      res.json(buildCompanySubscriptionView(pState, companyId));
    } catch (err) {
      console.error('Failed to load subscription:', err);
      res.status(500).json({ error: 'Could not load subscription status.' });
    }
  });

  app.post('/api/platform/payments/submit', requireAuth, async (req, res) => {
    try {
      const companyId = getReqCompanyId(req);
      const referenceCode =
        typeof req.body?.referenceCode === 'string'
          ? req.body.referenceCode.trim().slice(0, 80)
          : '';
      const payerPhone =
        typeof req.body?.payerPhone === 'string'
          ? req.body.payerPhone.trim().slice(0, 32)
          : '';
      const notes =
        typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 240) : undefined;
      const monthsRaw = Number(req.body?.monthsCovered ?? 1);
      const monthsCovered = Number.isInteger(monthsRaw) && monthsRaw >= 1 && monthsRaw <= 24 ? monthsRaw : 1;
      const rawMethod = typeof req.body?.method === 'string' ? req.body.method : 'MTN MoMo';
      const method: BillingPaymentMethod = (
        ['MTN MoMo', 'Airtel Money', 'Bank Transfer', 'Cash'].includes(rawMethod)
          ? rawMethod
          : 'MTN MoMo'
      ) as BillingPaymentMethod;

      if (!referenceCode || referenceCode.length < 3) {
        res.status(400).json({ error: 'Please enter a valid MoMo transaction reference ID.' });
        return;
      }

      const { state, result } = await platformStore.mutate((current) => {
        const company =
          current.companies.find((c) => c.id === companyId) ||
          current.companies.find((c) => c.id === current.activeCompanyId) ||
          current.companies[0];
        const expectedAmount = Math.max(
          current.config.monthlyPriceRwf,
          Number(company.monthlyFeeRwf || current.config.monthlyPriceRwf) * monthsCovered
        );
        const nowIso = new Date().toISOString();
        const payment: SubscriptionPayment = {
          id: generatePaymentId(),
          companyId: company.id,
          companyName: company.name,
          amountRwf: expectedAmount,
          monthsCovered,
          method,
          momoNumber: current.config.momoPaymentNumber,
          payerPhone,
          referenceCode,
          status: 'pending',
          submittedAt: nowIso,
          verifiedAt: null,
          notes,
        };
        return {
          next: {
            ...current,
            payments: [payment, ...current.payments],
          },
          result: payment,
        };
      });

      broadcastPlatformUpdate(state);
      res.status(201).json({
        ok: true,
        payment: result,
        subscription: buildCompanySubscriptionView(state, companyId),
      });
    } catch (err) {
      console.error('Failed to submit payment:', err);
      res.status(500).json({ error: 'Could not submit payment confirmation.' });
    }
  });

  // ---------- Admin Console Auth Routes ----------
  app.get('/api/admin/auth/status', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const envAdmin = process.env.ADMIN_PASSWORD?.trim() || '';
    const envAdminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase() || '';
    const storedHash = getStoredAdminPasswordHash();
    const storedEmail = getStoredAdminEmail();
    res.json({
      hasAdminPassword: Boolean(envAdmin || storedHash),
      hasAdminEmail: Boolean(envAdminEmail || storedEmail),
      envAdminActive: Boolean(envAdmin),
      envAdminEmailActive: Boolean(envAdminEmail),
    });
  });

  app.post('/api/admin/auth/setup', (req, res) => {
    const envAdmin = process.env.ADMIN_PASSWORD?.trim() || '';
    const envAdminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase() || '';
    const storedHash = getStoredAdminPasswordHash();
    if (envAdmin || storedHash) {
      res.status(409).json({ error: 'Admin console is already configured. Please sign in.' });
      return;
    }
    const email =
      typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 120) : '';
    const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
    if (!isValidEmailFormat(email)) {
      res.status(400).json({ error: 'Please enter a valid admin email address.' });
      return;
    }
    if (envAdminEmail && !constantTimeStringMatch(email, envAdminEmail)) {
      res.status(403).json({ error: 'Admin email does not match the configured ADMIN_EMAIL.' });
      return;
    }
    if (password.length < 6 || password.length > 100) {
      res.status(400).json({ error: 'Admin password must be at least 6 characters.' });
      return;
    }
    saveStoredAdminEmail(envAdminEmail || email);
    saveStoredAdminPasswordHash(hashPin(password));
    const adminToken = signAdminToken();
    res.json({ adminToken });
  });

  app.post('/api/admin/auth/login', (req, res) => {
    const ip = `admin:${req.ip || 'unknown'}`;
    const rate = checkRateLimit(ip);
    if (!rate.allowed) {
      res.status(429).json({
        error: `Too many incorrect attempts. Try again in ${rate.retryAfterSec}s.`,
      });
      return;
    }
    const email =
      typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 120) : '';
    const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
    if (!isValidEmailFormat(email) || !password) {
      recordFailedAttempt(ip);
      res.status(401).json({ error: 'Invalid admin email or password.' });
      return;
    }
    const envAdmin = process.env.ADMIN_PASSWORD?.trim() || '';
    const storedHash = getStoredAdminPasswordHash();
    let passwordValid = false;
    if (envAdmin) {
      passwordValid = constantTimeStringMatch(password, envAdmin);
    } else if (storedHash) {
      passwordValid = verifyPinHash(password, storedHash);
    } else {
      res.status(400).json({ error: 'Admin console has not been configured yet.' });
      return;
    }

    const expectedEmail = getExpectedAdminEmail();
    const emailValid = expectedEmail ? constantTimeStringMatch(email, expectedEmail) : true;

    if (!passwordValid || !emailValid) {
      recordFailedAttempt(ip);
      res.status(401).json({ error: 'Invalid admin email or password.' });
      return;
    }

    // Bind admin email on first successful login for legacy password-only setups
    if (!expectedEmail) {
      saveStoredAdminEmail(email);
    }

    clearFailedAttempts(ip);
    const adminToken = signAdminToken();
    res.json({ adminToken });
  });

  app.post('/api/admin/auth/email', requireAdmin, async (req, res) => {
    const envAdminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase() || '';
    if (envAdminEmail) {
      res.status(403).json({
        error: 'Admin email is managed by the ADMIN_EMAIL secret in Settings → Secrets.',
      });
      return;
    }
    const email =
      typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 120) : '';
    if (!isValidEmailFormat(email)) {
      res.status(400).json({ error: 'Please enter a valid admin email address.' });
      return;
    }
    saveStoredAdminEmail(email);
    const pState = await platformStore.load();
    res.json({ ok: true, adminEmail: email, overview: buildAdminOverview(pState) });
  });

  // ---------- Protected Admin Console Routes ----------
  app.get('/api/admin/overview', requireAdmin, async (_req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const pState = await platformStore.load();
      res.json(buildAdminOverview(pState));
    } catch (err) {
      console.error('Admin overview failed:', err);
      res.status(500).json({ error: 'Could not load admin dashboard data.' });
    }
  });

  app.post('/api/admin/companies', requireAdmin, async (req, res) => {
    try {
      const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 80) : '';
      if (!name) {
        res.status(400).json({ error: 'Company name is required.' });
        return;
      }
      const ownerEmail =
        typeof req.body?.ownerEmail === 'string' ? req.body.ownerEmail.trim().toLowerCase().slice(0, 120) : '';
      const rawSecret =
        typeof req.body?.pin === 'string'
          ? req.body.pin.trim()
          : typeof req.body?.password === 'string'
          ? req.body.password.trim()
          : '';
      if (rawSecret && !isValidPinFormat(rawSecret) && rawSecret.length < 6) {
        res.status(400).json({ error: 'Login PIN must be 4 to 8 numeric digits.' });
        return;
      }
      const rawPassword = rawSecret;
      const phone =
        typeof req.body?.phone === 'string' ? req.body.phone.trim().slice(0, 40) : '';
      const trialDaysRaw = Number(req.body?.trialDays ?? 30);
      const trialDays = Number.isFinite(trialDaysRaw) && trialDaysRaw >= 0 && trialDaysRaw <= 365
        ? Math.round(trialDaysRaw)
        : 30;
      const monthlyFeeRaw = Number(req.body?.monthlyFeeRwf ?? 10_000);
      const monthlyFeeRwf =
        Number.isFinite(monthlyFeeRaw) && monthlyFeeRaw >= 0 && monthlyFeeRaw <= 10_000_000
          ? Math.round(monthlyFeeRaw)
          : 10_000;
      const rawStatus = typeof req.body?.status === 'string' ? req.body.status : 'trial';
      const status: SubscriptionStatus = (
        ['trial', 'active', 'expired', 'suspended'].includes(rawStatus) ? rawStatus : 'trial'
      ) as SubscriptionStatus;
      const createdAtInput = typeof req.body?.createdAt === 'string' ? req.body.createdAt : '';
      const createdMs = createdAtInput && Number.isFinite(new Date(createdAtInput).getTime())
        ? new Date(createdAtInput).getTime()
        : Date.now();
      const createdIso = new Date(createdMs).toISOString();
      const endMs =
        status === 'expired'
          ? Date.now() - 60_000
          : Date.now() + trialDays * 24 * 60 * 60 * 1000;
      const endsIso = new Date(endMs).toISOString();
      const passwordHash = rawPassword ? hashPin(rawPassword) : null;

      const { state, result } = await platformStore.mutate((current) => {
        if (ownerEmail) {
          const dup = current.companies.find(
            (c) => (c.loginEmail || c.ownerEmail || '').trim().toLowerCase() === ownerEmail
          );
          if (dup) {
            throw Object.assign(
              new Error('Another company already uses this email address.'),
              { statusCode: 409 }
            );
          }
        }
        const company: StoredCompanyRecord = {
          id: slugifyCompanyId(name),
          name,
          ownerEmail,
          loginEmail: ownerEmail,
          passwordHash,
          hasPassword: Boolean(passwordHash),
          phone,
          planName: 'Monthly Standard',
          monthlyFeeRwf,
          status,
          trialStartedAt: createdIso,
          trialEndsAt: endsIso,
          currentPeriodEndsAt: endsIso,
          lastPaidAt: status === 'active' ? createdIso : null,
          createdAt: createdIso,
          updatedAt: new Date().toISOString(),
          notes: typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 240) : undefined,
        };
        return {
          next: {
            ...current,
            companies: [company, ...current.companies],
          },
          result: company,
        };
      });

      const emptyTenantData = createEmptyDataForCompany(result.id, result.name, 'RWF');
      await saveAuthoritativeData(result.id, emptyTenantData);

      broadcastPlatformUpdate(state);
      res.status(201).json({
        ok: true,
        company: sanitizeCompany(result),
        overview: buildAdminOverview(state),
      });
    } catch (err) {
      const code = (err as { statusCode?: number })?.statusCode || 500;
      if (code === 500) console.error('Create company failed:', err);
      res.status(code).json({ error: err instanceof Error ? err.message : 'Could not add company.' });
    }
  });

  app.patch('/api/admin/companies/:id', requireAdmin, async (req, res) => {
    try {
      const companyId = String(req.params.id || '').trim();
      const action = typeof req.body?.action === 'string' ? req.body.action : '';

      const { state, result } = await platformStore.mutate((current) => {
        const idx = current.companies.findIndex((c) => c.id === companyId);
        if (idx < 0) {
          throw Object.assign(new Error('Company not found.'), { statusCode: 404 });
        }
        const existing = current.companies[idx];
        const nowMs = Date.now();
        const nowIso = new Date(nowMs).toISOString();
        let nextCompany: StoredCompanyRecord = { ...existing, updatedAt: nowIso };

        if (action === 'expire') {
          const pastIso = new Date(nowMs - 60_000).toISOString();
          nextCompany = {
            ...nextCompany,
            status: 'expired',
            currentPeriodEndsAt: pastIso,
            trialEndsAt: nextCompany.lastPaidAt ? nextCompany.trialEndsAt : pastIso,
          };
        } else if (action === 'extend_30d') {
          const curEndMs = new Date(existing.currentPeriodEndsAt || existing.trialEndsAt).getTime();
          const baseMs = Number.isFinite(curEndMs) && curEndMs > nowMs ? curEndMs : nowMs;
          const newEndIso = new Date(baseMs + 30 * 24 * 60 * 60 * 1000).toISOString();
          nextCompany = {
            ...nextCompany,
            status: existing.lastPaidAt ? 'active' : 'trial',
            currentPeriodEndsAt: newEndIso,
            trialEndsAt: existing.lastPaidAt ? existing.trialEndsAt : newEndIso,
          };
        } else if (action === 'activate_30d') {
          const curEndMs = new Date(existing.currentPeriodEndsAt || existing.trialEndsAt).getTime();
          const baseMs = Number.isFinite(curEndMs) && curEndMs > nowMs ? curEndMs : nowMs;
          const newEndIso = new Date(baseMs + 30 * 24 * 60 * 60 * 1000).toISOString();
          nextCompany = {
            ...nextCompany,
            status: 'active',
            currentPeriodEndsAt: newEndIso,
            lastPaidAt: nowIso,
          };
        } else if (action === 'suspend') {
          nextCompany = { ...nextCompany, status: 'suspended' };
        } else if (action === 'restore') {
          const curEndMs = new Date(existing.currentPeriodEndsAt || existing.trialEndsAt).getTime();
          const endValid = Number.isFinite(curEndMs) && curEndMs > nowMs;
          nextCompany = {
            ...nextCompany,
            status: endValid ? (existing.lastPaidAt ? 'active' : 'trial') : 'expired',
          };
        } else {
          if (typeof req.body?.name === 'string' && req.body.name.trim()) {
            nextCompany.name = req.body.name.trim().slice(0, 80);
          }
          if (typeof req.body?.ownerEmail === 'string') {
            const cleanedEmail = req.body.ownerEmail.trim().toLowerCase().slice(0, 120);
            nextCompany.ownerEmail = cleanedEmail;
            nextCompany.loginEmail = cleanedEmail;
          }
          if (typeof req.body?.password === 'string' && req.body.password.trim()) {
            if (req.body.password.trim().length < 6) {
              throw Object.assign(new Error('Password must be at least 6 characters.'), {
                statusCode: 400,
              });
            }
            nextCompany.passwordHash = hashPin(req.body.password.trim());
            nextCompany.hasPassword = true;
          }
          if (typeof req.body?.phone === 'string') {
            nextCompany.phone = req.body.phone.trim().slice(0, 40);
          }
          if (req.body?.monthlyFeeRwf !== undefined) {
            const fee = Number(req.body.monthlyFeeRwf);
            if (Number.isFinite(fee) && fee >= 0 && fee <= 10_000_000) {
              nextCompany.monthlyFeeRwf = Math.round(fee);
            }
          }
          if (typeof req.body?.status === 'string' && ['trial', 'active', 'expired', 'suspended'].includes(req.body.status)) {
            nextCompany.status = req.body.status as SubscriptionStatus;
          }
          if (typeof req.body?.currentPeriodEndsAt === 'string') {
            const dMs = new Date(req.body.currentPeriodEndsAt).getTime();
            if (Number.isFinite(dMs)) {
              nextCompany.currentPeriodEndsAt = new Date(dMs).toISOString();
            }
          }
        }

        const nextCompanies = [...current.companies];
        nextCompanies[idx] = nextCompany;
        return {
          next: { ...current, companies: nextCompanies },
          result: nextCompany,
        };
      });

      broadcastPlatformUpdate(state);
      res.json({
        ok: true,
        company: sanitizeCompany(result),
        overview: buildAdminOverview(state),
      });
    } catch (err) {
      const code = (err as { statusCode?: number })?.statusCode || 500;
      res.status(code).json({ error: err instanceof Error ? err.message : 'Could not update company.' });
    }
  });

  app.delete('/api/admin/companies/:id', requireAdmin, async (req, res) => {
    try {
      const companyId = String(req.params.id || '').trim();
      const { state } = await platformStore.mutate((current) => {
        if (companyId === current.activeCompanyId) {
          throw Object.assign(
            new Error('Cannot delete the primary active company account (Rafotech).'),
            { statusCode: 400 }
          );
        }
        return {
          next: {
            ...current,
            companies: current.companies.filter((c) => c.id !== companyId),
            payments: current.payments.filter((p) => p.companyId !== companyId),
          },
          result: true,
        };
      });

      await deleteTenantData(companyId);

      broadcastPlatformUpdate(state);
      res.json({ ok: true, overview: buildAdminOverview(state) });
    } catch (err) {
      const code = (err as { statusCode?: number })?.statusCode || 500;
      res.status(code).json({ error: err instanceof Error ? err.message : 'Could not delete company.' });
    }
  });

  app.post('/api/admin/payments', requireAdmin, async (req, res) => {
    try {
      const companyId = typeof req.body?.companyId === 'string' ? req.body.companyId.trim() : '';
      const amountRaw = Number(req.body?.amountRwf ?? 10_000);
      const amountRwf = Number.isFinite(amountRaw) && amountRaw > 0 && amountRaw <= 50_000_000
        ? Math.round(amountRaw)
        : 0;
      const monthsRaw = Number(req.body?.monthsCovered ?? 1);
      const monthsCovered = Number.isInteger(monthsRaw) && monthsRaw >= 1 && monthsRaw <= 24 ? monthsRaw : 1;
      const rawMethod = typeof req.body?.method === 'string' ? req.body.method : 'MTN MoMo';
      const method: BillingPaymentMethod = (
        ['MTN MoMo', 'Airtel Money', 'Bank Transfer', 'Cash'].includes(rawMethod)
          ? rawMethod
          : 'MTN MoMo'
      ) as BillingPaymentMethod;
      const referenceCode =
        typeof req.body?.referenceCode === 'string' && req.body.referenceCode.trim()
          ? req.body.referenceCode.trim().slice(0, 80)
          : `ADM-${Date.now().toString(36).toUpperCase()}`;
      const payerPhone =
        typeof req.body?.payerPhone === 'string' ? req.body.payerPhone.trim().slice(0, 32) : '';
      const notes =
        typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 240) : undefined;

      if (!companyId || amountRwf <= 0) {
        res.status(400).json({ error: 'Select a valid company and positive payment amount.' });
        return;
      }

      const { state, result } = await platformStore.mutate((current) => {
        const idx = current.companies.findIndex((c) => c.id === companyId);
        if (idx < 0) {
          throw Object.assign(new Error('Company not found.'), { statusCode: 404 });
        }
        const company = current.companies[idx];
        const nowMs = Date.now();
        const nowIso = new Date(nowMs).toISOString();
        const paidAtInput = typeof req.body?.paidAt === 'string' ? req.body.paidAt : '';
        const paidIso =
          paidAtInput && Number.isFinite(new Date(paidAtInput).getTime())
            ? new Date(paidAtInput).toISOString()
            : nowIso;

        const payment: SubscriptionPayment = {
          id: generatePaymentId(),
          companyId: company.id,
          companyName: company.name,
          amountRwf,
          monthsCovered,
          method,
          momoNumber: current.config.momoPaymentNumber,
          payerPhone,
          referenceCode,
          status: 'verified',
          submittedAt: paidIso,
          verifiedAt: paidIso,
          verifiedBy: 'Admin',
          notes,
        };

        const curEndMs = new Date(company.currentPeriodEndsAt || company.trialEndsAt).getTime();
        const baseMs = Number.isFinite(curEndMs) && curEndMs > nowMs ? curEndMs : nowMs;
        const nextEndIso = new Date(baseMs + monthsCovered * 30 * 24 * 60 * 60 * 1000).toISOString();

        const nextCompanies = [...current.companies];
        nextCompanies[idx] = {
          ...company,
          status: 'active',
          currentPeriodEndsAt: nextEndIso,
          lastPaidAt: paidIso,
          updatedAt: nowIso,
        };

        return {
          next: {
            ...current,
            companies: nextCompanies,
            payments: [payment, ...current.payments],
          },
          result: payment,
        };
      });

      broadcastPlatformUpdate(state);
      res.status(201).json({ ok: true, payment: result, overview: buildAdminOverview(state) });
    } catch (err) {
      const code = (err as { statusCode?: number })?.statusCode || 500;
      res.status(code).json({ error: err instanceof Error ? err.message : 'Could not record payment.' });
    }
  });

  app.post('/api/admin/payments/:id/review', requireAdmin, async (req, res) => {
    try {
      const paymentId = String(req.params.id || '').trim();
      const decision = req.body?.decision === 'verified' ? 'verified' : req.body?.decision === 'rejected' ? 'rejected' : null;
      if (!decision) {
        res.status(400).json({ error: 'Decision must be verified or rejected.' });
        return;
      }

      const { state, result } = await platformStore.mutate((current) => {
        const payIdx = current.payments.findIndex((p) => p.id === paymentId);
        if (payIdx < 0) {
          throw Object.assign(new Error('Payment record not found.'), { statusCode: 404 });
        }
        const payment = current.payments[payIdx];
        const nowMs = Date.now();
        const nowIso = new Date(nowMs).toISOString();

        const updatedPayment: SubscriptionPayment = {
          ...payment,
          status: decision,
          verifiedAt: nowIso,
          verifiedBy: 'Admin',
        };
        const nextPayments = [...current.payments];
        nextPayments[payIdx] = updatedPayment;

        let nextCompanies = current.companies;
        if (decision === 'verified' && payment.status !== 'verified') {
          const compIdx = current.companies.findIndex((c) => c.id === payment.companyId);
          if (compIdx >= 0) {
            const comp = current.companies[compIdx];
            const curEndMs = new Date(comp.currentPeriodEndsAt || comp.trialEndsAt).getTime();
            const baseMs = Number.isFinite(curEndMs) && curEndMs > nowMs ? curEndMs : nowMs;
            const nextEndIso = new Date(
              baseMs + payment.monthsCovered * 30 * 24 * 60 * 60 * 1000
            ).toISOString();
            nextCompanies = [...current.companies];
            nextCompanies[compIdx] = {
              ...comp,
              status: 'active',
              currentPeriodEndsAt: nextEndIso,
              lastPaidAt: nowIso,
              updatedAt: nowIso,
            };
          }
        }

        return {
          next: {
            ...current,
            companies: nextCompanies,
            payments: nextPayments,
          },
          result: updatedPayment,
        };
      });

      broadcastPlatformUpdate(state);
      res.json({ ok: true, payment: result, overview: buildAdminOverview(state) });
    } catch (err) {
      const code = (err as { statusCode?: number })?.statusCode || 500;
      res.status(code).json({ error: err instanceof Error ? err.message : 'Could not review payment.' });
    }
  });

  app.patch('/api/admin/config', requireAdmin, async (req, res) => {
    try {
      const { state, result } = await platformStore.mutate((current) => {
        const nextConfig = { ...current.config, updatedAt: new Date().toISOString() };
        if (typeof req.body?.systemName === 'string' && req.body.systemName.trim()) {
          nextConfig.systemName = req.body.systemName.trim().slice(0, 80);
        }
        if (req.body?.monthlyPriceRwf !== undefined) {
          const price = Number(req.body.monthlyPriceRwf);
          if (Number.isFinite(price) && price >= 0 && price <= 10_000_000) {
            nextConfig.monthlyPriceRwf = Math.round(price);
          }
        }
        if (req.body?.trialDays !== undefined) {
          const days = Number(req.body.trialDays);
          if (Number.isFinite(days) && days >= 1 && days <= 365) {
            nextConfig.trialDays = Math.round(days);
          }
        }
        if (typeof req.body?.momoPaymentNumber === 'string' && req.body.momoPaymentNumber.trim()) {
          nextConfig.momoPaymentNumber = req.body.momoPaymentNumber.trim().slice(0, 32);
        }
        if (typeof req.body?.momoAccountName === 'string' && req.body.momoAccountName.trim()) {
          nextConfig.momoAccountName = req.body.momoAccountName.trim().slice(0, 80);
        }
        return {
          next: { ...current, config: nextConfig },
          result: nextConfig,
        };
      });

      broadcastPlatformUpdate(state);
      res.json({ ok: true, config: result, overview: buildAdminOverview(state) });
    } catch (err) {
      console.error('Update config failed:', err);
      res.status(500).json({ error: 'Could not update billing configuration.' });
    }
  });

  // Admin DB diagnostics (with optional write->read->delete probe)
  app.get('/api/admin/db-status', requireAdmin, async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const runWriteProbe = req.query.probe === '1' || req.query.probe === 'true';
      const diag = await diagnoseSupabase({ runWriteProbe });
      res.json(diag);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Database check failed.' });
    }
  });

  // Admin: push all local mirror platform & company data to Supabase and return verified counts
  app.post('/api/admin/db-sync', requireAdmin, async (_req, res) => {
    if (!supabase) {
      res.status(400).json({ error: 'Supabase is not configured on the server.' });
      return;
    }
    try {
      const pState = await platformStore.load();
      await platformStore.save(pState);
      for (const company of pState.companies) {
        const files = getTenantFiles(company.id);
        const local = readLocalFileJson<BusinessData>(
          files.dataFile,
          createEmptyDataForCompany(company.id, company.name)
        );
        await saveAuthoritativeData(company.id, local);
      }
      broadcastPlatformUpdate(pState);
      const diag = await diagnoseSupabase({ runWriteProbe: true });
      res.json({ ok: true, diagnostics: diag });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Could not sync data to Supabase.',
      });
    }
  });

  // Safe non-sensitive DB schema & realtime health diagnostic (no secrets, URLs, or row data)
  app.get('/api/health/db', async (_req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const runWriteProbe = _req.query.probe === '1';
      const diag = await diagnoseSupabase({ runWriteProbe });
      res.json(diag);
    } catch {
      res.status(500).json({ configured: isSupabaseEnabled, allReady: false, tables: [] });
    }
  });

  // Public branding & build version endpoint so installed PWAs detect updates & rebranding immediately
  app.get('/api/app/branding', async (_req, res) => {
    try {
      const state = await platformStore.load();
      res.setHeader('Cache-Control', 'no-store');
      res.json(buildAppBranding(state));
    } catch {
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        appVersion: APP_BUILD_ID,
        systemName: 'Atelier Business Manager',
        shortName: 'Atelier',
        logoUrl: '/atelier-icon-512.png',
        themeColor: '#090909',
        backgroundColor: '#070B0D',
        updatedAt: new Date().toISOString(),
      });
    }
  });

  // ---------- Server-Assisted File Download (Content-Disposition: attachment) ----------
  interface PreparedExportEntry {
    filename: string;
    content: string;
    mimeType: string;
    expiresAt: number;
  }
  const preparedExports = new Map<string, PreparedExportEntry>();

  function prunePreparedExports(): void {
    const now = Date.now();
    for (const [k, v] of preparedExports.entries()) {
      if (v.expiresAt <= now) {
        preparedExports.delete(k);
      }
    }
    while (preparedExports.size > 100) {
      const oldestKey = preparedExports.keys().next().value;
      if (!oldestKey) break;
      preparedExports.delete(oldestKey);
    }
  }

  app.post('/api/export/prepare', requireAuth, (req, res) => {
    const rawName = typeof req.body?.filename === 'string' ? req.body.filename : 'export.csv';
    const safeFilename =
      path
        .basename(rawName)
        .replace(/[^a-zA-Z0-9._-]/g, '_')
        .slice(0, 120) || 'export.csv';
    const content = typeof req.body?.content === 'string' ? req.body.content : '';
    const requestedMime = typeof req.body?.mimeType === 'string' ? req.body.mimeType : '';
    const mimeType = requestedMime.includes('json')
      ? 'application/json;charset=utf-8'
      : 'text/csv;charset=utf-8';

    prunePreparedExports();
    const token = crypto.randomBytes(24).toString('hex');
    preparedExports.set(token, {
      filename: safeFilename,
      content,
      mimeType,
      expiresAt: Date.now() + 60_000,
    });

    res.json({ downloadUrl: `/api/export/file/${token}` });
  });

  app.get('/api/export/file/:token', (req, res) => {
    prunePreparedExports();
    const token = String(req.params.token || '');
    const entry = preparedExports.get(token);
    if (!entry || entry.expiresAt <= Date.now()) {
      res.status(404).send('Export link expired. Please click Export again.');
      return;
    }
    res.setHeader('Content-Type', entry.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${entry.filename}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.send(entry.content);
  });

  // ---------- Vite Middleware (Dev) or Static Dist (Prod) ----------
  if (process.env.NODE_ENV !== 'production') {
    process.env.DISABLE_HMR = 'true';
    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.send(`const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
  } else {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    decline() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(id) {
  return id;
}
const BaseElement = typeof HTMLElement !== 'undefined' ? HTMLElement : class {};
export class ErrorOverlay extends BaseElement {}
`);
    });
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          const base = path.basename(filePath);
          if (
            base === 'index.html' ||
            base === 'sw.js' ||
            base === 'registerSW.js' ||
            base === 'manifest.webmanifest' ||
            base === 'favicon.ico' ||
            base.startsWith('atelier-')
          ) {
            res.setHeader('Cache-Control', 'no-cache, must-revalidate');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache, must-revalidate');
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Atelier Business Manager server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
