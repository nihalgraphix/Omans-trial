// Offline App-Shell & Runtime Module Caching Worker (Dev + Production PWA Support)
// Imported via VitePWA workbox.importScripts so both dev-sw.js and dist/sw.js serve full offline loads.

const OFFLINE_SHELL_CACHE = 'omans-offline-shell-v3';
const OFFLINE_RUNTIME_CACHE = 'omans-offline-runtime-v3';
const VALID_CACHES = new Set([OFFLINE_SHELL_CACHE, OFFLINE_RUNTIME_CACHE]);

const CORE_SHELL_URLS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/apple-touch-icon.png',
  '/brand-logo.png',
];

function isProbeOrBypassedUrl(url) {
  if (url.searchParams.has('__online_probe')) return true;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/__/')) return true;
  if (
    url.pathname === '/sw.js' ||
    url.pathname === '/dev-sw.js' ||
    url.pathname === '/sw-offline.js' ||
    url.pathname === '/sw-notifications.js' ||
    url.pathname.startsWith('/workbox-')
  ) {
    return true;
  }
  return false;
}

function isWarmableUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl, self.location.origin);
    if (isProbeOrBypassedUrl(parsed)) return false;
    if (parsed.origin === self.location.origin) return true;
    if (
      parsed.hostname === 'fonts.googleapis.com' ||
      parsed.hostname === 'fonts.gstatic.com'
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

async function safeCachePut(cacheName, key, response) {
  if (!response || response.status === 206) return;
  if (!response.ok && response.type !== 'opaque') return;
  try {
    const cache = await caches.open(cacheName);
    await cache.put(key, response.clone());
  } catch {
    // Ignore quota or transient CacheStorage write errors
  }
}

async function warmUrls(urls) {
  if (!Array.isArray(urls) || urls.length === 0) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  const uniqueUrls = Array.from(new Set(urls.filter(isWarmableUrl))).slice(0, 200);
  const runtimeCache = await caches.open(OFFLINE_RUNTIME_CACHE);
  const shellCache = await caches.open(OFFLINE_SHELL_CACHE);

  const batchSize = 6;
  for (let i = 0; i < uniqueUrls.length; i += batchSize) {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) break;
    const slice = uniqueUrls.slice(i, i + batchSize);
    await Promise.allSettled(
      slice.map(async (targetUrl) => {
        try {
          const parsed = new URL(targetUrl, self.location.origin);
          const isRootDoc =
            parsed.origin === self.location.origin &&
            (parsed.pathname === '/' || parsed.pathname === '/index.html') &&
            !parsed.search;
          const targetCache = isRootDoc ? shellCache : runtimeCache;
          const existing =
            (await targetCache.match(targetUrl, { ignoreVary: true })) ||
            (await caches.match(targetUrl, { ignoreVary: true }));
          if (existing) return;

          const req = new Request(targetUrl, {
            method: 'GET',
            cache: 'force-cache',
            mode: parsed.origin === self.location.origin ? 'same-origin' : 'cors',
            credentials: parsed.origin === self.location.origin ? 'same-origin' : 'omit',
          });
          const res = await fetchWithTimeout(req, 3500);
          if (res && (res.ok || res.type === 'opaque') && res.status !== 206) {
            await targetCache.put(targetUrl, res.clone());
            if (isRootDoc) {
              await targetCache.put('/', res.clone());
              await targetCache.put('/index.html', res.clone());
            }
          }
        } catch {
          // Skip individual asset errors during opportunistic offline warming
        }
      })
    );
    await new Promise((resolve) => setTimeout(resolve, 35));
  }
}

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    (async () => {
      const shellCache = await caches.open(OFFLINE_SHELL_CACHE);
      await Promise.allSettled(
        CORE_SHELL_URLS.map(async (url) => {
          try {
            const res = await fetch(url, { cache: 'reload' });
            if (res && res.ok) {
              await shellCache.put(url, res.clone());
            }
          } catch {
            // Offline during install; ignore gracefully
          }
        })
      );
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const keys = await caches.keys();
        await Promise.all(
          keys
            .filter((k) => k.startsWith('omans-offline-') && !VALID_CACHES.has(k))
            .map((k) => caches.delete(k))
        );
      } catch {
        // Ignore cleanup errors
      }
      await self.clients.claim();
    })()
  );
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || typeof data !== 'object') return;
  if (data.type === 'WARM_OFFLINE_CACHE' && Array.isArray(data.urls)) {
    event.waitUntil(warmUrls(data.urls));
  }
});

async function matchCachedNavigation(request) {
  const exactMatch = await caches.match(request, { ignoreVary: true });
  if (exactMatch) return exactMatch;

  const shellCache = await caches.open(OFFLINE_SHELL_CACHE);
  const rootShell =
    (await shellCache.match('/', { ignoreVary: true })) ||
    (await shellCache.match('/index.html', { ignoreSearch: true, ignoreVary: true })) ||
    (await shellCache.match(request, { ignoreSearch: true, ignoreVary: true }));
  if (rootShell) return rootShell;

  return (
    (await caches.match('/', { ignoreVary: true })) ||
    (await caches.match('/index.html', { ignoreSearch: true, ignoreVary: true })) ||
    (await caches.match(request, { ignoreSearch: true, ignoreVary: true }))
  );
}

async function fetchWithTimeout(request, timeoutMs) {
  if (typeof AbortController === 'undefined') {
    return fetch(request);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(request, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

const HASHED_ASSET_RE =
  /^\/assets\/.+-[A-Za-z0-9_-]{6,}\.(?:js|mjs|css|woff2?|png|jpe?g|webp|gif|svg)$/i;
const STATIC_IMAGE_RE = /\.(?:png|jpe?g|webp|gif|svg|ico)$/i;

function isHashedImmutableAsset(url) {
  return HASHED_ASSET_RE.test(url.pathname);
}

function isStaticImageAsset(url) {
  return STATIC_IMAGE_RE.test(url.pathname);
}

function isProbablyOnline() {
  return typeof navigator === 'undefined' || navigator.onLine !== false;
}

function isHtmlResponse(response) {
  const ct = response?.headers?.get('content-type') || '';
  return ct.includes('text/html');
}

function handleNavigationRequest(request, event) {
  return (async () => {
    const cachedFallback = await matchCachedNavigation(request);

    // True offline: instant 0ms app shell
    if (!isProbablyOnline() && cachedFallback) {
      return cachedFallback;
    }

    // Online: short Network-First so new deployments never serve stale HTML with broken chunk hashes,
    // while lie-fi/flaky connections still fall back to cache quickly (1.8s max).
    try {
      const networkResponse = await fetchWithTimeout(request, cachedFallback ? 1800 : 6000);
      if (networkResponse && networkResponse.ok && isHtmlResponse(networkResponse)) {
        const cacheTask = Promise.all([
          safeCachePut(OFFLINE_SHELL_CACHE, request, networkResponse),
          safeCachePut(OFFLINE_SHELL_CACHE, '/', networkResponse),
          safeCachePut(OFFLINE_SHELL_CACHE, '/index.html', networkResponse),
        ]);
        if (event && typeof event.waitUntil === 'function') {
          event.waitUntil(cacheTask);
        }
      }
      return networkResponse;
    } catch {
      if (cachedFallback) return cachedFallback;
      return new Response(
        '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Oman\'s — Offline</title></head><body style="font-family:system-ui,-apple-system,sans-serif;padding:32px;text-align:center;color:#17191C"><h2>You are offline</h2><p style="color:#6B7280">Open the app once while connected to save your recent catalog and workspace data for offline use.</p></body></html>',
        { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
      );
    }
  })();
}

async function matchCachedRuntime(request, allowIgnoreSearch) {
  const runtimeCache = await caches.open(OFFLINE_RUNTIME_CACHE);
  const cachedExact =
    (await runtimeCache.match(request, { ignoreVary: true })) ||
    (await caches.match(request, { ignoreVary: true }));
  if (cachedExact) return cachedExact;

  if (!allowIgnoreSearch) return null;

  const url = new URL(request.url);
  return (
    (await runtimeCache.match(url.pathname, { ignoreVary: true })) ||
    (await caches.match(url.pathname, { ignoreVary: true })) ||
    (await runtimeCache.match(request, { ignoreSearch: true, ignoreVary: true })) ||
    (await caches.match(request, { ignoreSearch: true, ignoreVary: true }))
  );
}

function handleSameOriginRuntime(request, url, event) {
  return (async () => {
    const isHashed = isHashedImmutableAsset(url);
    const isImage = isStaticImageAsset(url);
    const online = isProbablyOnline();
    const cached = await matchCachedRuntime(request, !online || isImage);

    // 1. Fingerprinted immutable production bundles: pure 0ms Cache-First
    if (isHashed && cached) {
      return cached;
    }

    // 2. Offline: serve any cached module/asset immediately (0ms)
    if (!online && cached) {
      return cached;
    }

    // 3. Static images/icons: safe 0ms Stale-While-Revalidate
    if (isImage && cached) {
      const bgTask = fetchWithTimeout(request, 4000)
        .then((res) => {
          if (res && (res.ok || res.type === 'opaque')) {
            return safeCachePut(OFFLINE_RUNTIME_CACHE, request, res);
          }
          return undefined;
        })
        .catch(() => {});
      if (event && typeof event.waitUntil === 'function') {
        event.waitUntil(bgTask);
      }
      return cached;
    }

    if (!online) {
      return new Response('', { status: 504, statusText: 'Offline cache miss' });
    }

    // 4. Unhashed JS/CSS/dev modules online: short Network-First so stale modules never mix and crash the tab
    try {
      const networkResponse = await fetchWithTimeout(request, cached ? 2200 : 6000);
      if (networkResponse && (networkResponse.ok || networkResponse.type === 'opaque')) {
        const putTask = safeCachePut(OFFLINE_RUNTIME_CACHE, request, networkResponse);
        if (event && typeof event.waitUntil === 'function') {
          event.waitUntil(putTask);
        }
      }
      return networkResponse;
    } catch {
      if (cached) return cached;
      return new Response('', { status: 504, statusText: 'Offline cache miss' });
    }
  })();
}

function handleFontAsset(request, url, event) {
  return (async () => {
    const cached = await caches.match(request, { ignoreVary: true });
    if (cached) {
      if (isProbablyOnline()) {
        const bgTask = fetchWithTimeout(request, 4000)
          .then((res) => safeCachePut(OFFLINE_RUNTIME_CACHE, request, res))
          .catch(() => {});
        if (event && typeof event.waitUntil === 'function') {
          event.waitUntil(bgTask);
        }
      }
      return cached;
    }
    if (!isProbablyOnline()) {
      if (url.hostname === 'fonts.googleapis.com') {
        return new Response('', { status: 200, headers: { 'Content-Type': 'text/css' } });
      }
      return new Response('', { status: 504, statusText: 'Offline font cache miss' });
    }
    try {
      const netRes = await fetchWithTimeout(request, 2500);
      if (netRes && (netRes.ok || netRes.type === 'opaque')) {
        await safeCachePut(OFFLINE_RUNTIME_CACHE, request, netRes);
      }
      return netRes;
    } catch {
      if (url.hostname === 'fonts.googleapis.com') {
        return new Response('', { status: 200, headers: { 'Content-Type': 'text/css' } });
      }
      return new Response('', { status: 504, statusText: 'Offline font cache miss' });
    }
  })();
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (!request || request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // Always send connectivity probes straight to network, bypassing SW and Workbox caches
  if (url.searchParams.has('__online_probe')) {
    event.respondWith(fetch(request));
    return;
  }

  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(handleFontAsset(request, url, event));
    return;
  }

  if (url.origin !== self.location.origin) {
    return;
  }

  if (isProbeOrBypassedUrl(url)) {
    return;
  }

  if (request.mode === 'navigate' || request.destination === 'document') {
    event.respondWith(handleNavigationRequest(request, event));
    return;
  }

  event.respondWith(handleSameOriginRuntime(request, url, event));
});
