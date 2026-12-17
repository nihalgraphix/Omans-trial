import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        aria-label="Install Oman's App"
        title="Install App"
        className={`inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] text-xs font-semibold hover:opacity-95 transition-opacity shrink-0 ${
          compact ? 'min-h-[40px] px-3 sm:px-3.5' : 'px-4 py-2'
        }`}
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span className={compact ? 'hidden sm:inline' : ''}>Install App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          aria-label="Install on iOS"
          title="Install on iOS"
          className={`inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:border-[var(--accent)] text-xs font-semibold transition-colors shrink-0 ${
            compact ? 'min-h-[40px] px-3 sm:px-3.5' : 'px-3.5 py-1.5'
          }`}
        >
          <Download className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
          <span className={compact ? 'hidden sm:inline' : ''}>Install App</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
            <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#191B20] border border-[#E9EBEF] dark:border-[#30333A] shadow-2xl p-6 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-base font-semibold">Install Oman&apos;s on iPhone / iPad</h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close install instructions"
                  className="w-8 h-8 rounded-lg border border-[#E9EBEF] dark:border-[#30333A] flex items-center justify-center text-[#858B95] hover:text-[#17191C] dark:hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="space-y-2.5 text-sm text-[#5B606A] dark:text-[#C4C8D0]">
                <li className="flex items-start gap-2">
                  <span className="font-semibold text-[var(--accent)]">1.</span>
                  <span>
                    Tap the <strong className="inline-flex items-center gap-1 text-[#17191C] dark:text-white"><Share className="w-3.5 h-3.5" /> Share</strong> button in Safari&apos;s toolbar.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-semibold text-[var(--accent)]">2.</span>
                  <span>
                    Scroll down and tap <strong className="text-[#17191C] dark:text-white">Add to Home Screen</strong>.
                  </span>
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] py-2.5 text-xs font-semibold hover:opacity-95"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
