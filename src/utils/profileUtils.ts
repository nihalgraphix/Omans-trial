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

const GOOGLE_PHOTO_CACHE_PREFIX = 'omans_google_photo_v1_';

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

/**
 * Extracts a Google account photo URL from a Firebase Auth user object or its Google provider entry.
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
  extraFallbackPhoto?: string | null
): string {
  const cachedForUser = readCachedGooglePhotoUrl(fbUser?.uid);
  if (!fbUser) {
    return normalizeAvatarUrlProtocol(extraFallbackPhoto) || cachedForUser;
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
    normalizeAvatarUrlProtocol(extraFallbackPhoto) ||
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
    normalizeAvatarUrlProtocol(user?.googlePhotoUrl) ||
    normalizeAvatarUrlProtocol(fallbackGooglePhoto);
  const storedAvatar = normalizeAvatarUrlProtocol(user?.avatarUrl);
  if (user?.avatarCustomized && storedAvatar) {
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
    normalizeAvatarUrlProtocol(params.currentGooglePhotoUrl) ||
    normalizeAvatarUrlProtocol(params.authGooglePhotoUrl)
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

  if (params.currentAvatarCustomized && prevAvatar) {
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
  if (hasIncomingAvatar && nextRawAvatar && nextRawAvatar !== googlePhotoUrl && nextRawAvatar !== prevAvatar) {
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
