import { useEffect, useState } from 'react';
import { buildOnlineProbeUrl } from '../utils/offlineReconnect';

export const CONNECTIVITY_ONLINE_EVENT = 'app-connectivity-online';

async function probeNetworkReachability(timeoutMs = 4000): Promise<boolean> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return false;
  }
  if (typeof fetch === 'undefined' || typeof window === 'undefined') {
    return true;
  }
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(buildOnlineProbeUrl(), {
      method: 'HEAD',
      cache: 'no-store',
      signal: controller.signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    window.clearTimeout(timeoutId);
  }
}

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    let active = true;
    let consecutiveFailures = 0;

    const verifyOnline = async () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        consecutiveFailures = 0;
        if (active) setIsOnline(false);
        return;
      }
      const reachable = await probeNetworkReachability();
      if (!active) return;
      if (reachable) {
        consecutiveFailures = 0;
        setIsOnline(true);
      } else {
        consecutiveFailures += 1;
        // Guard against transient slow responses or tab-wake stalls before flashing offline banner
        if (consecutiveFailures >= 2) {
          setIsOnline(false);
        }
      }
    };

    const handleOnline = () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      void verifyOnline();
    };

    const handleOffline = () => {
      if (active) setIsOnline(false);
    };

    const handleConfirmedOnline = () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      if (active) setIsOnline(true);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void verifyOnline();
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener(CONNECTIVITY_ONLINE_EVENT, handleConfirmedOnline);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    // Run an initial check so offline SW-cached boots or "connected without internet" states show immediately
    void verifyOnline();

    // Quiet heartbeat when tab is visible so Wi-Fi/hotspot drops without navigator.onLine change are caught
    const heartbeatId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void verifyOnline();
      }
    }, 10000);

    return () => {
      active = false;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener(CONNECTIVITY_ONLINE_EVENT, handleConfirmedOnline);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.clearInterval(heartbeatId);
    };
  }, []);

  return isOnline;
}
