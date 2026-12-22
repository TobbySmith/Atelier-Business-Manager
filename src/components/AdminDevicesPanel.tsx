import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Globe,
  Laptop,
  Monitor,
  Power,
  PowerOff,
  RefreshCw,
  Search,
  Smartphone,
  Trash2,
  Wifi,
} from 'lucide-react';
import { useBusiness } from '../context/BusinessContext';
import type { DevicePlatform, InstalledDevice } from '../types/platform';
import { getOrCreateDeviceId } from '../utils/deviceIdentity';

function formatRelativeTime(iso: string): string {
  const ms = new Date(iso).getTime();
  if (!Number.isFinite(ms)) return '—';
  const diffSec = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (diffSec < 45) return 'Just now';
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.round(diffHr / 24);
  if (diffDays < 30) return `${diffDays}d ago`;
  return new Date(ms).toLocaleDateString();
}

function getPlatformMeta(platform: DevicePlatform): {
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
} {
  switch (platform) {
    case 'windows-exe':
      return { label: 'Windows App', Icon: Monitor };
    case 'macos-desktop':
      return { label: 'macOS App', Icon: Laptop };
    case 'android-apk':
      return { label: 'Android App', Icon: Smartphone };
    default:
      return { label: 'Web Browser', Icon: Globe };
  }
}

export const AdminDevicesPanel: React.FC = () => {
  const {
    adminDevicesOverview,
    adminDevicesLoading,
    refreshAdminDevices,
    adminSetDeviceStatus,
    adminDeleteDevice,
    showToast,
  } = useBusiness();

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'online' | 'active' | 'disabled'>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const currentDeviceId = getOrCreateDeviceId();

  useEffect(() => {
    void refreshAdminDevices();
  }, [refreshAdminDevices]);

  const devices = adminDevicesOverview?.devices || [];
  const summary = adminDevicesOverview?.summary || {
    total: devices.length,
    online: devices.filter((d) => d.online).length,
    active: devices.filter((d) => d.status === 'active').length,
    disabled: devices.filter((d) => d.status === 'disabled').length,
  };

  const filteredDevices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return devices.filter((d: InstalledDevice) => {
      if (filter === 'online' && !d.online) return false;
      if (filter === 'active' && d.status !== 'active') return false;
      if (filter === 'disabled' && d.status !== 'disabled') return false;
      if (!q) return true;
      const platLabel = getPlatformMeta(d.platform).label.toLowerCase();
      return (
        d.deviceName.toLowerCase().includes(q) ||
        (d.companyName || '').toLowerCase().includes(q) ||
        d.id.toLowerCase().includes(q) ||
        platLabel.includes(q) ||
        d.appMode.toLowerCase().includes(q)
      );
    });
  }, [devices, search, filter]);

  const handleToggle = async (dev: InstalledDevice) => {
    setBusyId(dev.id);
    const nextStatus = dev.status === 'disabled' ? 'active' : 'disabled';
    const res = await adminSetDeviceStatus(dev.id, nextStatus);
    setBusyId(null);
    if (!res.ok && res.error) {
      showToast(res.error, 'neutral');
    }
  };

  const handleDelete = async (dev: InstalledDevice) => {
    setBusyId(dev.id);
    const res = await adminDeleteDevice(dev.id);
    setBusyId(null);
    setConfirmDeleteId(null);
    if (!res.ok && res.error) {
      showToast(res.error, 'neutral');
    }
  };

  const controllableDevices = devices.filter((d) => d.id !== currentDeviceId);
  const anyOtherActive = controllableDevices.some((d) => d.status !== 'disabled');

  const handleToggleAll = async () => {
    if (controllableDevices.length === 0) return;
    setBulkBusy(true);
    const targetStatus = anyOtherActive ? 'disabled' : 'active';
    const targets = controllableDevices.filter((d) => d.status !== targetStatus);
    let failedCount = 0;
    for (const dev of targets) {
      const res = await adminSetDeviceStatus(dev.id, targetStatus);
      if (!res.ok) failedCount += 1;
    }
    setBulkBusy(false);
    if (failedCount > 0) {
      showToast(`Updated with ${failedCount} failed device(s).`, 'neutral');
    } else {
      showToast(
        targetStatus === 'disabled'
          ? `Turned off ${targets.length} device(s) in real time.`
          : `Turned on ${targets.length} device(s) in real time.`
      );
    }
  };

  return (
    <div className="space-y-5">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
        <div className="rounded-2xl border border-[#D4AF37]/40 bg-[#FFFFFF] dark:bg-[#121212] p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#090909]/60 dark:text-[#FFFFFF]/60">
            Total Installed
          </p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
            {summary.total}
          </p>
        </div>
        <div className="rounded-2xl border border-[#16A34A]/35 bg-[#FFFFFF] dark:bg-[#121212] p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#16A34A]">
            Online Now
          </p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#16A34A]">
            {summary.online}
          </p>
        </div>
        <div className="rounded-2xl border border-[#090909]/12 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212] p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#090909]/60 dark:text-[#FFFFFF]/60">
            Active
          </p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#090909] dark:text-[#FFFFFF]">
            {summary.active}
          </p>
        </div>
        <div className="rounded-2xl border border-[#DC2626]/35 bg-[#FFFFFF] dark:bg-[#121212] p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#DC2626]">
            Turned Off
          </p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#DC2626]">
            {summary.disabled}
          </p>
        </div>
      </div>

      {/* Table migration warning (only if Supabase configured AND platform_devices missing) */}
      {adminDevicesOverview?.tableMissing && (
        <div className="flex items-start gap-2.5 rounded-xl border border-[#D4AF37]/50 bg-[#D4AF37]/10 px-4 py-3 text-xs text-[#090909] dark:text-[#FFFFFF]">
          <AlertCircle className="h-4 w-4 shrink-0 text-[#D4AF37] mt-0.5" />
          <div>
            <p className="font-semibold">Run the updated Supabase SQL schema for cloud-synced device control</p>
            <p className="mt-0.5 text-[#090909]/75 dark:text-[#FFFFFF]/75">
              Devices on this server are currently tracked locally. Run the latest{' '}
              <span className="font-mono font-semibold">supabase/schema.sql</span> in Supabase SQL Editor to add the{' '}
              <span className="font-mono font-semibold">platform_devices</span> table so devices across all PCs sync in real time.
            </p>
          </div>
        </div>
      )}

      {/* Search & Filter Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#090909]/45 dark:text-[#FFFFFF]/45" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search device, company, platform..."
            className="w-full rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 bg-[#FFFFFF] dark:bg-[#121212] pl-9 pr-3 py-2 text-xs text-[#090909] dark:text-[#FFFFFF] focus:border-[#D4AF37] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-xl border border-[#090909]/10 dark:border-[#FFFFFF]/12 bg-[#090909]/[0.03] dark:bg-[#121212] p-1">
            {(
              [
                { id: 'all', label: `All (${summary.total})` },
                { id: 'online', label: `Online (${summary.online})` },
                { id: 'active', label: `Active (${summary.active})` },
                { id: 'disabled', label: `Off (${summary.disabled})` },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                  filter === f.id
                    ? 'bg-[#090909] text-[#D4AF37]'
                    : 'text-[#090909]/65 dark:text-[#FFFFFF]/65 hover:text-[#090909] dark:hover:text-[#FFFFFF]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {controllableDevices.length > 0 && (
            <button
              type="button"
              disabled={bulkBusy}
              onClick={() => void handleToggleAll()}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors disabled:opacity-50 whitespace-nowrap ${
                anyOtherActive
                  ? 'border-[#DC2626]/50 bg-[#DC2626]/10 text-[#DC2626] hover:bg-[#DC2626] hover:text-[#FFFFFF]'
                  : 'border-[#16A34A]/50 bg-[#16A34A]/10 text-[#16A34A] hover:bg-[#16A34A] hover:text-[#FFFFFF]'
              }`}
            >
              {anyOtherActive ? (
                <>
                  <PowerOff className="h-3.5 w-3.5" />
                  {bulkBusy ? 'Turning Off…' : 'Turn Off All'}
                </>
              ) : (
                <>
                  <Power className="h-3.5 w-3.5" />
                  {bulkBusy ? 'Turning On…' : 'Turn On All'}
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => void refreshAdminDevices()}
            disabled={adminDevicesLoading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#090909]/15 dark:border-[#FFFFFF]/15 px-3 py-2 text-xs font-medium text-[#090909] dark:text-[#FFFFFF] hover:border-[#D4AF37]"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 text-[#D4AF37] ${adminDevicesLoading ? 'animate-spin' : ''}`}
            />
            Refresh
          </button>
        </div>
      </div>

      {/* Devices List */}
      <div className="overflow-hidden rounded-2xl border border-[#090909]/12 dark:border-[#FFFFFF]/12 bg-[#FFFFFF] dark:bg-[#121212]">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[740px] text-left text-xs">
            <thead>
              <tr className="border-b border-[#090909]/10 dark:border-[#FFFFFF]/10 bg-[#090909]/[0.03] dark:bg-[#181818] text-[11px] font-semibold uppercase tracking-wider text-[#090909]/60 dark:text-[#FFFFFF]/60">
                <th className="px-4 py-3">Device</th>
                <th className="px-4 py-3">Platform</th>
                <th className="px-4 py-3">Workspace</th>
                <th className="px-4 py-3">Presence</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Real-Time Control</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#090909]/8 dark:divide-[#FFFFFF]/8">
              {filteredDevices.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-10 text-center text-xs text-[#090909]/55 dark:text-[#FFFFFF]/55"
                  >
                    {devices.length === 0
                      ? 'No devices registered yet. Any Windows app, Android app, or browser that opens Atelier will appear here automatically.'
                      : 'No devices match your search or filter.'}
                  </td>
                </tr>
              ) : (
                filteredDevices.map((dev) => {
                  const { label, Icon } = getPlatformMeta(dev.platform);
                  const isSelf = dev.id === currentDeviceId;
                  const isDisabled = dev.status === 'disabled';
                  const isBusy = busyId === dev.id;
                  const confirmingDelete = confirmDeleteId === dev.id;

                  return (
                    <tr
                      key={dev.id}
                      className="transition-colors hover:bg-[#090909]/[0.02] dark:hover:bg-[#FFFFFF]/[0.03]"
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#D4AF37]/35 bg-[#D4AF37]/10 text-[#D4AF37]">
                            <Icon className="h-4 w-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-semibold text-[#090909] dark:text-[#FFFFFF] truncate">
                                {dev.deviceName}
                              </span>
                              {isSelf && (
                                <span className="rounded bg-[#D4AF37]/20 px-1.5 py-0.5 text-[10px] font-bold text-[#9A7812] dark:text-[#D4AF37]">
                                  This Device
                                </span>
                              )}
                            </div>
                            <p className="font-mono text-[10px] text-[#090909]/50 dark:text-[#FFFFFF]/50">
                              ID: {dev.id.slice(0, 14)}… · v{dev.appVersion}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3">
                        <p className="font-medium text-[#090909] dark:text-[#FFFFFF]">{label}</p>
                        <p className="text-[10px] capitalize text-[#090909]/55 dark:text-[#FFFFFF]/55">
                          {dev.appMode === 'admin' ? 'Admin Console' : 'Company App'}
                        </p>
                      </td>

                      <td className="px-4 py-3 text-[#090909]/85 dark:text-[#FFFFFF]/85">
                        {dev.companyName || (
                          <span className="text-[#090909]/45 dark:text-[#FFFFFF]/45">
                            Sign-In Screen
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3">
                        {dev.online ? (
                          <span className="inline-flex items-center gap-1.5 font-semibold text-[#16A34A]">
                            <Wifi className="h-3.5 w-3.5" />
                            Online
                          </span>
                        ) : (
                          <span className="text-[#090909]/55 dark:text-[#FFFFFF]/55">
                            Offline · {formatRelativeTime(dev.lastSeenAt)}
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1.5 font-semibold ${
                            isDisabled ? 'text-[#DC2626]' : 'text-[#16A34A]'
                          }`}
                        >
                          <span
                            className={`h-2 w-2 rounded-full ${
                              isDisabled ? 'bg-[#DC2626]' : 'bg-[#16A34A]'
                            }`}
                          />
                          {isDisabled ? 'Turned Off' : 'Active'}
                        </span>
                      </td>

                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-2">
                          {isSelf ? (
                            <span className="text-[11px] font-medium text-[#090909]/45 dark:text-[#FFFFFF]/45">
                              Protected (Current Admin)
                            </span>
                          ) : confirmingDelete ? (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleDelete(dev)}
                                className="rounded-lg bg-[#DC2626] px-2.5 py-1.5 text-[11px] font-semibold text-[#FFFFFF] hover:bg-[#B91C1C] disabled:opacity-50"
                              >
                                {isBusy ? 'Removing…' : 'Confirm Delete'}
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setConfirmDeleteId(null)}
                                className="rounded-lg border border-[#090909]/20 dark:border-[#FFFFFF]/20 px-2.5 py-1.5 text-[11px] font-medium text-[#090909] dark:text-[#FFFFFF]"
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleToggle(dev)}
                                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors disabled:opacity-50 ${
                                  isDisabled
                                    ? 'border-[#16A34A]/50 bg-[#16A34A]/10 text-[#16A34A] hover:bg-[#16A34A] hover:text-[#FFFFFF]'
                                    : 'border-[#DC2626]/45 bg-[#DC2626]/10 text-[#DC2626] hover:bg-[#DC2626] hover:text-[#FFFFFF]'
                                }`}
                              >
                                {isDisabled ? (
                                  <>
                                    <Power className="h-3 w-3" />
                                    Turn On
                                  </>
                                ) : (
                                  <>
                                    <PowerOff className="h-3 w-3" />
                                    Turn Off
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setConfirmDeleteId(dev.id)}
                                aria-label={`Delete ${dev.deviceName}`}
                                className="inline-flex items-center gap-1 rounded-lg border border-[#090909]/15 dark:border-[#FFFFFF]/15 px-2.5 py-1.5 text-[11px] font-semibold text-[#090909]/75 dark:text-[#FFFFFF]/75 hover:border-[#DC2626] hover:text-[#DC2626] disabled:opacity-50"
                              >
                                <Trash2 className="h-3 w-3" />
                                Delete
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
