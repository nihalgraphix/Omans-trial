export interface AccentThemePreset {
  name: string;
  hex: string;
}

export const ACCENT_THEME_PRESETS: AccentThemePreset[] = [
  { name: 'Cobalt Blue', hex: '#2563EB' },
  { name: 'Emerald Trade', hex: '#059669' },
  { name: 'Deep Indigo', hex: '#4F46E5' },
  { name: 'Teal Logistics', hex: '#0F766E' },
  { name: 'Warm Amber', hex: '#D97706' },
  { name: 'Crimson Retail', hex: '#DC2626' },
  { name: 'Royal Violet', hex: '#7C3AED' },
  { name: 'Graphite Ink', hex: '#17191C' },
];

export const ACCENT_CACHE_KEY = 'verve_accent_color';

export function normalizeHexColor(input: string | undefined | null, fallback = '#2563EB'): string {
  if (!input) return fallback;
  const trimmed = input.trim();
  const sixDigit = /^#?([0-9a-fA-F]{6})$/.exec(trimmed);
  if (sixDigit) {
    return `#${sixDigit[1].toUpperCase()}`;
  }
  const threeDigit = /^#?([0-9a-fA-F]{3})$/.exec(trimmed);
  if (threeDigit) {
    const [r, g, b] = threeDigit[1].split('');
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return fallback;
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const normalized = normalizeHexColor(hex);
  const num = parseInt(normalized.slice(1), 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

export function darkenHex(hex: string, amount = 0.14): string {
  const { r, g, b } = hexToRgb(hex);
  const factor = Math.max(0, Math.min(1, 1 - amount));
  const toHex = (v: number) => Math.round(v * factor).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

export function getContrastingForeground(hex: string): '#FFFFFF' | '#101114' {
  const { r, g, b } = hexToRgb(hex);
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const luminance = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
  return luminance > 0.42 ? '#101114' : '#FFFFFF';
}

export interface AccentTokens {
  accent: string;
  accentHover: string;
  accentSoft: string;
  accentRing: string;
  accentBorder: string;
  accentRgb: string;
  accentForeground: '#FFFFFF' | '#101114';
}

export function computeAccentTokens(hex: string | undefined | null): AccentTokens {
  const accent = normalizeHexColor(hex);
  const { r, g, b } = hexToRgb(accent);
  return {
    accent,
    accentHover: darkenHex(accent, 0.14),
    accentSoft: `rgba(${r}, ${g}, ${b}, 0.12)`,
    accentRing: `rgba(${r}, ${g}, ${b}, 0.30)`,
    accentBorder: `rgba(${r}, ${g}, ${b}, 0.28)`,
    accentRgb: `${r}, ${g}, ${b}`,
    accentForeground: getContrastingForeground(accent),
  };
}

export function getChartPalette(accentHex: string | undefined | null): string[] {
  const primary = normalizeHexColor(accentHex);
  const deepAccent = darkenHex(primary, 0.24);
  return [primary, '#10B981', '#F59E0B', deepAccent, '#EF4444', '#64748B'];
}

export function getDocumentAccentColor(fallback = '#2563EB'): string {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return normalizeHexColor(fallback);
  }
  const raw = window.getComputedStyle(document.documentElement).getPropertyValue('--accent');
  return normalizeHexColor(raw, fallback);
}

export function applyAccentTokensToDocument(hex: string | undefined | null, persistCache = true): AccentTokens {
  const tokens = computeAccentTokens(hex);
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.style.setProperty('--accent', tokens.accent);
    root.style.setProperty('--accent-hover', tokens.accentHover);
    root.style.setProperty('--accent-soft', tokens.accentSoft);
    root.style.setProperty('--accent-ring', tokens.accentRing);
    root.style.setProperty('--accent-border', tokens.accentBorder);
    root.style.setProperty('--accent-rgb', tokens.accentRgb);
    root.style.setProperty('--accent-foreground', tokens.accentForeground);

    let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'theme-color';
      document.head.appendChild(meta);
    }
    meta.content = tokens.accent;
  }
  if (persistCache && typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(ACCENT_CACHE_KEY, tokens.accent);
    } catch {
      // Ignore storage quota errors
    }
  }
  return tokens;
}
