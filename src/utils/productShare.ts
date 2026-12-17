import type { Product } from '../types';
import { formatCurrency } from './accounting';

export interface ProductSharePayload {
  title: string;
  text: string;
  url: string;
}

export type ShareProductOutcome = 'shared' | 'copied' | 'cancelled' | 'failed';

/**
 * Builds a canonical deep-link URL pointing directly to a product in the catalog.
 */
export function buildProductShareUrl(productId: string, baseHref?: string): string {
  const cleanId = (productId || '').trim();
  const fallbackOrigin = 'https://localhost';
  const rawBase =
    (baseHref && baseHref.trim()) ||
    (typeof window !== 'undefined' && window.location?.href ? window.location.href : fallbackOrigin);

  try {
    const parsed = new URL(rawBase, fallbackOrigin);
    parsed.hash = '';
    if (cleanId) {
      parsed.searchParams.set('product', cleanId);
    } else {
      parsed.searchParams.delete('product');
    }
    return parsed.toString();
  } catch {
    if (!cleanId) return rawBase;
    const withoutHash = rawBase.split('#')[0];
    const sep = withoutHash.includes('?') ? '&' : '?';
    return `${withoutHash}${sep}product=${encodeURIComponent(cleanId)}`;
  }
}

/**
 * Constructs a clean Web Share title, summary text, and deep-link URL for a product.
 */
export function buildProductSharePayload(
  product: Pick<Product, 'id' | 'name' | 'sku' | 'unitType' | 'wholesalePrice'>,
  options: {
    brandName?: string;
    currencySymbol?: string;
    baseHref?: string;
    unitPrice?: number;
  } = {}
): ProductSharePayload {
  const brand = (options.brandName || "Oman's").trim() || "Oman's";
  const sym = options.currencySymbol ?? '₹';
  const effectivePrice =
    typeof options.unitPrice === 'number' && Number.isFinite(options.unitPrice)
      ? options.unitPrice
      : product.wholesalePrice;

  const formattedPrice = formatCurrency(effectivePrice, sym);
  const url = buildProductShareUrl(product.id, options.baseHref);
  const skuPart = product.sku ? ` · SKU ${product.sku}` : '';

  return {
    title: `${product.name} — ${brand}`,
    text: `${product.name} (${formattedPrice} / ${product.unitType})${skuPart}`,
    url,
  };
}

/**
 * Copies text reliably using the async Clipboard API with a DOM textarea fallback
 * so copy works inside embedded iframes and older browsers.
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  const value = text ?? '';
  if (!value) return false;

  if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      // Fall through to execCommand fallback
    }
  }

  if (typeof document === 'undefined' || !document.body) {
    return false;
  }

  const textarea = document.createElement('textarea');
  textarea.value = value;
  textarea.setAttribute('readonly', 'true');
  textarea.style.position = 'fixed';
  textarea.style.top = '-9999px';
  textarea.style.left = '-9999px';
  textarea.style.opacity = '0';

  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();
  textarea.setSelectionRange(0, value.length);

  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  } finally {
    document.body.removeChild(textarea);
  }
  return ok;
}

/**
 * Shares a product using the native Web Share API when available, falling back
 * to copying the direct product link when sharing is unsupported.
 */
export async function shareProductLink(payload: ProductSharePayload): Promise<ShareProductOutcome> {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: payload.title,
        text: payload.text,
        url: payload.url,
      });
      return 'shared';
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return 'cancelled';
      }
      // Fall through to clipboard copy on unsupported / permission-restricted contexts
    }
  }

  const copied = await copyTextToClipboard(payload.url);
  return copied ? 'copied' : 'failed';
}
