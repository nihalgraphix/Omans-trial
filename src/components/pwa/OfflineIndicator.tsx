import React, { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import {
  DEFAULT_RECONNECT_INTERVAL_SECONDS,
  formatOfflineReconnectMessage,
  stepReconnectCountdown,
} from '../../utils/offlineReconnect';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  const [countdown, setCountdown] = useState<number>(DEFAULT_RECONNECT_INTERVAL_SECONDS);

  useEffect(() => {
    if (isOnline) {
      setCountdown(DEFAULT_RECONNECT_INTERVAL_SECONDS);
      return;
    }

    setCountdown(DEFAULT_RECONNECT_INTERVAL_SECONDS);
    let cancelled = false;

    const tryReconnect = async () => {
      if (cancelled || typeof navigator === 'undefined' || !navigator.onLine) {
        return;
      }
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 2000);
      try {
        const res = await fetch('/manifest.webmanifest', {
          method: 'HEAD',
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!cancelled && res.ok) {
          window.dispatchEvent(new Event('online'));
        }
      } catch {
        // Still offline; timer will count down again.
      } finally {
        window.clearTimeout(timeoutId);
      }
    };

    const intervalId = window.setInterval(() => {
      setCountdown((prev) => {
        const { nextSeconds, shouldProbe } = stepReconnectCountdown(
          prev,
          DEFAULT_RECONNECT_INTERVAL_SECONDS
        );
        if (shouldProbe) {
          void tryReconnect();
        }
        return nextSeconds;
      });
    }, 1000);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [isOnline]);

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      data-offline-countdown={countdown}
      className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom,0px))] md:bottom-4 left-3 right-3 sm:left-4 sm:right-auto md:left-auto md:right-4 z-50 flex items-center justify-center sm:justify-start gap-2 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-semibold text-white shadow-lg"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>{formatOfflineReconnectMessage(countdown)}</span>
    </div>
  );
};
