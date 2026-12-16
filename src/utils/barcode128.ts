import type { Product, SiteSettings } from '../types';
import { roundMoney } from './accounting';

export const DEFAULT_STICKER_ADDRESS = 'Chakkaraparambu road Chakkraparambu Cochin 682032';
export const DEFAULT_STICKER_PHONE = '9895673344';

export type StickerSizeId = '49x30' | '70x50' | '50x30' | '75x50' | '100x70';

export interface StickerSizeSpec {
  id: StickerSizeId;
  label: string;
  widthMm: number;
  heightMm: number;
  description: string;
}

export const STICKER_SIZE_PRESETS: Record<StickerSizeId, StickerSizeSpec> = {
  '49x30': {
    id: '49x30',
    label: '49 × 30 mm',
    widthMm: 49,
    heightMm: 30,
    description: 'Default 6×7 A4 landscape label',
  },
  '70x50': {
    id: '70x50',
    label: '70 × 50 mm (7×5 cm)',
    widthMm: 70,
    heightMm: 50,
    description: '7×5 cm A4 wholesale label',
  },
  '50x30': {
    id: '50x30',
    label: '50 × 30 mm',
    widthMm: 50,
    heightMm: 30,
    description: 'Compact pouch / jar label',
  },
  '75x50': {
    id: '75x50',
    label: '75 × 50 mm',
    widthMm: 75,
    heightMm: 50,
    description: 'Standard retail & wholesale sticker',
  },
  '100x70': {
    id: '100x70',
    label: '100 × 70 mm',
    widthMm: 100,
    heightMm: 70,
    description: 'Large carton & case label',
  },
};

export interface ProductStickerDraft {
  productName: string;
  barcodeValue: string;
  skuLabel: string;
  priceText: string;
  unitLabel: string;
  packedDate: string;
  expiryDate: string;
  address: string;
  phone: string;
  showLogo: boolean;
  showAddress: boolean;
}

export interface Code128Bar {
  x: number;
  w: number;
}

export interface Code128EncodingResult {
  encodedText: string;
  binary: string;
  totalModules: number;
  bars: Code128Bar[];
  checksum: number;
}

/**
 * Standard ISO/IEC 15417 Code 128 symbol patterns (values 0..106).
 * Even-indexed digits are bar widths, odd-indexed digits are space widths;
 * Stop symbol (106) has 7 widths (bar-space-bar-space-bar-space-bar).
 */
const CODE128_PATTERNS: readonly string[] = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
];

const START_CODE_B = 104;
const STOP_CODE = 106;

/**
 * Sanitizes text to printable Code-128B ASCII range (0x20..0x7E).
 */
export function normalizeCode128Input(raw: string): string {
  const cleaned = (raw || '')
    .trim()
    .replace(/[^\x20-\x7E]/g, '');
  return cleaned || 'OMANS-001';
}

/**
 * Encodes an alphanumeric string into ISO/IEC 15417 Code 128B bars.
 */
export function encodeCode128B(raw: string): Code128EncodingResult {
  const encodedText = normalizeCode128Input(raw);
  const symbolIndices: number[] = [START_CODE_B];
  let weightedSum = START_CODE_B;

  for (let i = 0; i < encodedText.length; i++) {
    const code = encodedText.charCodeAt(i) - 32;
    const clamped = Math.max(0, Math.min(94, code));
    symbolIndices.push(clamped);
    weightedSum += clamped * (i + 1);
  }

  const checksum = weightedSum % 103;
  symbolIndices.push(checksum, STOP_CODE);

  const bars: Code128Bar[] = [];
  let binary = '';
  let moduleCursor = 0;

  for (const symIdx of symbolIndices) {
    const pattern = CODE128_PATTERNS[symIdx];
    for (let j = 0; j < pattern.length; j++) {
      const width = Number(pattern[j]);
      const isBar = j % 2 === 0;
      if (isBar) {
        bars.push({ x: moduleCursor, w: width });
      }
      binary += (isBar ? '1' : '0').repeat(width);
      moduleCursor += width;
    }
  }

  return {
    encodedText,
    binary,
    totalModules: moduleCursor,
    bars,
    checksum,
  };
}

export function toLocalDateInputKey(date = new Date()): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function addMonthsToDateKey(baseDateKey: string, months: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((baseDateKey || '').trim());
  const base = match
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    : new Date();
  const target = new Date(base.getFullYear(), base.getMonth() + months, base.getDate());
  return toLocalDateInputKey(target);
}

export function formatStickerDate(dateStr?: string): string {
  const clean = (dateStr || '').trim();
  if (!clean) return '—';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(clean);
  if (match) {
    const d = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    return d.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  }
  const parsed = new Date(clean);
  if (Number.isNaN(parsed.getTime())) return clean;
  return parsed.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatStickerPriceDisplay(
  priceText: string,
  currencySymbol = '₹',
  unitLabel?: string
): string {
  const clean = (priceText || '').trim();
  const safeSym = currencySymbol || '₹';
  if (!clean) return `${safeSym} 0.00`;
  const numeric = Number(clean);
  const priceCore = Number.isFinite(numeric)
    ? `${safeSym} ${roundMoney(numeric).toLocaleString('en-IN', {
        minimumFractionDigits: numeric % 1 === 0 ? 0 : 2,
        maximumFractionDigits: 2,
      })}`
    : clean.startsWith(safeSym) || clean.startsWith('Rs')
    ? clean
    : `${safeSym} ${clean}`;
  return unitLabel && unitLabel.trim() ? `${priceCore} / ${unitLabel.trim()}` : priceCore;
}

export function createStickerDraft(
  product: Product | null | undefined,
  settings?: Pick<SiteSettings, 'businessAddress' | 'contactPhone'> | null,
  now = new Date()
): ProductStickerDraft {
  const packedDate = toLocalDateInputKey(now);
  const rawExpiry = (product?.expiryDate || '').trim();
  const expiryDate = /^\d{4}-\d{2}-\d{2}/.test(rawExpiry) ? rawExpiry.slice(0, 10) : '';
  const priceNumber = product ? roundMoney(product.wholesalePrice) : 0;

  return {
    productName: product?.name || "Oman's Product",
    barcodeValue: (product?.barcode || product?.sku || 'OMANS-001').trim(),
    skuLabel: (product?.sku || '').trim(),
    priceText: priceNumber > 0 ? String(priceNumber) : '0',
    unitLabel: (product?.unitType || '').trim(),
    packedDate,
    expiryDate,
    address: DEFAULT_STICKER_ADDRESS,
    phone: DEFAULT_STICKER_PHONE,
    showLogo: true,
    showAddress: true,
  };
}
