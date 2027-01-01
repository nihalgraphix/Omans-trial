import { AUTO_BACKUP_STORAGE_KEY } from './backup';
import { BRAND_CACHE_KEY } from './brandLogo';
import { ACCENT_CACHE_KEY } from './themeColor';

export const AUTO_JUNK_CLEANUP_STORAGE_KEY = 'omans_auto_junk_cleanup_v1';

/**
 * Keys that represent essential user preferences, operational config, or auth state
 * and must NEVER be deleted when clearing temporary app cache.
 */
export const PROTECTED_LOCAL_STORAGE_KEYS = new Set<string>([
  'verve_theme',
  'omans_theme',
  'theme',
  AUTO_BACKUP_STORAGE_KEY,
  AUTO_JUNK_CLEANUP_STORAGE_KEY,
]);

/**
 * Tiny startup cache keys preserved during background auto-clean so first-paint
 * brand identity and accent styling remain instant ("last recent data").
 */
export const STARTUP_RECENT_CACHE_KEYS = new Set<string>([
  BRAND_CACHE_KEY,
  ACCENT_CACHE_KEY,
]);

/**
 * Explicit disposable cache keys written by this web app.
 */
export const KNOWN_DISPOSABLE_CACHE_KEYS = new Set<string>([
  BRAND_CACHE_KEY,
  ACCENT_CACHE_KEY,
  'verve_guest_cart',
]);

export interface StoragePartition {
  removable: string[];
  preserved: string[];
}

export interface ClearCacheReport {
  clearedLocalKeys: string[];
  preservedLocalKeys: string[];
  clearedSessionKeys: string[];
  clearedCacheBuckets: string[];
  freedBytes: number;
  totalItemsCleared: number;
}

export interface CacheInspectionSummary {
  disposableLocalCount: number;
  disposableSessionCount: number;
  estimatedBytes: number;
}

/**
 * Returns true when a storage key stores authentication, user preferences,
 * or needed operational state that must survive a cache clear.
 */
export function isProtectedStorageKey(key: string): boolean {
  const trimmed = key.trim();
  if (!trimmed) return true;
  if (PROTECTED_LOCAL_STORAGE_KEYS.has(trimmed)) return true;
  const lower = trimmed.toLowerCase();
  // Never disturb persistent signed-in user workspace data, quick notes, public catalog snapshot, custom stickers, or cached Google profile photos
  if (
    lower.startsWith('omans_user_data_v1_') ||
    lower.startsWith('omans_quick_notes_v1_') ||
    lower === 'omans_public_catalog_cache_v1' ||
    lower === 'omans_last_role_v1' ||
    lower === 'omans_last_uid_v1' ||
    lower.startsWith('omans_chat_custom_stickers_v1') ||
    lower.startsWith('omans_google_photo_v1_') ||
    lower.startsWith('omans_google_photo_data_v1_')
  ) {
    return true;
  }
  // Never disturb Firebase Auth / AppCheck / Firestore local persistence tokens
  if (
    lower.startsWith('firebase:') ||
    lower.startsWith('firebase_') ||
    lower.includes('firebaseauth') ||
    lower.includes('firestore') ||
    lower.startsWith('__firebase')
  ) {
    return true;
  }
  return false;
}

/**
 * Returns true when a localStorage key is a disposable app/browser cache entry
 * that is safe to remove without losing needed business data or user login.
 */
export function isDisposableCacheKey(key: string): boolean {
  if (isProtectedStorageKey(key)) return false;
  if (KNOWN_DISPOSABLE_CACHE_KEYS.has(key)) return true;
  const lower = key.toLowerCase();
  return (
    lower.startsWith('omans_') ||
    lower.startsWith('verve_') ||
    lower.includes('cache') ||
    lower.startsWith('tmp_') ||
    lower.startsWith('temp_')
  );
}

/**
 * Splits localStorage keys into disposable cache keys to clear vs needed keys to keep.
 */
export function partitionLocalStorageKeys(
  allKeys: string[],
  options?: { preserveRecentStartupCache?: boolean }
): StoragePartition {
  const removable: string[] = [];
  const preserved: string[] = [];
  for (const key of allKeys) {
    if (options?.preserveRecentStartupCache && STARTUP_RECENT_CACHE_KEYS.has(key)) {
      preserved.push(key);
    } else if (isDisposableCacheKey(key)) {
      removable.push(key);
    } else {
      preserved.push(key);
    }
  }
  return { removable, preserved };
}

/**
 * Splits sessionStorage keys into disposable temporary keys vs protected Firebase/auth keys.
 */
export function partitionSessionStorageKeys(allKeys: string[]): StoragePartition {
  const removable: string[] = [];
  const preserved: string[] = [];
  for (const key of allKeys) {
    if (isProtectedStorageKey(key)) {
      preserved.push(key);
    } else {
      removable.push(key);
    }
  }
  return { removable, preserved };
}

/**
 * Estimates UTF-16 byte footprint for storage key/value entries.
 */
export function estimateStorageBytes(entries: Array<[string, string | null]>): number {
  let bytes = 0;
  for (const [k, v] of entries) {
    bytes += (k.length + (v ? v.length : 0)) * 2;
  }
  return bytes;
}

export function formatCacheSize(bytes: number): string {
  const safe = Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
  if (safe < 1024) return `${Math.round(safe)} B`;
  if (safe < 1024 * 1024) return `${(safe / 1024).toFixed(1)} KB`;
  return `${(safe / (1024 * 1024)).toFixed(2)} MB`;
}

function collectStorageKeys(storage: Storage | undefined): string[] {
  if (!storage) return [];
  const keys: string[] = [];
  try {
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (k !== null) keys.push(k);
    }
  } catch {
    // Ignore restricted storage access
  }
  return keys;
}

/**
 * Inspects current disposable browser cache entries (localStorage + sessionStorage)
 * without mutating anything.
 */
export function inspectAppCacheSummary(): CacheInspectionSummary {
  if (typeof window === 'undefined') {
    return { disposableLocalCount: 0, disposableSessionCount: 0, estimatedBytes: 0 };
  }
  const localKeys = collectStorageKeys(window.localStorage);
  const sessionKeys = collectStorageKeys(window.sessionStorage);
  const localPart = partitionLocalStorageKeys(localKeys);
  const sessionPart = partitionSessionStorageKeys(sessionKeys);

  const entries: Array<[string, string | null]> = [];
  for (const k of localPart.removable) {
    try {
      entries.push([k, window.localStorage.getItem(k)]);
    } catch {
      entries.push([k, null]);
    }
  }
  for (const k of sessionPart.removable) {
    try {
      entries.push([k, window.sessionStorage.getItem(k)]);
    } catch {
      entries.push([k, null]);
    }
  }

  return {
    disposableLocalCount: localPart.removable.length,
    disposableSessionCount: sessionPart.removable.length,
    estimatedBytes: estimateStorageBytes(entries),
  };
}

/**
 * Clears ONLY temporary browser caches (disposable app localStorage cache keys,
 * non-auth sessionStorage entries, and Browser Cache Storage buckets).
 *
 * Strictly preserves:
 * - All Firestore cloud database data (orders, products, ledgers, accounts, settings)
 * - Active Firebase Authentication session & IndexedDB auth tokens
 * - Light/Dark theme preference & daily auto-backup configuration
 */
export async function clearAppCachesSafely(options?: {
  preserveRecentStartupCache?: boolean;
}): Promise<ClearCacheReport> {
  const report: ClearCacheReport = {
    clearedLocalKeys: [],
    preservedLocalKeys: [],
    clearedSessionKeys: [],
    clearedCacheBuckets: [],
    freedBytes: 0,
    totalItemsCleared: 0,
  };

  if (typeof window === 'undefined') return report;

  const clearedEntries: Array<[string, string | null]> = [];

  // 1. Clear only disposable localStorage cache keys
  try {
    const allLocalKeys = collectStorageKeys(window.localStorage);
    const { removable, preserved } = partitionLocalStorageKeys(allLocalKeys, options);
    report.preservedLocalKeys = preserved;
    for (const key of removable) {
      clearedEntries.push([key, window.localStorage.getItem(key)]);
      window.localStorage.removeItem(key);
      report.clearedLocalKeys.push(key);
    }
  } catch {
    // Ignore storage access errors in private browsing
  }

  // 2. Clear only non-Firebase sessionStorage entries
  try {
    const allSessionKeys = collectStorageKeys(window.sessionStorage);
    const { removable } = partitionSessionStorageKeys(allSessionKeys);
    for (const key of removable) {
      clearedEntries.push([key, window.sessionStorage.getItem(key)]);
      window.sessionStorage.removeItem(key);
      report.clearedSessionKeys.push(key);
    }
  } catch {
    // Ignore storage access errors
  }

  // 3. Clear Web Cache Storage API buckets (preserving active PWA offline buckets during background auto-clean)
  try {
    if ('caches' in window && typeof window.caches?.keys === 'function') {
      const bucketNames = await window.caches.keys();
      for (const name of bucketNames) {
        const lower = name.toLowerCase();
        const isActivePwaBucket =
          lower.startsWith('omans-offline-') ||
          lower.includes('workbox-precache') ||
          lower.includes('google-fonts-cache') ||
          lower.includes('gstatic-fonts-cache') ||
          lower.includes('static-images-cache');
        if (options?.preserveRecentStartupCache && isActivePwaBucket) {
          continue;
        }
        const deleted = await window.caches.delete(name);
        if (deleted) {
          report.clearedCacheBuckets.push(name);
        }
      }
    }
  } catch {
    // Cache Storage API may be unavailable in opaque/restricted contexts
  }

  report.freedBytes = estimateStorageBytes(clearedEntries);
  report.totalItemsCleared =
    report.clearedLocalKeys.length +
    report.clearedSessionKeys.length +
    report.clearedCacheBuckets.length;

  return report;
}
