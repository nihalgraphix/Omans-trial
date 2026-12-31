import {
  OfflineSale,
  OfflineSaleCollectionEntry,
  OfflineSaleItem,
  PaymentCollectionStatus,
  PaymentStatus,
  Product,
} from '../types';
import { roundMoney } from './accounting';

export interface OfflineSaleDraftLine {
  rowId: string;
  productId: string;
  quantity: number;
  unitPrice: number;
  priceManuallyEdited?: boolean;
}

export interface OfflineSaleSummary {
  lineCount: number;
  totalUnits: number;
  subtotal: number;
  discount: number;
  grandTotal: number;
  cashReceived: number;
  outstandingBalance: number;
  costOfGoods: number;
  grossProfit: number;
  paymentStatus: PaymentStatus;
}

export type OfflineSaleLineValidationResult =
  | {
      valid: true;
      items: OfflineSaleItem[];
      subtotal: number;
      costOfGoods: number;
    }
  | {
      valid: false;
      error: string;
    };

export type OfflineDueCollectionResult =
  | {
      valid: true;
      cashReceived: number;
      outstandingBalance: number;
      paymentStatus: PaymentStatus;
      entry: OfflineSaleCollectionEntry;
      collectionHistory: OfflineSaleCollectionEntry[];
    }
  | {
      valid: false;
      error: string;
    };

/**
 * Creates a draft line for a catalog product, automatically populating selling price from wholesalePrice.
 */
export function createDraftLineForProduct(
  product: Pick<Product, 'id' | 'wholesalePrice'>,
  rowId: string,
  quantity = 1
): OfflineSaleDraftLine {
  return {
    rowId,
    productId: product.id,
    quantity: Math.max(1, Math.floor(quantity || 1)),
    unitPrice: roundMoney(Math.max(0, Number(product.wholesalePrice) || 0)),
    priceManuallyEdited: false,
  };
}

/**
 * Switches the product on an existing draft line and auto-fills its selling price from the selected product.
 */
export function selectProductOnDraftLine(
  line: OfflineSaleDraftLine,
  product: Pick<Product, 'id' | 'wholesalePrice' | 'availableStock'>
): OfflineSaleDraftLine {
  const maxStock = Math.max(1, Number(product.availableStock) || 1);
  const clampedQty = Math.min(maxStock, Math.max(1, Math.floor(Number(line.quantity) || 1)));
  return {
    ...line,
    productId: product.id,
    quantity: clampedQty,
    unitPrice: roundMoney(Math.max(0, Number(product.wholesalePrice) || 0)),
    priceManuallyEdited: false,
  };
}

/**
 * Picks the next unselected in-stock product (or first available product) when adding a new product row.
 */
export function pickNextAvailableProduct(
  activeProducts: Product[],
  existingLines: OfflineSaleDraftLine[]
): Product | undefined {
  const usedIds = new Set(existingLines.map((l) => l.productId));
  return activeProducts.find((p) => !usedIds.has(p.id)) ?? activeProducts[0];
}

/**
 * Validates and builds OfflineSaleItem[] from multiple draft product rows.
 * Checks combined requested quantity per product against available stock so duplicate rows can never oversell stock.
 */
export function validateAndBuildOfflineSaleItems(
  draftLines: OfflineSaleDraftLine[],
  products: Product[]
): OfflineSaleLineValidationResult {
  if (!draftLines || draftLines.length === 0) {
    return { valid: false, error: 'Add at least one product to record an offline sale.' };
  }

  const productMap = new Map<string, Product>();
  products.forEach((p) => productMap.set(p.id, p));

  const qtyByProduct = new Map<string, number>();
  const builtItems: OfflineSaleItem[] = [];

  for (let idx = 0; idx < draftLines.length; idx += 1) {
    const line = draftLines[idx];
    const prod = productMap.get(line.productId);
    if (!prod) {
      return { valid: false, error: `Row ${idx + 1}: Please select a valid product.` };
    }
    const qty = Math.floor(Number(line.quantity) || 0);
    if (qty <= 0) {
      return { valid: false, error: `Row ${idx + 1} (${prod.name}): Quantity must be at least 1.` };
    }
    const nextCombinedQty = (qtyByProduct.get(prod.id) || 0) + qty;
    if (nextCombinedQty > prod.availableStock) {
      return {
        valid: false,
        error: `Insufficient stock for ${prod.name}. Requested ${nextCombinedQty}, available ${prod.availableStock}.`,
      };
    }
    qtyByProduct.set(prod.id, nextCombinedQty);

    const rawPrice = Number(line.unitPrice);
    const unitPrice = roundMoney(
      Number.isFinite(rawPrice) && rawPrice >= 0 ? rawPrice : prod.wholesalePrice
    );
    const purchaseCost = roundMoney(Math.max(0, Number(prod.purchaseCost) || 0));
    const lineTotal = roundMoney(unitPrice * qty);
    const lineCost = roundMoney(purchaseCost * qty);

    // Consolidate identical product + identical unitPrice into a single clean line
    const existingSame = builtItems.find(
      (it) => it.productId === prod.id && Math.abs(it.unitPrice - unitPrice) < 0.001
    );
    if (existingSame) {
      existingSame.quantity += qty;
      existingSame.lineTotal = roundMoney(existingSame.unitPrice * existingSame.quantity);
      existingSame.lineCost = roundMoney(existingSame.purchaseCost * existingSame.quantity);
    } else {
      builtItems.push({
        productId: prod.id,
        productName: prod.name,
        sku: prod.sku,
        unitType: prod.unitType,
        quantity: qty,
        unitPrice,
        purchaseCost,
        lineTotal,
        lineCost,
      });
    }
  }

  const subtotal = roundMoney(builtItems.reduce((sum, it) => sum + it.lineTotal, 0));
  const costOfGoods = roundMoney(builtItems.reduce((sum, it) => sum + it.lineCost, 0));

  return {
    valid: true,
    items: builtItems,
    subtotal,
    costOfGoods,
  };
}

/**
 * Live financial summary calculator for multi-product offline wholesale sales.
 */
export function calculateOfflineSaleSummary(
  draftLines: OfflineSaleDraftLine[],
  products: Product[],
  rawDiscount: number,
  rawCashReceived: number
): OfflineSaleSummary {
  const productMap = new Map<string, Product>();
  products.forEach((p) => productMap.set(p.id, p));

  let subtotal = 0;
  let costOfGoods = 0;
  let totalUnits = 0;
  let lineCount = 0;

  for (const line of draftLines) {
    const prod = productMap.get(line.productId);
    if (!prod) continue;
    const qty = Math.max(0, Math.floor(Number(line.quantity) || 0));
    if (qty <= 0) continue;
    const unitPrice = Math.max(
      0,
      Number.isFinite(Number(line.unitPrice)) ? Number(line.unitPrice) : prod.wholesalePrice
    );
    subtotal += unitPrice * qty;
    costOfGoods += (Number(prod.purchaseCost) || 0) * qty;
    totalUnits += qty;
    lineCount += 1;
  }

  subtotal = roundMoney(subtotal);
  costOfGoods = roundMoney(costOfGoods);
  const discount = roundMoney(Math.min(subtotal, Math.max(0, Number(rawDiscount) || 0)));
  const grandTotal = roundMoney(Math.max(0, subtotal - discount));
  const cashReceived = roundMoney(Math.min(grandTotal, Math.max(0, Number(rawCashReceived) || 0)));
  const outstandingBalance = roundMoney(Math.max(0, grandTotal - cashReceived));
  const grossProfit = roundMoney(grandTotal - costOfGoods);
  const paymentStatus: PaymentStatus =
    outstandingBalance <= 0.01 && grandTotal > 0
      ? 'Paid'
      : cashReceived > 0
      ? 'Partial'
      : 'Unpaid';

  return {
    lineCount,
    totalUnits,
    subtotal,
    discount,
    grandTotal,
    cashReceived,
    outstandingBalance,
    costOfGoods,
    grossProfit,
    paymentStatus,
  };
}

/**
 * Returns the 3-state collection status for an offline sale so it aligns seamlessly with Payments & Collections.
 */
export function getOfflineSaleCollectionStatus(
  sale: Pick<OfflineSale, 'grandTotal' | 'cashReceived' | 'outstandingBalance'>
): PaymentCollectionStatus {
  const total = roundMoney(Math.max(0, Number(sale.grandTotal) || 0));
  const received = roundMoney(Math.max(0, Number(sale.cashReceived) || 0));
  const remaining = roundMoney(Math.max(0, total - received));

  if (total > 0 && remaining <= 0.01) return 'Completed';
  if (received > 0.01) return 'Pending Payment';
  return 'Not Completed';
}

/**
 * Applies a subsequent cash collection against an offline wholesale sale's due balance.
 */
export function applyOfflineDueCollection(
  sale: OfflineSale,
  rawAmount: number,
  meta: {
    id: string;
    receiptNumber: string;
    method?: string;
    collectedBy?: string;
    notes?: string;
    createdAt: string;
  }
): OfflineDueCollectionResult {
  if (sale.reversed) {
    return { valid: false, error: 'Cannot collect payment on a reversed offline sale.' };
  }
  const currentOutstanding = roundMoney(Math.max(0, sale.grandTotal - sale.cashReceived));
  if (currentOutstanding <= 0.01) {
    return { valid: false, error: 'This offline sale has no remaining due balance.' };
  }

  const amount = roundMoney(Number(rawAmount) || 0);
  if (amount <= 0) {
    return { valid: false, error: 'Enter a valid collection amount greater than 0.' };
  }
  if (amount > currentOutstanding + 0.01) {
    return {
      valid: false,
      error: `Collection amount cannot exceed the remaining due balance (${currentOutstanding.toFixed(2)}).`,
    };
  }

  const appliedAmount = roundMoney(Math.min(amount, currentOutstanding));
  const nextCashReceived = roundMoney(Math.min(sale.grandTotal, sale.cashReceived + appliedAmount));
  const nextOutstanding = roundMoney(Math.max(0, sale.grandTotal - nextCashReceived));
  const paymentStatus: PaymentStatus =
    nextOutstanding <= 0.01 ? 'Paid' : nextCashReceived > 0 ? 'Partial' : 'Unpaid';

  const entry: OfflineSaleCollectionEntry = {
    id: meta.id,
    receiptNumber: meta.receiptNumber,
    amount: appliedAmount,
    method: meta.method?.trim() || 'Offline Cash Collection',
    ...(meta.collectedBy?.trim() ? { collectedBy: meta.collectedBy.trim() } : {}),
    ...(meta.notes?.trim() ? { notes: meta.notes.trim() } : {}),
    createdAt: meta.createdAt,
  };

  const existingHistory = Array.isArray(sale.collectionHistory) ? sale.collectionHistory : [];

  return {
    valid: true,
    cashReceived: nextCashReceived,
    outstandingBalance: nextOutstanding,
    paymentStatus,
    entry,
    collectionHistory: [entry, ...existingHistory],
  };
}

export type OfflineCashReceivedUpdateResult =
  | { valid: false; error: string }
  | {
      valid: true;
      cashReceived: number;
      outstandingBalance: number;
      paymentStatus: PaymentStatus;
      delta: number;
      entry: OfflineSaleCollectionEntry;
      collectionHistory: OfflineSaleCollectionEntry[];
    };

/**
 * Replaces an offline wholesale sale's total cash received directly (editing the amount rather than adding onto it).
 */
export function setOfflineSaleCashReceived(
  sale: OfflineSale,
  rawCashReceived: number,
  meta: {
    id: string;
    receiptNumber: string;
    method?: string;
    collectedBy?: string;
    notes?: string;
    createdAt: string;
  }
): OfflineCashReceivedUpdateResult {
  if (sale.reversed) {
    return { valid: false, error: 'Cannot update cash received on a reversed offline sale.' };
  }
  const grandTotal = roundMoney(Math.max(0, Number(sale.grandTotal) || 0));
  const previousReceived = roundMoney(Math.min(grandTotal, Math.max(0, Number(sale.cashReceived) || 0)));
  const parsed = Number(rawCashReceived);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return { valid: false, error: 'Cash received cannot be negative.' };
  }
  const roundedNext = roundMoney(parsed);
  if (roundedNext > grandTotal + 0.01) {
    return {
      valid: false,
      error: `Cash received cannot exceed the bill total (${grandTotal.toFixed(2)}).`,
    };
  }
  const nextCashReceived = roundMoney(Math.min(grandTotal, Math.max(0, roundedNext)));
  const delta = roundMoney(nextCashReceived - previousReceived);
  if (Math.abs(delta) <= 0.009) {
    return { valid: false, error: 'Cash received amount is unchanged.' };
  }

  const nextOutstanding = roundMoney(Math.max(0, grandTotal - nextCashReceived));
  const paymentStatus: PaymentStatus =
    grandTotal > 0 && nextOutstanding <= 0.01
      ? 'Paid'
      : nextCashReceived > 0.01
      ? 'Partial'
      : 'Unpaid';

  const autoNote = `Updated cash received from ${previousReceived.toFixed(2)} to ${nextCashReceived.toFixed(2)}`;
  const customNote = meta.notes?.trim();

  const entry: OfflineSaleCollectionEntry = {
    id: meta.id,
    receiptNumber: meta.receiptNumber,
    amount: delta,
    method: meta.method?.trim() || 'Offline Cash Collection',
    ...(meta.collectedBy?.trim() ? { collectedBy: meta.collectedBy.trim() } : {}),
    notes: customNote ? `${customNote} (${autoNote})` : autoNote,
    createdAt: meta.createdAt,
  };

  const existingHistory = Array.isArray(sale.collectionHistory) ? sale.collectionHistory : [];

  return {
    valid: true,
    cashReceived: nextCashReceived,
    outstandingBalance: nextOutstanding,
    paymentStatus,
    delta,
    entry,
    collectionHistory: [entry, ...existingHistory],
  };
}

