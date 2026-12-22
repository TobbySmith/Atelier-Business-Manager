import React, { useEffect, useState } from 'react';
import { PowerOff, RefreshCw, ShieldAlert } from 'lucide-react';
import type { DeviceAppMode } from '../types/platform';
import {
  sendDeviceHeartbeat,
  subscribeDeviceControl,
} from '../utils/deviceIdentity';
import { isOfflineStandaloneMode } from '../utils/standaloneStore';
import { ADMIN_LOGO_URL, SYSTEM_LOGO_URL } from '../utils/storage';

interface DeviceStatusGuardProps {
  appMode: DeviceAppMode;
  companyId?: string | null;
  companyName?: string | null;
  onRevoked?: () => void;
  children: React.ReactNode;
}

export const DeviceStatusGuard: React.FC<DeviceStatusGuardProps> = ({
  appMode,
  companyId,
  companyName,
  onRevoked,
  children,
}) => {
  const [blockedState, setBlockedState] = useState<'none' | 'disabled' | 'deleted'>('none');
  const [checking, setChecking] = useState(false);

  const runCheck = async () => {
    if (isOfflineStandaloneMode()) return;
    setChecking(true);
    try {
      const res = await sendDeviceHeartbeat({
        appMode,
        companyId: companyId || null,
        companyName: companyName || null,
      });
      if (res.status === 'disabled') {
        setBlockedState('disabled');
      } else if (res.status === 'deleted') {
        setBlockedState('deleted');
        if (onRevoked) onRevoked();
      } else if (res.status === 'active') {
        setBlockedState('none');
      }
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    if (isOfflineStandaloneMode()) return;
    const unsubscribe = subscribeDeviceControl((detail) => {
      if (detail.action === 'disabled') {
        setBlockedState('disabled');
      } else if (detail.action === 'deleted') {
        setBlockedState('deleted');
        if (onRevoked) onRevoked();
      } else if (detail.action === 'active') {
        setBlockedState('none');
      }
    });
    return unsubscribe;
  }, [onRevoked]);

  useEffect(() => {
    if (isOfflineStandaloneMode()) return;
    void runCheck();
    const intervalMs = 5_000;
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'hidden' || blockedState !== 'none') {
        void runCheck();
      }
    }, intervalMs);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void runCheck();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appMode, companyId, companyName, blockedState]);

  if (blockedState === 'disabled' || blockedState === 'deleted') {
    const isDeleted = blockedState === 'deleted';
    return (
      <div className="fixed inset-0 z-[100] flex min-h-[100dvh] items-center justify-center bg-[#090909] px-4 py-8 text-[#FFFFFF]">
        <div className="w-full max-w-md rounded-3xl border border-[#DC2626]/50 bg-[#121212] p-7 text-center shadow-2xl">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[#DC2626]/50 bg-[#DC2626]/15 text-[#F87171]">
            {isDeleted ? (
              <ShieldAlert className="h-7 w-7" />
            ) : (
              <PowerOff className="h-7 w-7" />
            )}
          </div>
          <img
            src={appMode === 'admin' ? ADMIN_LOGO_URL : SYSTEM_LOGO_URL}
            alt={appMode === 'admin' ? 'Atelier Admin Console' : 'Atelier Business Manager'}
            className="mx-auto mt-4 h-10 w-10 rounded-xl border border-[#D4AF37]/50 bg-[#090909] object-contain p-0.5"
          />
          <h1 className="mt-4 font-display text-2xl font-bold text-[#FFFFFF]">
            {isDeleted ? 'Device Removed' : 'Device Turned Off'}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#FFFFFF]/70">
            {isDeleted
              ? 'This device has been removed from Atelier Business Manager by your administrator. Access on this installation has been revoked.'
              : 'This device has been temporarily turned off by your administrator. Please contact your administrator to turn it back on.'}
          </p>
          {!isDeleted && (
            <button
              type="button"
              disabled={checking}
              onClick={() => void runCheck()}
              className="mt-6 inline-flex items-center justify-center gap-2 rounded-xl bg-[#D4AF37] px-5 py-2.5 text-xs font-bold text-[#090909] transition-colors hover:bg-[#FFFFFF] disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
              <span>{checking ? 'Checking Status…' : 'Check Again'}</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  return <>{children}</>;
};
