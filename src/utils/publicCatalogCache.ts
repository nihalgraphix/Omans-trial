import type { Category, Product } from '../types';

export const PUBLIC_CATALOG_CACHE_KEY = 'omans_public_catalog_cache_v1';
export const LAST_ROLE_CACHE_KEY = 'omans_last_role_v1';
export const LAST_UID_CACHE_KEY = 'omans_last_uid_v1';
export const MAX_PUBLIC_CATALOG_CACHE_CHARS = 1_100_000;
const MAX_INLINE_IMAGE_CHARS_IN_CACHE = 45_000;

export interface PublicCatalogSnapshot {
  categories: Category[];
  products: Product[];
  updatedAt: number;
}

function sanitizeImageForCache(url?: string): string | undefined {
  if (!url || typeof url !== 'string') return url;
  if (url.startsWith('data:') && url.length > MAX_INLINE_IMAGE_CHARS_IN_CACHE) {
    return '';
  }
  return url;
}

/**
 * Serializes only public, active categories and enabled non-archived products into a size-bounded snapshot
 * so the storefront renders populated immediately on the first paint.
 */
export function serializePublicCatalogCache(input: {
  categories: Category[];
  products: Product[];
  updatedAt?: number;
}): string {
  const publicCategories = input.categories
    .filter((c) => c && c.active !== false)
    .slice(0, 100)
    .map((c) => ({
      ...c,
      imageUrl: sanitizeImageForCache(c.imageUrl),
    }));

  const publicProducts = input.products
    .filter((p) => p && p.enabled !== false && !p.archived)
    .slice(0, 150)
    .map((p) => ({
      ...p,
      imageUrl: sanitizeImageForCache(p.imageUrl),
      images: Array.isArray(p.images)
        ? p.images
            .slice(0, 2)
            .map((img: string) => sanitizeImageForCache(img))
            .filter((img): img is string => Boolean(img))
        : undefined,
    }));

  const payload: PublicCatalogSnapshot = {
    categories: publicCategories,
    products: publicProducts,
    updatedAt: input.updatedAt ?? Date.now(),
  };

  let serialized = JSON.stringify(payload);
  if (serialized.length <= MAX_PUBLIC_CATALOG_CACHE_CHARS) {
    return serialized;
  }

  // Fallback: strip all inline data URLs if still over the size budget
  const strippedPayload: PublicCatalogSnapshot = {
    categories: publicCategories.map((c) => ({
      ...c,
      imageUrl: c.imageUrl?.startsWith('data:') ? '' : c.imageUrl,
    })),
    products: publicProducts.map((p) => ({
      ...p,
      imageUrl: p.imageUrl?.startsWith('data:') ? '' : p.imageUrl,
      images: undefined,
    })),
    updatedAt: payload.updatedAt,
  };

  serialized = JSON.stringify(strippedPayload);
  if (serialized.length <= MAX_PUBLIC_CATALOG_CACHE_CHARS) {
    return serialized;
  }

  // Extreme fallback: cap product count to stay fast and compact
  return JSON.stringify({
    ...strippedPayload,
    products: strippedPayload.products.slice(0, 60),
  });
}

export function parsePublicCatalogCache(
  raw: string | null | undefined
): PublicCatalogSnapshot | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PublicCatalogSnapshot> | null;
    if (!parsed || typeof parsed !== 'object') return null;
    const categories = Array.isArray(parsed.categories)
      ? parsed.categories.filter(
          (c): c is Category => Boolean(c && typeof c.id === 'string' && typeof c.name === 'string')
        )
      : [];
    const products = Array.isArray(parsed.products)
      ? parsed.products.filter(
          (p): p is Product => Boolean(p && typeof p.id === 'string' && typeof p.name === 'string')
        )
      : [];
    return {
      categories,
      products,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0,
    };
  } catch {
    return null;
  }
}

export function readPublicCatalogCache(): PublicCatalogSnapshot | null {
  if (typeof window === 'undefined') return null;
  try {
    return parsePublicCatalogCache(window.localStorage.getItem(PUBLIC_CATALOG_CACHE_KEY));
  } catch {
    return null;
  }
}

export function writePublicCatalogCache(input: {
  categories: Category[];
  products: Product[];
}): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      PUBLIC_CATALOG_CACHE_KEY,
      serializePublicCatalogCache(input)
    );
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function clearPublicCatalogCache(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(PUBLIC_CATALOG_CACHE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function readLastSessionRole(): 'super_admin' | 'shop' | null {
  if (typeof window === 'undefined') return null;
  try {
    const val = window.localStorage.getItem(LAST_ROLE_CACHE_KEY);
    return val === 'super_admin' || val === 'shop' ? val : null;
  } catch {
    return null;
  }
}

export function writeLastSessionRole(role: 'super_admin' | 'shop' | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!role) {
      window.localStorage.removeItem(LAST_ROLE_CACHE_KEY);
    } else {
      window.localStorage.setItem(LAST_ROLE_CACHE_KEY, role);
    }
  } catch {
    // Ignore storage errors
  }
}

export function readLastSessionUid(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const val = window.localStorage.getItem(LAST_UID_CACHE_KEY);
    return val && val.trim() ? val.trim() : null;
  } catch {
    return null;
  }
}

export function writeLastSessionUid(uid: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!uid || !uid.trim()) {
      window.localStorage.removeItem(LAST_UID_CACHE_KEY);
    } else {
      window.localStorage.setItem(LAST_UID_CACHE_KEY, uid.trim());
    }
  } catch {
    // Ignore storage errors
  }
}

export const SITE_SETTINGS_CACHE_KEY = 'omans_site_settings_cache_v1';
const MAX_SETTINGS_CACHE_CHARS = 350_000;

export function readCachedSiteSettings(): Record<string, unknown> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SITE_SETTINGS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function writeCachedSiteSettings(settings: Record<string, unknown>): void {
  if (typeof window === 'undefined') return;
  try {
    const serialized = JSON.stringify(settings);
    if (serialized.length <= MAX_SETTINGS_CACHE_CHARS) {
      window.localStorage.setItem(SITE_SETTINGS_CACHE_KEY, serialized);
      return;
    }
    // Fallback: drop oversized inline data URLs in heroSlides/logoUrl while keeping all text config
    const compact = { ...settings };
    if (typeof compact.logoUrl === 'string' && compact.logoUrl.startsWith('data:') && compact.logoUrl.length > 45_000) {
      delete compact.logoUrl;
    }
    if (Array.isArray(compact.heroSlides)) {
      compact.heroSlides = [];
    }
    const compactSerialized = JSON.stringify(compact);
    if (compactSerialized.length <= MAX_SETTINGS_CACHE_CHARS) {
      window.localStorage.setItem(SITE_SETTINGS_CACHE_KEY, compactSerialized);
    }
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

