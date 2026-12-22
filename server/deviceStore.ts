import fs from 'node:fs';
import path from 'node:path';
import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  DeviceAppMode,
  DevicePlatform,
  DeviceStatus,
  DevicesOverviewPayload,
  InstalledDevice,
} from '../src/types/platform.ts';

const ONLINE_WINDOW_MS = 95_000;
const VALID_PLATFORMS = new Set<DevicePlatform>([
  'windows-exe',
  'android-apk',
  'macos-desktop',
  'web',
]);
const VALID_MODES = new Set<DeviceAppMode>(['company', 'admin']);

interface DeviceStoreFile {
  devices: InstalledDevice[];
  revokedIds: string[];
  updatedAt: string;
}

function writeJsonAtomic(filePath: string, payload: unknown): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), 'utf-8');
  fs.renameSync(tmpPath, filePath);
}

function readJsonSafe<T>(filePath: string): T | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as T;
  } catch {
    return null;
  }
}

function isTableMissingError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = String((err as { code?: string }).code || '');
  const msg = String((err as { message?: string }).message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist')
  );
}

function mapSupabaseRow(r: Record<string, unknown>): InstalledDevice {
  const plat = String(r.platform || 'web') as DevicePlatform;
  const mode = String(r.app_mode || 'company') as DeviceAppMode;
  const status: DeviceStatus = String(r.status || 'active') === 'disabled' ? 'disabled' : 'active';
  const nowIso = new Date().toISOString();
  return {
    id: String(r.id),
    deviceName: String(r.device_name || 'Atelier Device'),
    platform: VALID_PLATFORMS.has(plat) ? plat : 'web',
    appMode: VALID_MODES.has(mode) ? mode : 'company',
    companyId: r.company_id ? String(r.company_id) : null,
    companyName: r.company_name ? String(r.company_name) : null,
    appVersion: String(r.app_version || '2.0.0'),
    userAgent: String(r.user_agent || ''),
    status,
    firstSeenAt: String(r.first_seen_at || nowIso),
    lastSeenAt: String(r.last_seen_at || nowIso),
    updatedAt: String(r.updated_at || nowIso),
  };
}

export interface DeviceHeartbeatInput {
  deviceId: string;
  deviceName?: string;
  platform?: string;
  appMode?: string;
  companyId?: string | null;
  companyName?: string | null;
  appVersion?: string;
  userAgent?: string;
}

export class DeviceStore {
  private readonly filePath: string;
  private readonly supabase: SupabaseClient | null;
  private devices = new Map<string, InstalledDevice>();
  private revokedIds = new Set<string>();
  private loaded = false;
  public tableMissing = false;
  public lastError: string | null = null;

  constructor(dataDir: string, supabase: SupabaseClient | null) {
    this.filePath = path.resolve(dataDir, 'platform-devices.json');
    this.supabase = supabase;
    this.hydrateFromLocal();
  }

  private hydrateFromLocal(): void {
    const parsed = readJsonSafe<DeviceStoreFile>(this.filePath);
    if (parsed && Array.isArray(parsed.devices)) {
      this.devices = new Map(parsed.devices.map((d) => [d.id, d]));
    }
    if (parsed && Array.isArray(parsed.revokedIds)) {
      this.revokedIds = new Set(parsed.revokedIds.map((id) => String(id)));
    }
  }

  private persistLocal(): void {
    const payload: DeviceStoreFile = {
      devices: Array.from(this.devices.values()).sort(
        (a, b) => new Date(b.lastSeenAt).getTime() - new Date(a.lastSeenAt).getTime()
      ),
      revokedIds: Array.from(this.revokedIds).slice(-500),
      updatedAt: new Date().toISOString(),
    };
    writeJsonAtomic(this.filePath, payload);
  }

  getStatusSync(deviceId: string): 'active' | 'disabled' | 'deleted' | 'unknown' {
    const id = String(deviceId || '').trim();
    if (!id) return 'unknown';
    if (this.revokedIds.has(id)) return 'deleted';
    const found = this.devices.get(id);
    if (!found) return 'unknown';
    return found.status;
  }

  async load(): Promise<{
    devices: InstalledDevice[];
    storageMode: 'supabase' | 'local';
    tableMissing: boolean;
  }> {
    if (this.supabase) {
      try {
        const res = await this.supabase
          .from('platform_devices')
          .select('*')
          .order('last_seen_at', { ascending: false });

        if (res.error) {
          if (isTableMissingError(res.error)) {
            this.tableMissing = true;
            this.lastError = null;
          } else {
            this.lastError = res.error.message || 'Failed to read installed devices.';
          }
        } else {
          this.tableMissing = false;
          this.lastError = null;
          const nextMap = new Map<string, InstalledDevice>();
          for (const row of res.data || []) {
            const dev = mapSupabaseRow(row as Record<string, unknown>);
            if (!this.revokedIds.has(dev.id)) {
              nextMap.set(dev.id, dev);
            }
          }
          this.devices = nextMap;
          this.persistLocal();
          this.loaded = true;
          return {
            devices: Array.from(this.devices.values()),
            storageMode: 'supabase',
            tableMissing: false,
          };
        }
      } catch (err) {
        this.lastError = err instanceof Error ? err.message : 'Failed to load devices.';
      }
    }

    if (!this.loaded) {
      this.hydrateFromLocal();
      this.loaded = true;
    }

    return {
      devices: Array.from(this.devices.values()).sort(
        (a, b) => new Date(b.lastSeenAt).getTime() - new Date(a.lastSeenAt).getTime()
      ),
      storageMode: this.supabase && !this.tableMissing ? 'supabase' : 'local',
      tableMissing: this.tableMissing,
    };
  }

  async upsertHeartbeat(input: DeviceHeartbeatInput): Promise<{
    device: InstalledDevice | null;
    status: 'active' | 'disabled' | 'deleted';
    changed: boolean;
  }> {
    const id = String(input.deviceId || '').trim().slice(0, 80);
    if (!id || id.length < 6) {
      return { device: null, status: 'active', changed: false };
    }
    if (this.revokedIds.has(id)) {
      return { device: null, status: 'deleted', changed: false };
    }

    const nowIso = new Date().toISOString();
    const existing = this.devices.get(id);
    const platRaw = String(input.platform || existing?.platform || 'web') as DevicePlatform;
    const modeRaw = String(input.appMode || existing?.appMode || 'company') as DeviceAppMode;

    const nextDevice: InstalledDevice = {
      id,
      deviceName: String(input.deviceName || existing?.deviceName || 'Atelier Device').slice(0, 80),
      platform: VALID_PLATFORMS.has(platRaw) ? platRaw : 'web',
      appMode: VALID_MODES.has(modeRaw) ? modeRaw : 'company',
      companyId:
        input.companyId !== undefined
          ? input.companyId
            ? String(input.companyId).slice(0, 80)
            : null
          : existing?.companyId ?? null,
      companyName:
        input.companyName !== undefined
          ? input.companyName
            ? String(input.companyName).slice(0, 100)
            : null
          : existing?.companyName ?? null,
      appVersion: String(input.appVersion || existing?.appVersion || '2.0.0').slice(0, 32),
      userAgent: String(input.userAgent || existing?.userAgent || '').slice(0, 180),
      status: existing?.status || 'active',
      firstSeenAt: existing?.firstSeenAt || nowIso,
      lastSeenAt: nowIso,
      updatedAt: nowIso,
    };

    const changed =
      !existing ||
      existing.companyId !== nextDevice.companyId ||
      existing.companyName !== nextDevice.companyName ||
      existing.deviceName !== nextDevice.deviceName ||
      existing.platform !== nextDevice.platform ||
      existing.appMode !== nextDevice.appMode ||
      Date.now() - new Date(existing.lastSeenAt).getTime() > 45_000;

    this.devices.set(id, nextDevice);
    this.persistLocal();

    if (this.supabase && !this.tableMissing) {
      try {
        const res = await this.supabase.from('platform_devices').upsert(
          {
            id: nextDevice.id,
            device_name: nextDevice.deviceName,
            platform: nextDevice.platform,
            app_mode: nextDevice.appMode,
            company_id: nextDevice.companyId,
            company_name: nextDevice.companyName,
            app_version: nextDevice.appVersion,
            user_agent: nextDevice.userAgent,
            status: nextDevice.status,
            first_seen_at: nextDevice.firstSeenAt,
            last_seen_at: nextDevice.lastSeenAt,
            updated_at: nextDevice.updatedAt,
          },
          { onConflict: 'id' }
        );
        if (res.error) {
          if (isTableMissingError(res.error)) {
            this.tableMissing = true;
          } else {
            this.lastError = res.error.message;
          }
        }
      } catch (err) {
        this.lastError = err instanceof Error ? err.message : 'Failed to sync device heartbeat.';
      }
    }

    return { device: nextDevice, status: nextDevice.status, changed };
  }

  async setStatus(deviceId: string, status: DeviceStatus): Promise<InstalledDevice | null> {
    const id = String(deviceId || '').trim();
    if (!id) return null;
    await this.load();
    const existing = this.devices.get(id);
    if (!existing) return null;

    const nowIso = new Date().toISOString();
    const updated: InstalledDevice = {
      ...existing,
      status,
      updatedAt: nowIso,
    };
    this.devices.set(id, updated);
    this.persistLocal();

    if (this.supabase && !this.tableMissing) {
      try {
        const res = await this.supabase
          .from('platform_devices')
          .update({ status, updated_at: nowIso })
          .eq('id', id);
        if (res.error && isTableMissingError(res.error)) {
          this.tableMissing = true;
        }
      } catch (err) {
        this.lastError = err instanceof Error ? err.message : 'Failed to update device status.';
      }
    }

    return updated;
  }

  async deleteDevice(deviceId: string): Promise<boolean> {
    const id = String(deviceId || '').trim();
    if (!id) return false;
    await this.load();
    const existed = this.devices.delete(id);
    this.revokedIds.add(id);
    this.persistLocal();

    if (this.supabase && !this.tableMissing) {
      try {
        const res = await this.supabase.from('platform_devices').delete().eq('id', id);
        if (res.error && isTableMissingError(res.error)) {
          this.tableMissing = true;
        }
      } catch (err) {
        this.lastError = err instanceof Error ? err.message : 'Failed to delete device.';
      }
    }

    return existed;
  }

  computeSummary(onlineSocketIds: Set<string>): {
    total: number;
    online: number;
    active: number;
    disabled: number;
  } {
    const nowMs = Date.now();
    let online = 0;
    let active = 0;
    let disabled = 0;
    for (const dev of this.devices.values()) {
      if (dev.status === 'disabled') disabled += 1;
      else active += 1;
      const seenMs = new Date(dev.lastSeenAt).getTime();
      const isOnline =
        dev.status !== 'disabled' &&
        (onlineSocketIds.has(dev.id) || (Number.isFinite(seenMs) && nowMs - seenMs <= ONLINE_WINDOW_MS));
      if (isOnline) online += 1;
    }
    return { total: this.devices.size, online, active, disabled };
  }

  async buildOverview(onlineSocketIds: Set<string>): Promise<DevicesOverviewPayload> {
    const { devices, storageMode, tableMissing } = await this.load();
    const nowMs = Date.now();
    const enriched: InstalledDevice[] = devices.map((d) => {
      const seenMs = new Date(d.lastSeenAt).getTime();
      const isOnline =
        d.status !== 'disabled' &&
        (onlineSocketIds.has(d.id) || (Number.isFinite(seenMs) && nowMs - seenMs <= ONLINE_WINDOW_MS));
      return { ...d, online: isOnline };
    });

    enriched.sort((a, b) => {
      if (Boolean(a.online) !== Boolean(b.online)) return a.online ? -1 : 1;
      return new Date(b.lastSeenAt).getTime() - new Date(a.lastSeenAt).getTime();
    });

    return {
      devices: enriched,
      summary: this.computeSummary(onlineSocketIds),
      storageMode,
      tableMissing,
      serverTime: new Date(nowMs).toISOString(),
    };
  }
}
