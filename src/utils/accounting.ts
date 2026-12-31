import type {
  DateRangePreset,
  Expense,
  OfflineSale,
  Order,
  OrderItem,
  OrderStatus,
  PaymentCollectionStatus,
  PaymentRecord,
  PaymentRecordItem,
  ShopLedgerEntry,
} from '../types';

export const RECOGNIZED_REVENUE_STATUSES: ReadonlySet<OrderStatus> = new Set([
  'Approved',
  'Delivered',
  'Completed',
]);

export const COMPLETED_ORDER_STATUSES: ReadonlySet<OrderStatus> = new Set([
  'Delivered',
  'Completed',
]);

export interface DateBounds {
  start: Date | null;
  end: Date | null;
}

export function getDateRangeBounds(
  preset: DateRangePreset,
  customStart?: string,
  customEnd?: string,
  referenceDate: Date = new Date()
): DateBounds {
  const now = new Date(referenceDate);
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
  const endOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);

  switch (preset) {
    case 'today':
      return { start: startOfDay(now), end: endOfDay(now) };
    case 'yesterday': {
      const y = new Date(now);
      y.setDate(y.getDate() - 1);
      return { start: startOfDay(y), end: endOfDay(y) };
    }
    case 'last7': {
      const s = new Date(now);
      s.setDate(s.getDate() - 6);
      return { start: startOfDay(s), end: endOfDay(now) };
    }
    case 'thisMonth':
      return {
        start: new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0),
        end: endOfDay(now),
      };
    case 'prevMonth':
      return {
        start: new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0, 0),
        end: new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999),
      };
    case 'thisYear':
      return {
        start: new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0),
        end: endOfDay(now),
      };
    case 'custom': {
      const parseLocal = (raw?: string): Date | null => {
        if (!raw) return null;
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw.trim());
        if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
        const fallback = new Date(raw);
        return Number.isNaN(fallback.getTime()) ? null : fallback;
      };
      const sParsed = parseLocal(customStart);
      const eParsed = parseLocal(customEnd);
      const s = sParsed ? startOfDay(sParsed) : null;
      const e = eParsed ? endOfDay(eParsed) : null;
      return {
        start: s && !Number.isNaN(s.getTime()) ? s : null,
        end: e && !Number.isNaN(e.getTime()) ? e : null,
      };
    }
    case 'all':
    default:
      return { start: null, end: null };
  }
}

export function isWithinBounds(isoDate: string, bounds: DateBounds): boolean {
  if (!bounds.start && !bounds.end) return true;
  const ts = new Date(isoDate).getTime();
  if (Number.isNaN(ts)) return false;
  if (bounds.start && ts < bounds.start.getTime()) return false;
  if (bounds.end && ts > bounds.end.getTime()) return false;
  return true;
}

export interface OnlineFinancialMetrics {
  grossOrderValue: number;
  recognizedRevenue: number;
  completedSales: number;
  pendingOrderValue: number;
  cashReceived: number;
  outstandingReceivables: number;
  partialCollectionsCount: number;
  costOfGoodsSold: number;
  operatingExpenses: number;
  grossProfit: number;
  netProfit: number;
  totalOrders: number;
  pendingOrders: number;
  completedOrders: number;
  cancelledOrders: number;
  returnedOrders: number;
}

export interface OfflineFinancialMetrics {
  grossSales: number;
  recognizedRevenue: number;
  cashReceived: number;
  outstandingReceivables: number;
  costOfGoodsSold: number;
  operatingExpenses: number;
  grossProfit: number;
  netProfit: number;
  salesCount: number;
}

export interface CombinedFinancialMetrics {
  online: OnlineFinancialMetrics;
  offline: OfflineFinancialMetrics;
  combinedRevenue: number;
  combinedCashReceived: number;
  combinedOutstanding: number;
  combinedCogs: number;
  combinedExpenses: number;
  combinedGrossProfit: number;
  combinedNetProfit: number;
}

export function computeOnlineMetrics(
  orders: Order[],
  expenses: Expense[],
  bounds: DateBounds = { start: null, end: null }
): OnlineFinancialMetrics {
  const scopedOrders = orders.filter((o) => isWithinBounds(o.createdAt, bounds));
  const scopedExpenses = expenses.filter(
    (e) => !e.reversed && e.source === 'online' && isWithinBounds(e.createdAt, bounds)
  );

  let grossOrderValue = 0;
  let recognizedRevenue = 0;
  let completedSales = 0;
  let pendingOrderValue = 0;
  let cashReceived = 0;
  let outstandingReceivables = 0;
  let partialCollectionsCount = 0;
  let costOfGoodsSold = 0;
  let pendingOrders = 0;
  let completedOrders = 0;
  let cancelledOrders = 0;
  let returnedOrders = 0;

  for (const order of scopedOrders) {
    grossOrderValue += order.grandTotal;

    if (order.status === 'Pending' || order.status === 'Amendment Requested') {
      pendingOrders += 1;
      pendingOrderValue += order.grandTotal;
    } else if (order.status === 'Cancelled' || order.status === 'Rejected') {
      cancelledOrders += 1;
    } else if (order.status === 'Returned') {
      returnedOrders += 1;
    }

    // Strict accrual recognition: never count Pending/Rejected/Cancelled/Returned as recognized revenue
    if (RECOGNIZED_REVENUE_STATUSES.has(order.status)) {
      recognizedRevenue += order.grandTotal;
      costOfGoodsSold += order.costOfGoods;
      const collected = Math.min(order.cashReceived, order.grandTotal);
      const receivable = Math.max(0, order.grandTotal - collected);
      cashReceived += collected;
      outstandingReceivables += receivable;
      if (collected > 0 && receivable > 0) {
        partialCollectionsCount += 1;
      }
      if (COMPLETED_ORDER_STATUSES.has(order.status)) {
        completedSales += order.grandTotal;
        completedOrders += 1;
      }
    }
  }

  const operatingExpenses = scopedExpenses.reduce((sum, e) => sum + e.amount, 0);
  const grossProfit = recognizedRevenue - costOfGoodsSold;
  const netProfit = grossProfit - operatingExpenses;

  return {
    grossOrderValue: roundMoney(grossOrderValue),
    recognizedRevenue: roundMoney(recognizedRevenue),
    completedSales: roundMoney(completedSales),
    pendingOrderValue: roundMoney(pendingOrderValue),
    cashReceived: roundMoney(cashReceived),
    outstandingReceivables: roundMoney(outstandingReceivables),
    partialCollectionsCount,
    costOfGoodsSold: roundMoney(costOfGoodsSold),
    operatingExpenses: roundMoney(operatingExpenses),
    grossProfit: roundMoney(grossProfit),
    netProfit: roundMoney(netProfit),
    totalOrders: scopedOrders.length,
    pendingOrders,
    completedOrders,
    cancelledOrders,
    returnedOrders,
  };
}

export function computeOfflineMetrics(
  offlineSales: OfflineSale[],
  expenses: Expense[],
  bounds: DateBounds = { start: null, end: null }
): OfflineFinancialMetrics {
  const activeSales = offlineSales.filter(
    (s) => !s.reversed && isWithinBounds(s.createdAt, bounds)
  );
  const scopedExpenses = expenses.filter(
    (e) => !e.reversed && e.source === 'offline' && isWithinBounds(e.createdAt, bounds)
  );

  let grossSales = 0;
  let recognizedRevenue = 0;
  let cashReceived = 0;
  let outstandingReceivables = 0;
  let costOfGoodsSold = 0;

  for (const sale of activeSales) {
    grossSales += sale.subtotal;
    recognizedRevenue += sale.grandTotal;
    const collected = Math.min(sale.cashReceived, sale.grandTotal);
    cashReceived += collected;
    outstandingReceivables += Math.max(0, sale.grandTotal - collected);
    costOfGoodsSold += sale.costOfGoods;
  }

  const operatingExpenses = scopedExpenses.reduce((sum, e) => sum + e.amount, 0);
  const grossProfit = recognizedRevenue - costOfGoodsSold;
  const netProfit = grossProfit - operatingExpenses;

  return {
    grossSales: roundMoney(grossSales),
    recognizedRevenue: roundMoney(recognizedRevenue),
    cashReceived: roundMoney(cashReceived),
    outstandingReceivables: roundMoney(outstandingReceivables),
    costOfGoodsSold: roundMoney(costOfGoodsSold),
    operatingExpenses: roundMoney(operatingExpenses),
    grossProfit: roundMoney(grossProfit),
    netProfit: roundMoney(netProfit),
    salesCount: activeSales.length,
  };
}

export function computeCombinedMetrics(
  orders: Order[],
  offlineSales: OfflineSale[],
  expenses: Expense[],
  bounds: DateBounds = { start: null, end: null }
): CombinedFinancialMetrics {
  const online = computeOnlineMetrics(orders, expenses, bounds);
  const offline = computeOfflineMetrics(offlineSales, expenses, bounds);

  const sharedExpenses = expenses
    .filter((e) => !e.reversed && e.source === 'shared' && isWithinBounds(e.createdAt, bounds))
    .reduce((sum, e) => sum + e.amount, 0);

  const combinedRevenue = roundMoney(online.recognizedRevenue + offline.recognizedRevenue);
  const combinedCashReceived = roundMoney(online.cashReceived + offline.cashReceived);
  const combinedOutstanding = roundMoney(
    online.outstandingReceivables + offline.outstandingReceivables
  );
  const combinedCogs = roundMoney(online.costOfGoodsSold + offline.costOfGoodsSold);
  const combinedExpenses = roundMoney(
    online.operatingExpenses + offline.operatingExpenses + sharedExpenses
  );
  const combinedGrossProfit = roundMoney(combinedRevenue - combinedCogs);
  const combinedNetProfit = roundMoney(combinedGrossProfit - combinedExpenses);

  return {
    online,
    offline,
    combinedRevenue,
    combinedCashReceived,
    combinedOutstanding,
    combinedCogs,
    combinedExpenses,
    combinedGrossProfit,
    combinedNetProfit,
  };
}

export interface ComputedLedgerRow extends ShopLedgerEntry {
  openingBalance: number;
  closingBalance: number;
}

export function buildChronologicalLedger(
  entries: ShopLedgerEntry[],
  shopId?: string
): { rows: ComputedLedgerRow[]; totalDebit: number; totalCredit: number; closingBalance: number } {
  const filtered = (shopId ? entries.filter((e) => e.shopId === shopId) : [...entries]).sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );

  let running = 0;
  let totalDebit = 0;
  let totalCredit = 0;

  const rows: ComputedLedgerRow[] = filtered.map((entry) => {
    const openingBalance = roundMoney(running);
    running = roundMoney(running + entry.debit - entry.credit);
    totalDebit = roundMoney(totalDebit + entry.debit);
    totalCredit = roundMoney(totalCredit + entry.credit);
    return {
      ...entry,
      openingBalance,
      closingBalance: running,
    };
  });

  return {
    rows,
    totalDebit,
    totalCredit,
    closingBalance: roundMoney(running),
  };
}

export function applyOrderPayment(
  order: Pick<Order, 'grandTotal' | 'cashReceived'>,
  paymentAmount: number
): {
  cashReceived: number;
  outstandingBalance: number;
  paymentStatus: 'Unpaid' | 'Partial' | 'Paid';
} {
  if (paymentAmount <= 0) {
    throw new Error('Payment amount must be greater than zero.');
  }
  const remaining = roundMoney(Math.max(0, order.grandTotal - order.cashReceived));
  if (paymentAmount > remaining + 0.01) {
    throw new Error(`Payment exceeds outstanding balance of ${remaining}.`);
  }
  const newCashReceived = roundMoney(Math.min(order.grandTotal, order.cashReceived + paymentAmount));
  const outstandingBalance = roundMoney(Math.max(0, order.grandTotal - newCashReceived));
  const paymentStatus =
    outstandingBalance <= 0.01 ? 'Paid' : newCashReceived > 0 ? 'Partial' : 'Unpaid';

  return { cashReceived: newCashReceived, outstandingBalance, paymentStatus };
}

export function setOrderCashReceived(
  order: Pick<Order, 'grandTotal' | 'cashReceived'>,
  nextCashReceivedInput: number
): {
  cashReceived: number;
  outstandingBalance: number;
  paymentStatus: 'Unpaid' | 'Partial' | 'Paid';
  delta: number;
} {
  const grandTotal = roundMoney(Math.max(0, Number(order.grandTotal) || 0));
  const previousReceived = roundMoney(Math.min(grandTotal, Math.max(0, Number(order.cashReceived) || 0)));
  const rawNext = Number(nextCashReceivedInput);
  if (!Number.isFinite(rawNext) || rawNext < 0) {
    throw new Error('Cash received amount cannot be negative.');
  }
  const roundedNext = roundMoney(rawNext);
  if (roundedNext > grandTotal + 0.01) {
    throw new Error(`Cash received cannot exceed order total of ${grandTotal}.`);
  }
  const newCashReceived = roundMoney(Math.min(grandTotal, Math.max(0, roundedNext)));
  const outstandingBalance = roundMoney(Math.max(0, grandTotal - newCashReceived));
  const paymentStatus: 'Unpaid' | 'Partial' | 'Paid' =
    grandTotal > 0 && outstandingBalance <= 0.01
      ? 'Paid'
      : newCashReceived > 0.01
      ? 'Partial'
      : 'Unpaid';
  const delta = roundMoney(newCashReceived - previousReceived);

  return { cashReceived: newCashReceived, outstandingBalance, paymentStatus, delta };
}

export interface OrderPaymentCollectionState {
  status: PaymentCollectionStatus;
  total: number;
  received: number;
  remaining: number;
  isFullyConfirmed: boolean;
  percentPaid: number;
}

/**
 * Classifies an order's payment collection status using strict 3-state rules:
 * - No confirmed payment (<= 0): "Not Completed"
 * - Confirmed payment lower than order total: "Pending Payment"
 * - Confirmed payment equal to order total: "Completed"
 */
export function getOrderPaymentCollectionState(
  order: Pick<Order, 'grandTotal' | 'cashReceived'>
): OrderPaymentCollectionState {
  const total = roundMoney(Math.max(0, order.grandTotal || 0));
  const rawReceived = roundMoney(Math.max(0, order.cashReceived || 0));
  const received = roundMoney(Math.min(total, rawReceived));
  const remaining = roundMoney(Math.max(0, total - received));

  if (total > 0 && remaining <= 0.01) {
    return {
      status: 'Completed',
      total,
      received: total,
      remaining: 0,
      isFullyConfirmed: true,
      percentPaid: 100,
    };
  }

  if (received > 0.01 && remaining > 0.01) {
    const percentPaid = total > 0 ? Math.min(99, Math.max(1, Math.round((received / total) * 100))) : 0;
    return {
      status: 'Pending Payment',
      total,
      received,
      remaining,
      isFullyConfirmed: false,
      percentPaid,
    };
  }

  return {
    status: 'Not Completed',
    total,
    received: 0,
    remaining: total,
    isFullyConfirmed: false,
    percentPaid: 0,
  };
}

/**
 * Returns active shop orders that still require Executive Admin payment confirmation
 * (i.e. status is "Not Completed" or "Pending Payment"), excluding rejected/cancelled/returned orders.
 */
export function getUnconfirmedCollectionOrders(orders: Order[]): Order[] {
  return orders
    .filter((o) => {
      if (['Rejected', 'Cancelled', 'Returned'].includes(o.status)) return false;
      if (o.grandTotal <= 0) return false;
      return !getOrderPaymentCollectionState(o).isFullyConfirmed;
    })
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

/**
 * Creates a clean snapshot of ordered products, quantities, and amounts for permanent storage on a PaymentRecord.
 */
export function buildPaymentRecordItems(items: OrderItem[] | undefined | null): PaymentRecordItem[] {
  if (!Array.isArray(items)) return [];
  return items.slice(0, 100).map((item) => ({
    productId: item.productId,
    productName: item.productName,
    sku: item.sku,
    unitType: item.unitType,
    quantity: Number(item.quantity) || 0,
    unitPrice: roundMoney(Number(item.unitPrice) || 0),
    lineTotal: roundMoney(Number(item.lineTotal) || 0),
  }));
}

export function hasDuplicateIdempotencyKey(
  payments: PaymentRecord[],
  idempotencyKey: string
): boolean {
  return payments.some((p) => p.idempotencyKey === idempotencyKey);
}

export function roundMoney(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export function formatCurrency(amount: number, symbol = '₹'): string {
  const abs = Math.abs(amount);
  const formatted = abs.toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
  return amount < 0 ? `-${symbol}${formatted}` : `${symbol}${formatted}`;
}

export function exportRowsToCsv(filename: string, headers: string[], rows: (string | number)[][]): void {
  const escapeCell = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
