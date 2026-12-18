import React, { useState } from 'react';
import { ExternalLink, MonitorDown, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { SYSTEM_LOGO_URL } from '../utils/storage';

interface PWAInstallButtonProps {
  variant?: 'sidebar' | 'header' | 'card';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'header' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [guideOpen, setGuideOpen] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setGuideOpen(true);
  };

  const buttonClasses =
    variant === 'sidebar'
      ? 'w-full flex items-center justify-center gap-2 rounded-xl border border-[#D4AF37]/60 bg-[#D4AF37]/10 px-3.5 py-2.5 text-xs font-semibold text-[#D4AF37] transition-colors hover:bg-[#D4AF37] hover:text-[#090909] whitespace-nowrap'
      : variant === 'card'
      ? 'inline-flex items-center gap-2 rounded-xl bg-[#D4AF37] px-4 py-2.5 text-xs font-semibold text-[#090909] shadow-sm transition-colors hover:bg-[#090909] hover:text-[#D4AF37] dark:hover:bg-[#FFFFFF] dark:hover:text-[#090909] whitespace-nowrap shrink-0'
      : 'inline-flex items-center gap-1.5 rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 bg-[#FFFFFF] dark:bg-[#121212] px-3.5 py-2 text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] transition-colors hover:border-[#D4AF37] hover:bg-[#090909] hover:text-[#D4AF37] dark:hover:bg-[#D4AF37] dark:hover:text-[#090909] whitespace-nowrap shrink-0';

  const isInIframe = typeof window !== 'undefined' && window.self !== window.top;

  return (
    <>
      <button type="button" onClick={handleClick} className={buttonClasses}>
        <MonitorDown className="h-3.5 w-3.5 shrink-0" />
        <span>Install App</span>
      </button>

      {guideOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#090909]/65 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="install-guide-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#D4AF37]/50 bg-[#FFFFFF] dark:bg-[#121212] p-6 text-[#090909] dark:text-[#FFFFFF] shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-[#090909]/10 dark:border-[#FFFFFF]/12 pb-4">
              <div className="flex items-center gap-3">
                <img
                  src={SYSTEM_LOGO_URL}
                  alt="Atelier Business Manager"
                  referrerPolicy="no-referrer"
                  className="h-10 w-10 rounded-xl border border-[#D4AF37]/60 object-contain p-0.5 bg-[#090909]"
                />
                <div>
                  <h3 id="install-guide-title" className="text-base font-bold text-[#090909] dark:text-[#FFFFFF]">
                    Install Atelier Business Manager
                  </h3>
                  <p className="text-xs text-[#090909]/60 dark:text-[#FFFFFF]/60">
                    Run as a standalone computer or mobile app
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                className="rounded-lg p-1.5 text-[#090909]/60 dark:text-[#FFFFFF]/60 hover:bg-[#090909]/5 dark:hover:bg-[#FFFFFF]/10 hover:text-[#090909] dark:hover:text-[#FFFFFF]"
                aria-label="Close installation guide"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-sm text-[#090909]/80 dark:text-[#FFFFFF]/80">
              {isIOS ? (
                <ol className="list-decimal space-y-2 pl-5">
                  <li>
                    Tap the <strong>Share</strong> icon in your Safari toolbar.
                  </li>
                  <li>
                    Scroll down and select <strong>Add to Home Screen</strong>.
                  </li>
                </ol>
              ) : (
                <ol className="list-decimal space-y-2 pl-5">
                  {isInIframe && (
                    <li>
                      Open the app in its own browser tab first (browsers only show the desktop install prompt outside embedded preview frames).
                    </li>
                  )}
                  <li>
                    In <strong>Google Chrome</strong> or <strong>Microsoft Edge</strong> on your computer, click the <strong>Install icon</strong> in the right side of the address bar, or open the browser menu and select <strong>Cast, save, and share → Install Atelier Business Manager</strong>.
                  </li>
                  <li>
                    Once installed, it launches in its own desktop window and works offline using your saved LocalStorage data.
                  </li>
                </ol>
              )}
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-end gap-2.5">
              {isInIframe && (
                <a
                  href={typeof window !== 'undefined' ? window.location.href : '/'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#D4AF37] px-4 py-2 text-xs font-semibold text-[#090909] hover:bg-[#090909] hover:text-[#D4AF37] dark:hover:bg-[#FFFFFF] dark:hover:text-[#090909] transition-colors whitespace-nowrap"
                >
                  Open in Browser Tab
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                className="rounded-xl border border-[#090909]/20 dark:border-[#FFFFFF]/20 px-4 py-2 text-xs font-semibold text-[#090909] dark:text-[#FFFFFF] hover:border-[#090909] dark:hover:border-[#D4AF37]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
