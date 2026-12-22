import type { DeviceAppMode, DevicePlatform } from '../types/platform';
import { resolveApiUrl } from './standaloneStore';

const DEVICE_ID_KEY = 'atelier_device_id_v1';
const DEVICE_STATUS_EVENT = 'atelier:device-control';

export interface DeviceControlDetail {
  action: 'active' | 'disabled' | 'deleted';
  message?: string;
}

export function getOrCreateDeviceId(): string {
  if (typeof window === 'undefined') return 'server';
  try {
    const existing = window.localStorage.getItem(DEVICE_ID_KEY)?.trim();
    if (existing && existing.length >= 8) return existing;
    const rand =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    const next = `dev-${rand}`;
    window.localStorage.setItem(DEVICE_ID_KEY, next);
    return next;
  } catch {
    return `dev-ephemeral-${Math.random().toString(36).slice(2, 10)}`;
  }
}

export function detectDevicePlatform(): DevicePlatform {
  if (typeof window === 'undefined') return 'web';
  const w = window as unknown as {
    atelierDesktop?: { isElectron?: boolean; platform?: string };
    Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string };
  };
  if (w.atelierDesktop?.isElectron) {
    if (w.atelierDesktop.platform === 'darwin') return 'macos-desktop';
    return 'windows-exe';
  }
  if (typeof w.Capacitor?.isNativePlatform === 'function' && w.Capacitor.isNativePlatform()) {
    return 'android-apk';
  }
  if (window.location.protocol === 'capacitor:') return 'android-apk';
  if (window.location.protocol === 'file:') return 'windows-exe';
  return 'web';
}

function detectBrowserName(ua: string): string {
  if (/Edg\//i.test(ua)) return 'Edge';
  if (/Chrome\//i.test(ua) && !/Chromium\//i.test(ua)) return 'Chrome';
  if (/Firefox\//i.test(ua)) return 'Firefox';
  if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) return 'Safari';
  return 'Browser';
}

function detectOsName(ua: string): string {
  if (/Windows/i.test(ua)) return 'Windows';
  if (/Android/i.test(ua)) return 'Android';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'iOS';
  if (/Mac OS X|Macintosh/i.test(ua)) return 'macOS';
  if (/Linux/i.test(ua)) return 'Linux';
  return 'Device';
}

export function getDeviceName(appMode: DeviceAppMode = 'company'): string {
  if (typeof navigator === 'undefined') return 'Atelier Device';
  const platform = detectDevicePlatform();
  const suffix = appMode === 'admin' ? ' (Admin)' : '';
  if (platform === 'windows-exe') return `Windows Desktop App${suffix}`;
  if (platform === 'macos-desktop') return `macOS Desktop App${suffix}`;
  if (platform === 'android-apk') return `Android Mobile App${suffix}`;
  const ua = navigator.userAgent || '';
  const browser = detectBrowserName(ua);
  const os = detectOsName(ua);
  return `${browser} · ${os}${suffix}`;
}

export function getDeviceHeaders(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  return {
    'X-Atelier-Device-Id': getOrCreateDeviceId(),
  };
}

export function dispatchDeviceControl(detail: DeviceControlDetail): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<DeviceControlDetail>(DEVICE_STATUS_EVENT, { detail }));
}

export function subscribeDeviceControl(
  handler: (detail: DeviceControlDetail) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const listener = (ev: Event) => {
    const custom = ev as CustomEvent<DeviceControlDetail>;
    if (custom.detail) handler(custom.detail);
  };
  window.addEventListener(DEVICE_STATUS_EVENT, listener);
  return () => window.removeEventListener(DEVICE_STATUS_EVENT, listener);
}

export async function sendDeviceHeartbeat(meta: {
  appMode: DeviceAppMode;
  companyId?: string | null;
  companyName?: string | null;
  appVersion?: string;
}): Promise<{ ok: boolean; status?: 'active' | 'disabled' | 'deleted' }> {
  if (typeof window === 'undefined') return { ok: false };
  try {
    const deviceId = getOrCreateDeviceId();
    const res = await fetch(resolveApiUrl('/api/devices/heartbeat'), {
      method: 'POST',
      cache: 'no-store',
      headers: {
        'Content-Type': 'application/json',
        'X-Atelier-Device-Id': deviceId,
      },
      body: JSON.stringify({
        deviceId,
        deviceName: getDeviceName(meta.appMode),
        platform: detectDevicePlatform(),
        appMode: meta.appMode,
        companyId: meta.companyId || null,
        companyName: meta.companyName || null,
        appVersion: meta.appVersion || '2.0.0',
        userAgent: (navigator.userAgent || '').slice(0, 180),
      }),
    });
    if (!res.ok) return { ok: false };
    const body = (await res.json()) as { ok?: boolean; status?: 'active' | 'disabled' | 'deleted' };
    if (body.status === 'disabled' || body.status === 'deleted') {
      dispatchDeviceControl({ action: body.status });
    } else if (body.status === 'active') {
      dispatchDeviceControl({ action: 'active' });
    }
    return { ok: true, status: body.status };
  } catch {
    return { ok: false };
  }
}
