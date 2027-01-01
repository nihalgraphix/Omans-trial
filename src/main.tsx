import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';
import { classifyMapsErrorMessage, type MapsRuntimeErrorReason } from './utils/mapLocation';

const OFFLINE_SHELL_CACHE = 'omans-offline-shell-v3';
const OFFLINE_RUNTIME_CACHE = 'omans-offline-runtime-v3';

if (typeof performance !== 'undefined' && typeof performance.setResourceTimingBufferSize === 'function') {
  performance.setResourceTimingBufferSize(2000);
}

const warmedOfflineUrls = new Set<string>();
let offlineWarmInFlight = false;

function collectOfflineWarmUrls(): string[] {
  const urls = new Set<string>([
    '/',
    '/index.html',
    '/manifest.webmanifest',
    '/pwa-192x192.png',
    '/pwa-512x512.png',
    '/apple-touch-icon.png',
    '/brand-logo.png',
    window.location.href,
  ]);

  if (typeof performance !== 'undefined' && typeof performance.getEntriesByType === 'function') {
    const entries = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
    for (const entry of entries) {
      if (!entry?.name) continue;
      if (
        entry.name.includes('__online_probe') ||
        entry.name.includes('/api/') ||
        entry.name.includes('/sw') ||
        entry.name.includes('/dev-sw')
      ) {
        continue;
      }
      try {
        const parsed = new URL(entry.name, window.location.origin);
        if (
          parsed.origin === window.location.origin ||
          parsed.hostname === 'fonts.googleapis.com' ||
          parsed.hostname === 'fonts.gstatic.com'
        ) {
          urls.add(parsed.href);
        }
      } catch {
        // Ignore invalid resource URLs
      }
    }
  }

  return Array.from(urls);
}

async function warmOfflineCachesDirectly(): Promise<void> {
  if (
    offlineWarmInFlight ||
    typeof window === 'undefined' ||
    !('caches' in window) ||
    (typeof navigator !== 'undefined' && !navigator.onLine)
  ) {
    return;
  }

  offlineWarmInFlight = true;
  try {
    const [shellCache, runtimeCache] = await Promise.all([
      window.caches.open(OFFLINE_SHELL_CACHE),
      window.caches.open(OFFLINE_RUNTIME_CACHE),
    ]);

    // Cache the root HTML app shell immediately if not yet cached
    const existingShell = await shellCache.match('/', { ignoreVary: true });
    if (!existingShell) {
      try {
        const shellRes = await fetch('/', { cache: 'force-cache', credentials: 'same-origin' });
        if (shellRes.ok) {
          await shellCache.put('/', shellRes.clone());
          await shellCache.put('/index.html', shellRes.clone());
        }
      } catch {
        // Ignore transient network errors
      }
    }

    const urls = collectOfflineWarmUrls();
    const sameOriginUrls = urls.filter((raw) => {
      if (warmedOfflineUrls.has(raw)) return false;
      try {
        const parsed = new URL(raw, window.location.origin);
        return (
          parsed.origin === window.location.origin &&
          parsed.pathname !== '/' &&
          parsed.pathname !== '/index.html'
        );
      } catch {
        return false;
      }
    });

    // Warm same-origin scripts, modules, stylesheets, and assets from HTTP cache
    const batchSize = 24;
    for (let i = 0; i < sameOriginUrls.length; i += batchSize) {
      const slice = sameOriginUrls.slice(i, i + batchSize);
      await Promise.allSettled(
        slice.map(async (targetUrl) => {
          const hit = await runtimeCache.match(targetUrl, { ignoreVary: true });
          if (hit) {
            warmedOfflineUrls.add(targetUrl);
            return;
          }
          const res = await fetch(targetUrl, {
            cache: 'force-cache',
            credentials: 'same-origin',
          });
          if (res.ok && res.status !== 206) {
            await runtimeCache.put(targetUrl, res.clone());
            warmedOfflineUrls.add(targetUrl);
          }
        })
      );
    }

    // Also forward full list (including Google Fonts) to SW if active
    const worker = navigator.serviceWorker?.controller;
    if (worker) {
      worker.postMessage({ type: 'WARM_OFFLINE_CACHE', urls });
    }
  } catch {
    // Ignore storage quota or private browsing CacheStorage restrictions
  } finally {
    offlineWarmInFlight = false;
  }
}

// Register PWA service worker for offline asset precaching and fast repeat loads
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  const scheduleIdleOfflineWarm = () => {
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    };
    if (typeof win.requestIdleCallback === 'function') {
      win.requestIdleCallback(() => void warmOfflineCachesDirectly(), { timeout: 3000 });
    } else {
      window.setTimeout(() => void warmOfflineCachesDirectly(), 2500);
    }
  };

  registerSW({
    immediate: true,
    onRegisteredSW(_swUrl, registration) {
      if (registration?.active && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
        registration.active.postMessage({
          type: 'WARM_OFFLINE_CACHE',
          urls: collectOfflineWarmUrls(),
        });
      }
      scheduleIdleOfflineWarm();
    },
    onRegisterError(error) {
      console.warn('Service worker registration skipped:', error);
    },
  });

  if (document.readyState === 'complete') {
    scheduleIdleOfflineWarm();
  } else {
    window.addEventListener('load', scheduleIdleOfflineWarm, { once: true });
  }

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    scheduleIdleOfflineWarm();
  });
}

type GmpErrorWindow = Window & {
  gm_authFailure?: () => void;
  __gmpRuntimeErrorReason?: MapsRuntimeErrorReason;
};

function notifyMapsRuntimeError(reason: MapsRuntimeErrorReason) {
  const win = window as GmpErrorWindow;
  if (!win.__gmpRuntimeErrorReason || reason === 'billing') {
    win.__gmpRuntimeErrorReason = reason;
  }
  window.dispatchEvent(new CustomEvent('gmp-maps-error', { detail: { reason } }));
  window.dispatchEvent(new CustomEvent('gmp-quota-exceeded', { detail: { reason } }));
}

// Tier 1 Google Maps Platform error & quota guard
(window as GmpErrorWindow).gm_authFailure = () => {
  notifyMapsRuntimeError('auth');
};

const origConsoleError = console.error;
console.error = (...args: unknown[]) => {
  origConsoleError.apply(console, args);
  const msg = args.map((a) => String(a)).join(' ');
  const reason = classifyMapsErrorMessage(msg);
  if (reason) {
    notifyMapsRuntimeError(reason);
  }
};

createRoot(document.getElementById('root')!).render(<App />);
