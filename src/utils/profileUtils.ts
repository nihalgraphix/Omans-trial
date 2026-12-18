import type { UserProfile } from '../types';

export const MAX_AVATAR_URL_LENGTH = 150_000; // ~110KB base64 JPEG safety cap for compact Firestore docs

/**
 * Extracts clean 2-character initials from a user's full name, shop name, or email.
 */
export function getUserInitials(fullName?: string, shopName?: string, email?: string): string {
  const source = (fullName || shopName || email || 'OM').trim();
  if (!source) return 'OM';
  const words = source
    .replace(/@.*/, '')
    .split(/[\s._-]+/)
    .filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

/**
 * Computes straight-line Haversine distance in kilometers between two coordinates.
 */
export function computeDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  if (
    !Number.isFinite(lat1) ||
    !Number.isFinite(lng1) ||
    !Number.isFinite(lat2) ||
    !Number.isFinite(lng2)
  ) {
    return 0;
  }
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((R * c).toFixed(1));
}

/**
 * Validates that an avatar URL is empty, an https/http image URL, or a bounded image data URL.
 */
export function validateAvatarUrl(url: string): { valid: boolean; error?: string; normalized: string } {
  const trimmed = url.trim();
  if (!trimmed) {
    return { valid: true, normalized: '' };
  }
  if (trimmed.length > MAX_AVATAR_URL_LENGTH) {
    return {
      valid: false,
      error: 'Profile image is too large. Please upload a smaller photo.',
      normalized: '',
    };
  }
  const isHttp = /^https?:\/\/.+/i.test(trimmed);
  const isDataImage = /^data:image\/(jpeg|jpg|png|webp|gif);base64,[a-zA-Z0-9+/=]+$/i.test(trimmed);
  if (!isHttp && !isDataImage) {
    return {
      valid: false,
      error: 'Please choose an image file or enter a valid https:// image link.',
      normalized: '',
    };
  }
  return { valid: true, normalized: trimmed };
}

function normalizeAvatarUrlProtocol(url?: string | null): string {
  const trimmed = (url || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('//')) {
    return `https:${trimmed}`;
  }
  if (/^http:\/\/[^/]*(?:googleusercontent\.com|ggpht\.com|google\.com)/i.test(trimmed)) {
    return trimmed.replace(/^http:\/\//i, 'https://');
  }
  return trimmed;
}

export function isGoogleHostedPhotoUrl(url?: string | null): boolean {
  const normalized = normalizeAvatarUrlProtocol(url);
  if (!normalized || normalized.startsWith('data:')) return false;
  try {
    const parsed = new URL(normalized);
    return /(?:^|\.)(?:googleusercontent\.com|ggpht\.com)$/i.test(parsed.hostname);
  } catch {
    return false;
  }
}

export function buildGooglePhotoVariants(url?: string | null): string[] {
  const normalized = normalizeAvatarUrlProtocol(url);
  if (!normalized) return [];
  if (!isGoogleHostedPhotoUrl(normalized)) return [normalized];

  const out: string[] = [normalized];
  // Google usercontent URLs sometimes fail at a specific =sXX-c size suffix or rate-limit on one variant;
  // generate clean fallback sizes and the unsized base path.
  const stripped = normalized.replace(/=[sw]\d+(?:-[a-z0-9-]+)*$/i, '');
  if (stripped && stripped !== normalized) {
    out.push(`${stripped}=s256-c`);
    out.push(`${stripped}=s128-c`);
    out.push(stripped);
  } else if (normalized === stripped) {
    out.push(`${normalized}=s256-c`);
    out.push(`${normalized}=s96-c`);
  }
  return Array.from(new Set(out));
}

const GOOGLE_PHOTO_CACHE_PREFIX = 'omans_google_photo_v1_';
const GOOGLE_PHOTO_DATA_CACHE_PREFIX = 'omans_google_photo_data_v1_';

export function readCachedGooglePhotoUrl(uid?: string | null): string {
  if (!uid || typeof window === 'undefined') return '';
  try {
    return normalizeAvatarUrlProtocol(window.localStorage.getItem(`${GOOGLE_PHOTO_CACHE_PREFIX}${uid}`));
  } catch {
    return '';
  }
}

export function writeCachedGooglePhotoUrl(uid?: string | null, url?: string | null): void {
  if (!uid || typeof window === 'undefined') return;
  const normalized = normalizeAvatarUrlProtocol(url);
  if (!normalized) return;
  try {
    window.localStorage.setItem(`${GOOGLE_PHOTO_CACHE_PREFIX}${uid}`, normalized);
  } catch {
    // ignore storage quota / privacy errors
  }
}

export function readCachedGooglePhotoDataUrl(key?: string | null): string {
  if (!key || typeof window === 'undefined') return '';
  try {
    const raw = window.localStorage.getItem(`${GOOGLE_PHOTO_DATA_CACHE_PREFIX}${key}`);
    return raw && raw.startsWith('data:image/') ? raw : '';
  } catch {
    return '';
  }
}

export function writeCachedGooglePhotoDataUrl(key?: string | null, dataUrl?: string | null): void {
  if (!key || !dataUrl || !dataUrl.startsWith('data:image/') || typeof window === 'undefined') return;
  if (dataUrl.length > MAX_AVATAR_URL_LENGTH) return;
  try {
    window.localStorage.setItem(`${GOOGLE_PHOTO_DATA_CACHE_PREFIX}${key}`, dataUrl);
  } catch {
    // ignore storage quota / privacy errors
  }
}

export function buildAvatarSrcCandidates(
  primarySrc?: string | null,
  fallbackSrc?: string | null
): string[] {
  const candidates: string[] = [];
  const pushUnique = (val?: string | null) => {
    const clean = normalizeAvatarUrlProtocol(val);
    if (clean && !candidates.includes(clean)) {
      candidates.push(clean);
    }
  };

  for (const v of buildGooglePhotoVariants(primarySrc)) pushUnique(v);
  for (const v of buildGooglePhotoVariants(fallbackSrc)) pushUnique(v);

  // If the primary URL was cached locally as a compressed JPEG data URL, use it as a final offline/CDN backup
  const cleanPrimary = normalizeAvatarUrlProtocol(primarySrc);
  if (cleanPrimary && isGoogleHostedPhotoUrl(cleanPrimary)) {
    const cachedByUrl = readCachedGooglePhotoDataUrl(cleanPrimary);
    if (cachedByUrl) pushUnique(cachedByUrl);
  }
  const cleanFallback = normalizeAvatarUrlProtocol(fallbackSrc);
  if (cleanFallback && isGoogleHostedPhotoUrl(cleanFallback)) {
    const cachedByFallback = readCachedGooglePhotoDataUrl(cleanFallback);
    if (cachedByFallback) pushUnique(cachedByFallback);
  }

  return candidates;
}

/**
 * Best-effort client-side cache: fetches a Google profile photo into a compact JPEG data URL
 * so avatars remain visible even offline or if lh3.googleusercontent.com temporarily throttles.
 */
export function cacheRemoteAvatarDataUrl(
  url: string,
  uid?: string | null,
  maxSize = 192
): Promise<string> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve('');
  }
  const cleanUrl = normalizeAvatarUrlProtocol(url);
  if (!cleanUrl || cleanUrl.startsWith('data:')) {
    return Promise.resolve(cleanUrl);
  }
  const existing = readCachedGooglePhotoDataUrl(cleanUrl) || (uid ? readCachedGooglePhotoDataUrl(uid) : '');
  if (existing) return Promise.resolve(existing);

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    let settled = false;
    const finish = (val: string) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };
    const timer = window.setTimeout(() => finish(''), 6000);
    img.onerror = () => {
      window.clearTimeout(timer);
      finish('');
    };
    img.onload = () => {
      window.clearTimeout(timer);
      try {
        const canvas = document.createElement('canvas');
        canvas.width = maxSize;
        canvas.height = maxSize;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          finish('');
          return;
        }
        const side = Math.min(img.naturalWidth || maxSize, img.naturalHeight || maxSize);
        const sx = Math.max(0, ((img.naturalWidth || maxSize) - side) / 2);
        const sy = Math.max(0, ((img.naturalHeight || maxSize) - side) / 2);
        ctx.drawImage(img, sx, sy, side, side, 0, 0, maxSize, maxSize);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.84);
        if (dataUrl && dataUrl.length <= MAX_AVATAR_URL_LENGTH) {
          writeCachedGooglePhotoDataUrl(cleanUrl, dataUrl);
          if (uid) writeCachedGooglePhotoDataUrl(uid, dataUrl);
          finish(dataUrl);
          return;
        }
      } catch {
        // Cross-origin canvas taint fallback — ignore silently
      }
      finish('');
    };
    img.src = cleanUrl;
  });
}

/**
 * Extracts a Google account photo URL from a Firebase Auth user object or its Google provider entry.
 * Pass `preferFallback: true` when fresh OAuth UserInfo/profile picture should override stale cached Auth photoURL.
 */
export function extractGooglePhotoUrl(
  fbUser:
    | {
        uid?: string | null;
        photoURL?: string | null;
        providerData?: Array<{ providerId?: string | null; photoURL?: string | null }>;
      }
    | null
    | undefined,
  extraFallbackPhoto?: string | null,
  options?: { preferFallback?: boolean }
): string {
  const cachedForUser = readCachedGooglePhotoUrl(fbUser?.uid);
  const normalizedFallback = normalizeAvatarUrlProtocol(extraFallbackPhoto);
  if (options?.preferFallback && normalizedFallback) {
    return normalizedFallback;
  }
  if (!fbUser) {
    return normalizedFallback || cachedForUser;
  }
  const direct = normalizeAvatarUrlProtocol(fbUser.photoURL);
  if (direct) return direct;
  const googleProvider = Array.isArray(fbUser.providerData)
    ? fbUser.providerData.find(
        (p) => p?.providerId === 'google.com' && typeof p.photoURL === 'string' && p.photoURL.trim()
      ) ||
      fbUser.providerData.find(
        (p) => typeof p?.photoURL === 'string' && p.photoURL.trim()
      )
    : undefined;
  return (
    normalizeAvatarUrlProtocol(googleProvider?.photoURL) ||
    normalizedFallback ||
    cachedForUser
  );
}

/**
 * Resolves the active profile image: keeps the Google account profile photo as default
 * until the user explicitly saves a custom profile image in the web app.
 */
export function resolveEffectiveAvatarUrl(
  user: Pick<UserProfile, 'avatarUrl' | 'googlePhotoUrl' | 'avatarCustomized'> | null | undefined,
  fallbackGooglePhoto?: string | null
): string {
  const googlePhoto =
    normalizeAvatarUrlProtocol(fallbackGooglePhoto) ||
    normalizeAvatarUrlProtocol(user?.googlePhotoUrl);
  const storedAvatar = normalizeAvatarUrlProtocol(user?.avatarUrl);
  if (user?.avatarCustomized && storedAvatar && !isGoogleHostedPhotoUrl(storedAvatar)) {
    return storedAvatar;
  }
  return googlePhoto || storedAvatar;
}

/**
 * Resolves next avatar fields when saving profile changes so unrelated profile edits
 * never accidentally lock out Google default photo syncing.
 */
export function resolveProfileAvatarSaveState(params: {
  currentAvatarUrl?: string;
  currentGooglePhotoUrl?: string;
  currentAvatarCustomized?: boolean;
  incomingAvatarUrl?: string;
  incomingGooglePhotoUrl?: string;
  incomingAvatarCustomized?: boolean;
  authGooglePhotoUrl?: string;
}): {
  avatarUrl: string;
  googlePhotoUrl: string;
  avatarCustomized: boolean;
} {
  const googlePhotoUrl = (
    normalizeAvatarUrlProtocol(params.incomingGooglePhotoUrl) ||
    normalizeAvatarUrlProtocol(params.authGooglePhotoUrl) ||
    normalizeAvatarUrlProtocol(params.currentGooglePhotoUrl)
  );
  const prevAvatar = normalizeAvatarUrlProtocol(params.currentAvatarUrl);
  const hasIncomingAvatar = params.incomingAvatarUrl !== undefined;
  const nextRawAvatar = normalizeAvatarUrlProtocol(
    hasIncomingAvatar ? params.incomingAvatarUrl : prevAvatar
  );

  if (params.incomingAvatarCustomized !== undefined) {
    const hasCustomUrl = Boolean(nextRawAvatar) && nextRawAvatar !== googlePhotoUrl;
    const customized = Boolean(params.incomingAvatarCustomized && hasCustomUrl);
    return {
      avatarUrl: customized ? nextRawAvatar : googlePhotoUrl || nextRawAvatar,
      googlePhotoUrl,
      avatarCustomized: customized,
    };
  }

  if (params.currentAvatarCustomized && prevAvatar && !isGoogleHostedPhotoUrl(prevAvatar)) {
    if (!nextRawAvatar || (googlePhotoUrl && nextRawAvatar === googlePhotoUrl)) {
      return {
        avatarUrl: googlePhotoUrl,
        googlePhotoUrl,
        avatarCustomized: false,
      };
    }
    return {
      avatarUrl: nextRawAvatar,
      googlePhotoUrl,
      avatarCustomized: true,
    };
  }

  // Not yet customized (or previously stuck empty): keep Google photo unless the user actually provided a new custom image
  if (
    hasIncomingAvatar &&
    nextRawAvatar &&
    nextRawAvatar !== googlePhotoUrl &&
    nextRawAvatar !== prevAvatar &&
    !isGoogleHostedPhotoUrl(nextRawAvatar)
  ) {
    return {
      avatarUrl: nextRawAvatar,
      googlePhotoUrl,
      avatarCustomized: true,
    };
  }

  return {
    avatarUrl: googlePhotoUrl || nextRawAvatar,
    googlePhotoUrl,
    avatarCustomized: false,
  };
}

/**
 * Calculates profile completeness percentage and lists missing profile milestones.
 */
export function computeProfileCompletion(user: Partial<UserProfile> | null | undefined): {
  percent: number;
  completedCount: number;
  totalCount: number;
  missing: string[];
} {
  if (!user) {
    return { percent: 0, completedCount: 0, totalCount: 6, missing: ['Sign in to complete profile'] };
  }
  const effectiveAvatar = resolveEffectiveAvatarUrl(user);
  const checks: { label: string; ok: boolean }[] = [
    { label: 'Profile Photo', ok: Boolean(effectiveAvatar) },
    { label: 'Full Name', ok: Boolean(user.fullName && user.fullName.trim().length >= 2) },
    { label: 'Shop / Business Name', ok: Boolean(user.shopName && user.shopName.trim().length >= 2) },
    { label: 'Phone Number', ok: Boolean(user.phone && user.phone.trim().length >= 7) },
    {
      label: 'Delivery Address',
      ok: Boolean(user.deliveryAddress && user.deliveryAddress.trim().length >= 5),
    },
    {
      label: 'Pinned Map Coordinates',
      ok:
        typeof user.deliveryLat === 'number' &&
        typeof user.deliveryLng === 'number' &&
        Number.isFinite(user.deliveryLat) &&
        Number.isFinite(user.deliveryLng),
    },
  ];
  const completedCount = checks.filter((c) => c.ok).length;
  const missing = checks.filter((c) => !c.ok).map((c) => c.label);
  const percent = Math.round((completedCount / checks.length) * 100);
  return { percent, completedCount, totalCount: checks.length, missing };
}

/**
 * Compresses a browser File image onto a square center-cropped canvas (256x256 JPEG)
 * so profile pictures stay crisp while fitting cleanly inside Firestore documents.
 */
export function compressAvatarFile(file: File, maxSize = 256, quality = 0.82): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please select a JPG, PNG, or WebP image file.'));
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      reject(new Error('Image file must be under 10 MB.'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read selected image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Unable to decode image. Please try another photo.'));
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = maxSize;
        canvas.height = maxSize;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable.'));
          return;
        }
        // Center-crop square
        const side = Math.min(img.width, img.height);
        const sx = Math.max(0, (img.width - side) / 2);
        const sy = Math.max(0, (img.height - side) / 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, maxSize, maxSize);
        ctx.drawImage(img, sx, sy, side, side, 0, 0, maxSize, maxSize);
        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        if (dataUrl.length > MAX_AVATAR_URL_LENGTH) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.65);
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}
