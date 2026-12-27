export interface ParsedNumericDisplay {
  prefix: string;
  value: number;
  suffix: string;
  decimals: number;
  useGrouping: boolean;
  locale: 'en-IN' | 'en-US';
  raw: string;
}

const NUMERIC_TOKEN_RE = /^([+-]?)([^0-9+-]*)([+-]?(?:\d{1,3}(?:,\d{2,3})+|\d+)(?:\.\d+)?)(.*)$/;

/**
 * Parses a display string such as "₹1,24,500.50", "-₹320", "18.4%", or "42"
 * into animateable numeric parts. Returns null when the string cannot be
 * animated unambiguously (e.g., dates, IDs like "ORD-2026-001", ranges).
 */
export function parseNumericDisplay(raw: string): ParsedNumericDisplay | null {
  const text = String(raw ?? '').trim();
  if (!text) return null;
  // Avoid animating phone numbers, order codes, dates, or multi-number strings
  if (/\d\s*[-/:–—]\s*\d/.test(text)) return null;
  // If multiple separate digit groups appear (e.g. "3 of 12"), skip animating
  const allDigitRuns = text.match(/\d+/g);
  if (allDigitRuns && allDigitRuns.length > 1) {
    // Allow a single decimal/comma-formatted number, reject distinct runs separated by letters/spaces
    const withoutFormatted = text.replace(NUMERIC_TOKEN_RE, '');
    if (withoutFormatted !== '' || /\s/.test(text.replace(/^([+-]?[^0-9+-]*)/, '').replace(/([^\d,.]+)$/, ''))) {
      return null;
    }
  }

  const match = text.match(NUMERIC_TOKEN_RE);
  if (!match) return null;

  const [, leadSign = '', rawPrefix = '', numStr = '', rawSuffix = ''] = match;
  // Reject suffixes containing digits (e.g. "2h 15m" or "v1.2")
  if (/\d/.test(rawSuffix) || /\d/.test(rawPrefix)) return null;

  // Reject conflicting double signs
  if (leadSign && (numStr.startsWith('-') || numStr.startsWith('+'))) return null;

  const prefix = rawPrefix;
  const signedNumStr = leadSign ? `${leadSign}${numStr}` : numStr;

  const useGrouping = signedNumStr.includes(',');
  const cleanNum = signedNumStr.replace(/,/g, '');
  const value = Number(cleanNum);
  if (!Number.isFinite(value)) return null;

  const dotIdx = cleanNum.indexOf('.');
  const decimals = dotIdx >= 0 ? Math.min(4, cleanNum.length - dotIdx - 1) : 0;

  // Detect Indian grouping pattern (e.g. 1,24,500) vs standard (124,500)
  const intPart = signedNumStr.replace(/^[+-]/, '').split('.')[0] ?? '';
  const groups = intPart.split(',');
  const isIndianGrouping =
    groups.length >= 3 && groups[groups.length - 1].length === 3 && groups[groups.length - 2].length === 2;

  return {
    prefix,
    value,
    suffix: rawSuffix,
    decimals,
    useGrouping,
    locale: isIndianGrouping || prefix.includes('₹') ? 'en-IN' : 'en-US',
    raw: text,
  };
}

/**
 * Formats an interpolated value using the exact prefix, suffix, decimal
 * precision, and grouping style parsed from the target display string.
 */
export function formatAnimatedNumeric(
  parsed: ParsedNumericDisplay,
  currentValue: number
): string {
  const safe = Number.isFinite(currentValue) ? currentValue : 0;
  const isNegative = safe < 0 && Math.abs(safe) >= Math.pow(10, -parsed.decimals) / 2;
  const absVal = Math.abs(safe);

  const formattedNum = absVal.toLocaleString(parsed.locale, {
    useGrouping: parsed.useGrouping,
    minimumFractionDigits: parsed.decimals,
    maximumFractionDigits: parsed.decimals,
  });

  if (isNegative) {
    // Place minus before currency prefix for crisp display (e.g. "-₹1,200")
    return `-${parsed.prefix}${formattedNum}${parsed.suffix}`;
  }
  return `${parsed.prefix}${formattedNum}${parsed.suffix}`;
}
