export const MAX_LOGO_DATA_URL_CHARS = 140_000;
export const BRAND_CACHE_KEY = 'omans_brand_cache_v1';
export const DEFAULT_BRAND_LOGO_URL = '/brand-logo.png';
const LEGACY_DEFAULT_BRAND_LOGO_URLS = new Set([
  '/assets/aistudio/Oman_s_Foods___Beverages_Logo-Photoroom_8919ecc3.png',
  '/src/assets/images/Oman’s Foods & Beverages Logo-Photoroom.png',
]);

export interface LogoValidationResult {
  valid: boolean;
  normalized: string;
  error?: string;
}

export interface CachedBrandIdentity {
  logoUrl: string;
  brandName: string;
  tagline: string;
  accentColor?: string;
}

export function normalizeBrandName(brandName?: string): string {
  const clean = (brandName || '').trim();
  if (!clean) return "Oman's";
  const lower = clean.toLowerCase();
  if (lower === 'omans' || lower === 'verve wholesale') return "Oman's";
  return clean;
}

export function normalizeBrandTagline(tagline?: string): string {
  const clean = (tagline || '').trim();
  if (!clean) return 'Foods & Beverages & Direct Trade Distribution';
  return clean.replace(/f(oo|od)d\s+products/gi, 'Foods & Beverages');
}

export function resolveBrandLogoUrl(logoUrl?: string | null): string {
  const check = validateBrandLogoUrl(logoUrl);
  if (
    check.valid &&
    check.normalized &&
    !LEGACY_DEFAULT_BRAND_LOGO_URLS.has(check.normalized)
  ) {
    return check.normalized;
  }
  return DEFAULT_BRAND_LOGO_URL;
}

export function getBrandMonogram(brandName?: string): string {
  const clean = (brandName || '').trim();
  if (!clean) return 'OM';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

export function serializeBrandCache(input: {
  logoUrl?: string;
  brandName?: string;
  tagline?: string;
  accentColor?: string;
}): string {
  const logoCheck = validateBrandLogoUrl(input.logoUrl);
  const payload: CachedBrandIdentity = {
    logoUrl: logoCheck.valid ? logoCheck.normalized : '',
    brandName: (input.brandName || '').trim().slice(0, 80),
    tagline: (input.tagline || '').trim().slice(0, 140),
    ...(input.accentColor ? { accentColor: input.accentColor.trim().slice(0, 16) } : {}),
  };
  return JSON.stringify(payload);
}

export function parseBrandCache(raw: string | null | undefined): CachedBrandIdentity | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<CachedBrandIdentity> | null;
    if (!parsed || typeof parsed !== 'object') return null;
    const logoCheck = validateBrandLogoUrl(typeof parsed.logoUrl === 'string' ? parsed.logoUrl : '');
    const resolvedCachedLogo =
      logoCheck.valid && logoCheck.normalized
        ? LEGACY_DEFAULT_BRAND_LOGO_URLS.has(logoCheck.normalized)
          ? DEFAULT_BRAND_LOGO_URL
          : logoCheck.normalized
        : '';
    const rawBrandName = typeof parsed.brandName === 'string' ? parsed.brandName.trim().slice(0, 80) : '';
    const brandName = rawBrandName
      ? rawBrandName.toLowerCase() === 'omans' || rawBrandName.toLowerCase() === 'verve wholesale'
        ? "Oman's"
        : rawBrandName
      : '';
    const rawTagline = typeof parsed.tagline === 'string' ? parsed.tagline.trim().slice(0, 140) : '';
    return {
      logoUrl: resolvedCachedLogo,
      brandName,
      tagline: rawTagline ? rawTagline.replace(/f(oo|od)d\s+products/gi, 'Foods & Beverages') : '',
      accentColor:
        typeof parsed.accentColor === 'string' ? parsed.accentColor.trim().slice(0, 16) : undefined,
    };
  } catch {
    return null;
  }
}

export function readCachedBrandIdentity(): CachedBrandIdentity | null {
  if (typeof window === 'undefined') return null;
  try {
    return parseBrandCache(window.localStorage.getItem(BRAND_CACHE_KEY));
  } catch {
    return null;
  }
}

export function writeCachedBrandIdentity(input: {
  logoUrl?: string;
  brandName?: string;
  tagline?: string;
  accentColor?: string;
}): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(BRAND_CACHE_KEY, serializeBrandCache(input));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function validateBrandLogoUrl(raw: string | undefined | null): LogoValidationResult {
  const trimmed = (raw || '').trim();
  if (!trimmed) {
    return { valid: true, normalized: '' };
  }

  if (/^(javascript|vbscript|data:text\/html)/i.test(trimmed)) {
    return {
      valid: false,
      normalized: '',
      error: 'Unsupported or unsafe logo URL.',
    };
  }

  if (trimmed.startsWith('data:')) {
    if (!/^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,/i.test(trimmed)) {
      return {
        valid: false,
        normalized: '',
        error: 'Uploaded logo must be a PNG, JPG, WebP, GIF, or SVG image.',
      };
    }
    if (trimmed.length > MAX_LOGO_DATA_URL_CHARS) {
      return {
        valid: false,
        normalized: '',
        error: 'Logo file is too large. Please upload a smaller image or paste an image URL.',
      };
    }
    return { valid: true, normalized: trimmed };
  }

  if (trimmed.startsWith('/')) {
    return { valid: true, normalized: trimmed };
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return { valid: true, normalized: trimmed };
    }
    return {
      valid: false,
      normalized: '',
      error: 'Logo URL must start with https://, http://, or /.',
    };
  } catch {
    return {
      valid: false,
      normalized: '',
      error: 'Please enter a valid image URL (e.g. https://example.com/logo.png).',
    };
  }
}

export function compressLogoFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please select a valid image file (PNG, JPG, WebP, or SVG).'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected logo file.'));
    reader.onload = () => {
      const rawDataUrl = String(reader.result || '');

      // Keep lightweight SVGs directly as base64 data URLs if within size cap
      if (file.type === 'image/svg+xml') {
        if (rawDataUrl.length > MAX_LOGO_DATA_URL_CHARS) {
          reject(new Error('SVG logo is too large. Please use a simpler SVG or a PNG image.'));
          return;
        }
        resolve(rawDataUrl);
        return;
      }

      const img = new Image();
      img.onerror = () => reject(new Error('Invalid or corrupted image file.'));
      img.onload = () => {
        const maxDim = 320;
        const scale = Math.min(1, maxDim / Math.max(1, img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawDataUrl);
          return;
        }
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        const preserveTransparency =
          file.type === 'image/png' || file.type === 'image/webp' || file.type === 'image/gif';

        let output = preserveTransparency
          ? canvas.toDataURL('image/png')
          : canvas.toDataURL('image/jpeg', 0.85);

        if (output.length > MAX_LOGO_DATA_URL_CHARS) {
          output = canvas.toDataURL('image/webp', 0.82);
        }
        if (output.length > MAX_LOGO_DATA_URL_CHARS) {
          output = canvas.toDataURL('image/jpeg', 0.78);
        }
        if (output.length > MAX_LOGO_DATA_URL_CHARS) {
          reject(new Error('Logo image is still too large after compression. Try a smaller file or image URL.'));
          return;
        }
        resolve(output);
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  });
}
