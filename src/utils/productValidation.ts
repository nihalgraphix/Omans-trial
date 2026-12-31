import type { Category, Product } from '../types';

export interface ProductSaveValidationInput {
  id?: string;
  name?: string;
  sku?: string;
  barcode?: string;
  description?: string;
  categoryId?: string;
  categoryName?: string;
  unitType?: string;
  purchaseCost?: number | string;
  wholesalePrice?: number | string;
  discountPercent?: number | string;
  availableStock?: number | string;
  minStockLevel?: number | string;
  expiryDate?: string;
  enabled?: boolean;
  featured?: boolean;
  archived?: boolean;
  promoLabel?: string;
  imageUrl?: string;
  shopPrices?: Record<string, number>;
}

export function generateFallbackSku(): string {
  const num = Math.floor(1000 + Math.random() * 8999);
  return `OM-${num}`;
}

export function sanitizeNonNegativeNumber(
  value: number | string | undefined | null,
  fallback = 0
): number {
  if (value === undefined || value === null || value === '') return fallback;
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return num;
}

export function sanitizeShopPrices(
  prices: Record<string, number> | undefined | null
): Record<string, number> {
  if (!prices || typeof prices !== 'object') return {};
  const clean: Record<string, number> = {};
  for (const [key, val] of Object.entries(prices)) {
    const num = Number(val);
    if (key && Number.isFinite(num) && num >= 0) {
      clean[key] = num;
    }
  }
  return clean;
}

/**
 * Normalizes and validates product form input so Barcode and Category are strictly optional,
 * blank SKUs auto-generate cleanly, and no NaN or undefined fields ever reach Firestore.
 */
export function normalizeProductPayload(params: {
  input: ProductSaveValidationInput;
  existing?: Product;
  categories: Category[];
  id: string;
  nowIso: string;
  normalizedImageUrl: string;
}): { ok: true; product: Product } | { ok: false; error: string } {
  const { input, existing, categories, id, nowIso, normalizedImageUrl } = params;

  const cleanName = (input.name ?? existing?.name ?? '').trim();
  if (!cleanName) {
    return { ok: false, error: 'Please enter a product name before saving.' };
  }

  const rawSku = (input.sku ?? '').trim().toUpperCase();
  const cleanSku = rawSku || existing?.sku?.trim().toUpperCase() || generateFallbackSku();

  const rawBarcode = input.barcode !== undefined ? input.barcode : (existing?.barcode ?? '');
  const cleanBarcode = String(rawBarcode || '').trim();

  const rawCategoryId = input.categoryId !== undefined ? input.categoryId : (existing?.categoryId ?? '');
  const cleanCategoryId = String(rawCategoryId || '').trim();
  const matchedCategory = cleanCategoryId
    ? categories.find((c) => c.id === cleanCategoryId)
    : undefined;
  const cleanCategoryName = cleanCategoryId
    ? matchedCategory?.name || (input.categoryName || existing?.categoryName || 'General').trim() || 'General'
    : 'General';

  const cleanUnitType =
    (input.unitType !== undefined ? input.unitType : existing?.unitType || '').trim() || 'Carton';

  const discountRaw = sanitizeNonNegativeNumber(
    input.discountPercent !== undefined ? input.discountPercent : existing?.discountPercent,
    0
  );

  const product: Product = {
    id,
    name: cleanName.slice(0, 160),
    sku: cleanSku.slice(0, 64),
    barcode: cleanBarcode.slice(0, 128),
    description: String(input.description ?? existing?.description ?? '').slice(0, 1000),
    categoryId: cleanCategoryId.slice(0, 128),
    categoryName: cleanCategoryName.slice(0, 120),
    unitType: cleanUnitType.slice(0, 32),
    purchaseCost: sanitizeNonNegativeNumber(
      input.purchaseCost !== undefined ? input.purchaseCost : existing?.purchaseCost,
      0
    ),
    wholesalePrice: sanitizeNonNegativeNumber(
      input.wholesalePrice !== undefined ? input.wholesalePrice : existing?.wholesalePrice,
      0
    ),
    discountPercent: Math.min(50, discountRaw),
    availableStock: Math.floor(
      sanitizeNonNegativeNumber(
        input.availableStock !== undefined ? input.availableStock : existing?.availableStock,
        0
      )
    ),
    reservedStock: Math.floor(sanitizeNonNegativeNumber(existing?.reservedStock, 0)),
    damagedStock: Math.floor(sanitizeNonNegativeNumber(existing?.damagedStock, 0)),
    expiredStock: Math.floor(sanitizeNonNegativeNumber(existing?.expiredStock, 0)),
    returnedStock: Math.floor(sanitizeNonNegativeNumber(existing?.returnedStock, 0)),
    minStockLevel: Math.floor(
      sanitizeNonNegativeNumber(
        input.minStockLevel !== undefined ? input.minStockLevel : existing?.minStockLevel,
        10
      )
    ),
    expiryDate: String(input.expiryDate ?? existing?.expiryDate ?? ''),
    enabled: input.enabled ?? existing?.enabled ?? true,
    featured: input.featured ?? existing?.featured ?? false,
    archived: input.archived ?? existing?.archived ?? false,
    promoLabel: String(input.promoLabel ?? existing?.promoLabel ?? '').slice(0, 80),
    imageUrl: normalizedImageUrl,
    shopPrices: sanitizeShopPrices(input.shopPrices ?? existing?.shopPrices),
    createdAt: existing?.createdAt || nowIso,
    updatedAt: nowIso,
  };

  return { ok: true, product };
}
