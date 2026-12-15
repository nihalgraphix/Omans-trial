import { Product } from '../types';

export type ProductCodeStatusFilter = 'all' | 'active' | 'disabled' | 'archived' | 'missing_barcode';
export type ProductCodeSortBy = 'sku' | 'name' | 'category' | 'price' | 'stock';

export interface ProductCodeStats {
  totalProducts: number;
  activeProducts: number;
  codedSkuCount: number;
  barcodeAssignedCount: number;
  missingBarcodeCount: number;
  duplicateSkus: string[];
}

/**
 * Computes summary statistics for the Executive Admin Product Codes directory.
 */
export function computeProductCodeStats(products: Product[]): ProductCodeStats {
  let activeProducts = 0;
  let codedSkuCount = 0;
  let barcodeAssignedCount = 0;
  const skuFreq = new Map<string, number>();

  for (const p of products) {
    if (!p.archived && p.enabled) activeProducts += 1;
    const normalizedSku = (p.sku || '').trim().toUpperCase();
    if (normalizedSku) {
      codedSkuCount += 1;
      skuFreq.set(normalizedSku, (skuFreq.get(normalizedSku) || 0) + 1);
    }
    if ((p.barcode || '').trim()) {
      barcodeAssignedCount += 1;
    }
  }

  const duplicateSkus = Array.from(skuFreq.entries())
    .filter(([, count]) => count > 1)
    .map(([sku]) => sku)
    .sort();

  return {
    totalProducts: products.length,
    activeProducts,
    codedSkuCount,
    barcodeAssignedCount,
    missingBarcodeCount: Math.max(0, products.length - barcodeAssignedCount),
    duplicateSkus,
  };
}

/**
 * Filters and sorts products for the Product Codes viewing tab.
 */
export function filterAndSortProductCodes(
  products: Product[],
  options: {
    search?: string;
    categoryId?: string;
    statusFilter?: ProductCodeStatusFilter;
    sortBy?: ProductCodeSortBy;
  }
): Product[] {
  const q = (options.search || '').trim().toLowerCase();
  const categoryId = options.categoryId || 'all';
  const statusFilter = options.statusFilter || 'all';
  const sortBy = options.sortBy || 'sku';

  const filtered = products.filter((p) => {
    if (categoryId !== 'all' && p.categoryId !== categoryId) return false;

    if (statusFilter === 'active' && (p.archived || !p.enabled)) return false;
    if (statusFilter === 'disabled' && (p.archived || p.enabled)) return false;
    if (statusFilter === 'archived' && !p.archived) return false;
    if (statusFilter === 'missing_barcode' && Boolean((p.barcode || '').trim())) return false;

    if (!q) return true;
    return (
      (p.sku || '').toLowerCase().includes(q) ||
      (p.barcode || '').toLowerCase().includes(q) ||
      (p.name || '').toLowerCase().includes(q) ||
      (p.categoryName || '').toLowerCase().includes(q) ||
      (p.unitType || '').toLowerCase().includes(q)
    );
  });

  return [...filtered].sort((a, b) => {
    switch (sortBy) {
      case 'name':
        return a.name.localeCompare(b.name);
      case 'category':
        return (a.categoryName || '').localeCompare(b.categoryName || '') || a.sku.localeCompare(b.sku);
      case 'price':
        return b.wholesalePrice - a.wholesalePrice;
      case 'stock':
        return b.availableStock - a.availableStock;
      case 'sku':
      default:
        return (a.sku || '').localeCompare(b.sku || '');
    }
  });
}

/**
 * Builds CSV headers and rows for exporting the Product Codes sheet.
 */
export function buildProductCodesCsvData(products: Product[]): {
  headers: string[];
  rows: (string | number)[][];
} {
  return {
    headers: [
      'Product Code (SKU)',
      'Barcode',
      'Product Name',
      'Category',
      'Unit',
      'Wholesale Price',
      'Available Stock',
      'Status',
    ],
    rows: products.map((p) => [
      p.sku || '',
      p.barcode || '',
      p.name,
      p.categoryName || '',
      p.unitType || '',
      p.wholesalePrice,
      p.availableStock,
      p.archived ? 'Archived' : p.enabled ? 'Active' : 'Disabled',
    ]),
  };
}
