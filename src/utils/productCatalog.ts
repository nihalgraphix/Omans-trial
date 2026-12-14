import { OrderItem, Product } from '../types';

export interface OrderItemsSummary {
  itemCount: number;
  totalQuantity: number;
  visibleItems: OrderItem[];
  hiddenCount: number;
  csvSummary: string;
}

/**
 * Summarizes an order's line items for Executive Admin tables, pipeline cards,
 * and CSV exports without mutating the source array.
 */
export function summarizeOrderItems(
  items: OrderItem[] | undefined | null,
  maxVisible = 3
): OrderItemsSummary {
  const safeItems = Array.isArray(items) ? items : [];
  const limit = Math.max(1, Math.floor(maxVisible));
  const totalQuantity = safeItems.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
  const visibleItems = safeItems.slice(0, limit);
  const hiddenCount = Math.max(0, safeItems.length - visibleItems.length);
  const csvSummary = safeItems
    .map((item) => `${item.productName} x ${item.quantity}${item.unitType ? ` ${item.unitType}` : ''}`)
    .join('; ');

  return {
    itemCount: safeItems.length,
    totalQuantity,
    visibleItems,
    hiddenCount,
    csvSummary,
  };
}

/**
 * Returns a deduplicated list of non-empty image URLs for a product gallery,
 * starting with the primary `imageUrl` followed by any additional `images`.
 */
export function getProductGalleryImages(product: Pick<Product, 'imageUrl' | 'images'>): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  const pushUnique = (raw?: string) => {
    const cleaned = (raw || '').trim();
    if (!cleaned || seen.has(cleaned)) return;
    seen.add(cleaned);
    result.push(cleaned);
  };

  pushUnique(product.imageUrl);
  if (Array.isArray(product.images)) {
    for (const img of product.images) {
      pushUnique(img);
    }
  }

  return result;
}

/**
 * Clamps a requested cart/order quantity safely against available stock (when
 * enforceStock is true) or against the unrestricted order cap (100,000) when
 * storefront stock enforcement is disabled.
 */
export function clampOrderQuantity(
  requested: number,
  availableStock: number,
  enforceStock = true
): number {
  const normalized = Number.isFinite(requested) ? Math.floor(requested) : 1;
  if (!enforceStock) {
    return Math.max(1, Math.min(100000, normalized));
  }
  const maxStock = Math.max(0, Math.floor(Number.isFinite(availableStock) ? availableStock : 0));
  if (maxStock <= 0) return 0;
  return Math.max(1, Math.min(maxStock, normalized));
}

/**
 * Selects related products for the Product Detail page, prioritizing active
 * items in the same category and falling back to featured/other active products.
 */
export function getRelatedProducts(
  current: Product,
  allProducts: Product[],
  options: { showOutOfStock?: boolean; enforceStock?: boolean; limit?: number } = {}
): Product[] {
  const { showOutOfStock = true, enforceStock = true, limit = 6 } = options;
  const eligible = allProducts.filter((p) => {
    if (p.id === current.id) return false;
    if (p.archived || !p.enabled) return false;
    if (enforceStock && !showOutOfStock && p.availableStock <= 0) return false;
    return true;
  });

  const sorted = [...eligible].sort((a, b) => {
    const aSameCat = a.categoryId === current.categoryId ? 1 : 0;
    const bSameCat = b.categoryId === current.categoryId ? 1 : 0;
    if (aSameCat !== bSameCat) return bSameCat - aSameCat;

    if (enforceStock) {
      const aInStock = a.availableStock > 0 ? 1 : 0;
      const bInStock = b.availableStock > 0 ? 1 : 0;
      if (aInStock !== bInStock) return bInStock - aInStock;
    }

    const aFeatured = a.featured ? 1 : 0;
    const bFeatured = b.featured ? 1 : 0;
    if (aFeatured !== bFeatured) return bFeatured - aFeatured;

    return a.name.localeCompare(b.name);
  });

  return sorted.slice(0, Math.max(0, limit));
}
