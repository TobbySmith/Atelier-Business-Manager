import React, { useEffect, useState } from 'react';
import { DownloadCloud, Loader2, RefreshCw, X } from 'lucide-react';

interface DesktopUpdateState {
  status: 'idle' | 'checking' | 'downloading' | 'ready' | 'up_to_date' | 'error';
  currentVersion?: string;
  currentCommit?: string;
  currentBuiltAt?: string;
  source?: 'ota' | 'bundled';
  availableVersion?: string | null;
  availableCommit?: string | null;
  availableBuiltAt?: string | null;
  lastCheckedAt?: string | null;
  error?: string | null;
}

interface AtelierDesktopBridge {
  isStandalone?: boolean;
  getUpdateState?: () => Promise<DesktopUpdateState>;
  checkForUpdates?: () => Promise<DesktopUpdateState>;
  applyUpdateNow?: () => Promise<{ ok: boolean; error?: string }>;
  onUpdateState?: (cb: (state: DesktopUpdateState) => void) => () => void;
}

function getBridge(): AtelierDesktopBridge | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as unknown as { atelierDesktop?: AtelierDesktopBridge }).atelierDesktop;
}

export const DesktopUpdateBanner: React.FC = () => {
  const [state, setState] = useState<DesktopUpdateState | null>(null);
  const [applying, setApplying] = useState(false);
  const [dismissedCommit, setDismissedCommit] = useState<string | null>(null);
  const [applyError, setApplyError] = useState<string | null>(null);

  useEffect(() => {
    const bridge = getBridge();
    if (!bridge || !bridge.getUpdateState || !bridge.onUpdateState) return;
    let active = true;
    void bridge.getUpdateState().then((initial) => {
      if (active && initial) setState(initial);
    });
    const unsubscribe = bridge.onUpdateState((next) => {
      if (active && next) setState(next);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  if (!state) return null;
  if (state.status !== 'downloading' && state.status !== 'ready') return null;
  if (state.status === 'ready' && dismissedCommit && dismissedCommit === state.availableCommit) {
    return null;
  }

  const handleApply = async () => {
    const bridge = getBridge();
    if (!bridge?.applyUpdateNow || applying) return;
    setApplying(true);
    setApplyError(null);
    const res = await bridge.applyUpdateNow();
    if (!res.ok) {
      setApplyError(res.error || 'Could not apply update.');
      setApplying(false);
    }
  };

  return (
    <div
      role="status"
      className="no-print fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] lg:bottom-5 left-3 right-3 sm:left-auto sm:right-5 z-[60] max-w-sm rounded-xl border border-[#D4AF37]/80 bg-[#090909]/95 px-4 py-3 text-xs text-[#FFFFFF] shadow-2xl backdrop-blur"
    >
      {state.status === 'downloading' ? (
        <div className="flex items-center gap-2.5">
          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#D4AF37]" />
          <div className="min-w-0">
            <p className="font-semibold text-[#FFFFFF]">Downloading live update…</p>
            <p className="truncate text-[11px] text-[#FFFFFF]/65">
              v{state.availableVersion || state.currentVersion}
              {state.availableCommit ? ` (${state.availableCommit})` : ''}
            </p>
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          <div className="flex items-start gap-2.5">
            <DownloadCloud className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF37]" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-[#FFFFFF]">Live update ready</p>
              <p className="text-[11px] text-[#FFFFFF]/70">
                v{state.availableVersion || state.currentVersion}
                {state.availableCommit ? ` (${state.availableCommit})` : ''} verified — reload to apply without re-running the installer.
              </p>
              {applyError && (
                <p className="mt-1 text-[11px] text-[#FCA5A5]">{applyError}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setDismissedCommit(state.availableCommit || 'dismissed')}
              className="rounded p-0.5 text-[#FFFFFF]/55 hover:text-[#FFFFFF]"
              aria-label="Dismiss update banner"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setDismissedCommit(state.availableCommit || 'dismissed')}
              className="rounded-lg border border-[#FFFFFF]/15 px-2.5 py-1.5 text-[11px] font-medium text-[#FFFFFF]/75 hover:border-[#FFFFFF]/35"
            >
              Later
            </button>
            <button
              type="button"
              onClick={() => void handleApply()}
              disabled={applying}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#D4AF37] px-3 py-1.5 text-[11px] font-semibold text-[#090909] hover:bg-[#E5C158] disabled:opacity-60"
            >
              {applying ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <RefreshCw className="h-3 w-3" />
              )}
              {applying ? 'Updating…' : 'Update & Reload'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
