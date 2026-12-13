import type {
  OfflineSale,
  Order,
  OrderItem,
  PaymentCollectionStatus,
  PaymentRecord,
  PaymentStatus,
} from '../types';
import { getOrderPaymentCollectionState, roundMoney } from './accounting';

export interface RecomputedOrderPaymentState {
  cashReceived: number;
  outstandingBalance: number;
  paymentStatus: PaymentStatus;
  collectionStatus: PaymentCollectionStatus;
}

/**
 * Recalculates an order's cumulative cash received, remaining balance, and payment status
 * after any payment record linked to that order is edited or deleted.
 */
export function recalculateOrderAfterPaymentsChange(
  orderGrandTotal: number,
  remainingOrderPayments: Pick<PaymentRecord, 'amount'>[]
): RecomputedOrderPaymentState {
  const totalPaid = roundMoney(
    remainingOrderPayments.reduce((sum, p) => sum + Math.max(0, Number(p.amount) || 0), 0)
  );
  const clampedCash = roundMoney(Math.min(Math.max(0, orderGrandTotal), totalPaid));
  const outstandingBalance = roundMoney(Math.max(0, orderGrandTotal - clampedCash));
  const paymentStatus: PaymentStatus =
    outstandingBalance <= 0 && orderGrandTotal > 0
      ? 'Paid'
      : clampedCash > 0
      ? 'Partial'
      : 'Unpaid';
  const collectionStatus = getOrderPaymentCollectionState({
    grandTotal: orderGrandTotal,
    cashReceived: clampedCash,
  }).status;

  return {
    cashReceived: clampedCash,
    outstandingBalance,
    paymentStatus,
    collectionStatus,
  };
}

/**
 * Recalculates an order's monetary totals after an admin edits ordered line item quantities.
 */
export function recalculateOrderItemsTotals(
  items: OrderItem[],
  cashReceived: number
): {
  items: OrderItem[];
  subtotal: number;
  grandTotal: number;
  costOfGoods: number;
  outstandingBalance: number;
  paymentStatus: PaymentStatus;
} {
  const normalizedItems = items
    .filter((it) => Number(it.quantity) > 0)
    .map((it) => {
      const qty = Math.max(1, Math.floor(Number(it.quantity)));
      const unitPrice = roundMoney(Math.max(0, Number(it.unitPrice) || 0));
      const purchaseCost = roundMoney(Math.max(0, Number(it.purchaseCost) || 0));
      return {
        ...it,
        quantity: qty,
        unitPrice,
        purchaseCost,
        lineTotal: roundMoney(qty * unitPrice),
        lineCost: roundMoney(qty * purchaseCost),
      };
    });

  const subtotal = roundMoney(normalizedItems.reduce((s, i) => s + i.lineTotal, 0));
  const grandTotal = subtotal;
  const costOfGoods = roundMoney(normalizedItems.reduce((s, i) => s + i.lineCost, 0));
  const safeCash = roundMoney(Math.max(0, Number(cashReceived) || 0));
  const outstandingBalance = roundMoney(Math.max(0, grandTotal - safeCash));
  const paymentStatus: PaymentStatus =
    outstandingBalance <= 0 && grandTotal > 0
      ? 'Paid'
      : safeCash > 0
      ? 'Partial'
      : 'Unpaid';

  return {
    items: normalizedItems,
    subtotal,
    grandTotal,
    costOfGoods,
    outstandingBalance,
    paymentStatus,
  };
}

/**
 * Recalculates an offline sale's grandTotal, balance, and payment status after editing discount or cash received.
 */
export function recalculateOfflineSaleValues(
  sale: Pick<OfflineSale, 'subtotal' | 'discount' | 'cashReceived'>,
  updates: { discount?: number; cashReceived?: number }
): {
  discount: number;
  grandTotal: number;
  cashReceived: number;
  outstandingBalance: number;
  paymentStatus: PaymentStatus;
} {
  const subtotal = roundMoney(Math.max(0, Number(sale.subtotal) || 0));
  const discount = roundMoney(
    Math.min(subtotal, Math.max(0, updates.discount !== undefined ? Number(updates.discount) : sale.discount))
  );
  const grandTotal = roundMoney(Math.max(0, subtotal - discount));
  const cashReceived = roundMoney(
    Math.min(
      grandTotal,
      Math.max(0, updates.cashReceived !== undefined ? Number(updates.cashReceived) : sale.cashReceived)
    )
  );
  const outstandingBalance = roundMoney(Math.max(0, grandTotal - cashReceived));
  const paymentStatus: PaymentStatus =
    outstandingBalance <= 0 && grandTotal > 0
      ? 'Paid'
      : cashReceived > 0
      ? 'Partial'
      : 'Unpaid';

  return {
    discount,
    grandTotal,
    cashReceived,
    outstandingBalance,
    paymentStatus,
  };
}

export function canDeleteOrderCleanly(order: Pick<Order, 'status'>): boolean {
  return Boolean(order.status);
}
