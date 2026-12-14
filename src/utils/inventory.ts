import type { OrderItem, OrderStatus, Product, SiteSettings, UserProfile } from '../types';
import { ROLE_CONFIGS } from '../types';
import { roundMoney } from './accounting';

export const MAX_UNRESTRICTED_ORDER_QTY = 100000;

/**
 * Single storefront stock policy switch:
 * - true (default): show stock counts on the shopping web and block orders when out of stock.
 * - false: hide stock counts on the shopping web and allow ordering even when out of stock.
 */
export function isStorefrontStockEnforced(
  settings?: Pick<SiteSettings, 'enforceStorefrontStock'> | null
): boolean {
  return settings?.enforceStorefrontStock !== false;
}

export interface StockReservationResult {
  updatedProduct: Product;
  reservedDelta: number;
}

export function reserveProductStock(
  product: Product,
  quantity: number,
  options?: { enforceStock?: boolean }
): StockReservationResult {
  const enforceStock = options?.enforceStock !== false;
  if (!Number.isInteger(quantity) || quantity <= 0) {
    throw new Error('Quantity must be a positive whole number.');
  }
  if (!product.enabled || product.archived) {
    throw new Error(`Product "${product.name}" is currently unavailable.`);
  }
  if (enforceStock && product.availableStock < quantity) {
    throw new Error(
      `Insufficient stock for "${product.name}". Available: ${product.availableStock}, requested: ${quantity}.`
    );
  }
  const reservable = enforceStock
    ? quantity
    : Math.min(Math.max(0, product.availableStock), quantity);
  return {
    updatedProduct: {
      ...product,
      availableStock: product.availableStock - reservable,
      reservedStock: product.reservedStock + reservable,
    },
    reservedDelta: reservable,
  };
}

export function releaseReservedStock(product: Product, quantity: number): Product {
  const releaseQty = Math.min(quantity, product.reservedStock);
  return {
    ...product,
    availableStock: product.availableStock + releaseQty,
    reservedStock: product.reservedStock - releaseQty,
  };
}

export function deductReservedStock(product: Product, quantity: number): Product {
  if (product.reservedStock >= quantity) {
    return {
      ...product,
      reservedStock: product.reservedStock - quantity,
    };
  }
  const shortfall = quantity - product.reservedStock;
  if (product.availableStock < shortfall) {
    throw new Error(`Insufficient stock to deduct ${quantity} units of "${product.name}".`);
  }
  return {
    ...product,
    reservedStock: 0,
    availableStock: product.availableStock - shortfall,
  };
}

export function applyReturnToStock(
  product: Product,
  quantity: number,
  restockAsAvailable: boolean
): Product {
  return {
    ...product,
    availableStock: restockAsAvailable ? product.availableStock + quantity : product.availableStock,
    returnedStock: (product.returnedStock ?? 0) + quantity,
  };
}

export function getEffectiveWholesalePrice(
  product: Product,
  shop?: Pick<UserProfile, 'uid' | 'role' | 'customPrices'> | null
): { unitPrice: number; discountPercent: number } {
  const customProductPrice =
    (shop?.uid && product.shopPrices?.[shop.uid]) ??
    (shop?.customPrices && shop.customPrices[product.id]);

  if (typeof customProductPrice === 'number' && customProductPrice > 0) {
    return { unitPrice: roundMoney(customProductPrice), discountPercent: 0 };
  }

  const productDiscount = product.discountPercent ?? 0;
  const roleBonus = shop ? ROLE_CONFIGS[shop.role]?.discountBonusPct ?? 0 : 0;
  const totalDiscount = Math.min(50, productDiscount + roleBonus);
  const effectivePrice = roundMoney(product.wholesalePrice * (1 - totalDiscount / 100));

  return { unitPrice: effectivePrice, discountPercent: totalDiscount };
}

export function buildOrderLineItems(
  cartItems: { productId: string; quantity: number }[],
  productsById: Record<string, Product>,
  shop?: Pick<UserProfile, 'uid' | 'role' | 'customPrices'> | null
): {
  items: OrderItem[];
  subtotal: number;
  discountTotal: number;
  grandTotal: number;
  costOfGoods: number;
} {
  let subtotal = 0;
  let discountTotal = 0;
  let costOfGoods = 0;

  const items: OrderItem[] = cartItems.map(({ productId, quantity }) => {
    const product = productsById[productId];
    if (!product) {
      throw new Error(`Product ${productId} not found.`);
    }
    const { unitPrice, discountPercent } = getEffectiveWholesalePrice(product, shop);
    const grossLine = roundMoney(product.wholesalePrice * quantity);
    const lineTotal = roundMoney(unitPrice * quantity);
    const lineDiscount = roundMoney(Math.max(0, grossLine - lineTotal));
    const lineCost = roundMoney(product.purchaseCost * quantity);

    subtotal += grossLine;
    discountTotal += lineDiscount;
    costOfGoods += lineCost;

    return {
      productId: product.id,
      productName: product.name,
      sku: product.sku,
      unitType: product.unitType,
      quantity,
      unitPrice,
      purchaseCost: product.purchaseCost,
      discountPercent,
      lineTotal,
      lineCost,
    };
  });

  const grandTotal = roundMoney(Math.max(0, subtotal - discountTotal));

  return {
    items,
    subtotal: roundMoney(subtotal),
    discountTotal: roundMoney(discountTotal),
    grandTotal,
    costOfGoods: roundMoney(costOfGoods),
  };
}

export function computeInventoryValuation(products: Product[]): {
  totalPurchaseValue: number;
  totalWholesaleValue: number;
  totalUnitsAvailable: number;
  totalUnitsReserved: number;
  lowStockProducts: Product[];
} {
  let totalPurchaseValue = 0;
  let totalWholesaleValue = 0;
  let totalUnitsAvailable = 0;
  let totalUnitsReserved = 0;
  const lowStockProducts: Product[] = [];

  for (const p of products) {
    if (p.archived) continue;
    const totalPhysical = p.availableStock + p.reservedStock;
    totalPurchaseValue += totalPhysical * p.purchaseCost;
    totalWholesaleValue += totalPhysical * p.wholesalePrice;
    totalUnitsAvailable += p.availableStock;
    totalUnitsReserved += p.reservedStock;
    if (p.availableStock <= p.minStockLevel) {
      lowStockProducts.push(p);
    }
  }

  return {
    totalPurchaseValue: roundMoney(totalPurchaseValue),
    totalWholesaleValue: roundMoney(totalWholesaleValue),
    totalUnitsAvailable,
    totalUnitsReserved,
    lowStockProducts,
  };
}

export const ALLOWED_ADMIN_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  Pending: ['Approved', 'Rejected', 'Cancelled'],
  'Amendment Requested': ['Approved', 'Rejected', 'Cancelled'],
  Approved: ['Delivered', 'Delivery Failed', 'Cancelled'],
  'Delivery Failed': ['Approved', 'Delivered', 'Returned', 'Cancelled'],
  Delivered: ['Completed', 'Returned'],
  Completed: ['Returned'],
  Rejected: [],
  Cancelled: [],
  Returned: [],
};

export function canShopEditOrCancelOrder(status: OrderStatus): boolean {
  return status === 'Pending';
}

export function canShopRequestAmendment(status: OrderStatus): boolean {
  return status === 'Approved';
}

export function isValidAdminTransition(from: OrderStatus, to: OrderStatus): boolean {
  return ALLOWED_ADMIN_TRANSITIONS[from]?.includes(to) ?? false;
}
