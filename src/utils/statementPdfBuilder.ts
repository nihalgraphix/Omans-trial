import type {
  OfflineSale,
  Order,
  PaymentCollectionStatus,
  PaymentRecord,
  PaymentRecordItem,
  ShopLedgerEntry,
  UserProfile,
} from '../types';
import { roundMoney, type ComputedLedgerRow } from './accounting';
import {
  buildPeriodLedgerStatement,
  classifyBalanceStatus,
  getLedgerEntryMeta,
  type LedgerPeriodPreset,
} from './ledgerEngine';
import { getOfflineSaleCollectionStatus } from './offlineSales';

export interface CustomerOpenOrderRow {
  orderNumber: string;
  dateIso: string;
  status: string;
  grandTotal: number;
  cashReceived: number;
  outstandingBalance: number;
}

export interface CustomerTradeStatementData {
  statementNumber: string;
  generatedAtIso: string;
  periodLabel: string;
  shopName: string;
  contactName: string;
  phone: string;
  email: string;
  address: string;
  gstNumber: string;
  creditLimit: number;
  creditUsagePct: number;
  accountStatusLabel: string;
  accountStatusTone: 'positive' | 'warning' | 'neutral';
  reconciliationLabel: string;
  hasOpeningBroughtForward: boolean;
  openingBroughtForward: number;
  periodBilled: number;
  periodPaid: number;
  closingBalance: number;
  allTimeBilled: number;
  allTimePaid: number;
  collectionRatePct: number;
  rows: Array<{
    dateIso: string;
    typeLabel: string;
    referenceId: string;
    description: string;
    debit: number;
    credit: number;
    runningBalance: number;
  }>;
  openOrders: CustomerOpenOrderRow[];
  totalOpenOrdersDue: number;
}

export interface CollectionReceiptStatementRow {
  receiptNumber: string;
  dateIso: string;
  shopName: string;
  orderNumber: string;
  itemsSummary: string;
  method: string;
  orderTotal: number;
  amountCollected: number;
  remainingBalance: number;
  status: PaymentCollectionStatus;
  collectedBy: string;
}

export interface CollectionPendingOrderRow {
  orderNumber: string;
  dateIso: string;
  shopName: string;
  itemCount: number;
  grandTotal: number;
  cashReceived: number;
  remainingBalance: number;
  status: PaymentCollectionStatus;
}

export interface MethodBreakdownItem {
  method: string;
  count: number;
  totalAmount: number;
}

export interface PaymentCollectionStatementData {
  statementNumber: string;
  generatedAtIso: string;
  periodLabel: string;
  filterSummary: string;
  totalReceivables: number;
  onlineReceivables: number;
  offlineReceivables: number;
  totalCollectedPeriod: number;
  receiptCount: number;
  openOrderCount: number;
  pendingOrderTotalDue: number;
  methodBreakdown: MethodBreakdownItem[];
  receipts: CollectionReceiptStatementRow[];
  pendingOrders: CollectionPendingOrderRow[];
}

export interface OfflineCollectionStatementRow {
  transactionId: string;
  dateIso: string;
  customerName: string;
  customerPhone: string;
  itemsSummary: string;
  grandTotal: number;
  cashReceived: number;
  remainingDue: number;
  status: PaymentCollectionStatus;
}

export interface OfflineCollectionStatementData {
  statementNumber: string;
  generatedAtIso: string;
  periodLabel: string;
  filterLabel: string;
  totalBilled: number;
  totalCollected: number;
  totalDue: number;
  billCount: number;
  openDueCount: number;
  settledCount: number;
  rows: OfflineCollectionStatementRow[];
}

export function sanitizeFilenameSegment(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'Account';
}

export function buildStatementNumber(prefix: 'LED' | 'COL' | 'OFF', now = new Date()): string {
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const min = String(now.getMinutes()).padStart(2, '0');
  return `${prefix}-${yyyy}${mm}${dd}-${hh}${min}`;
}

export function buildStatementFilename(
  prefix: string,
  subject: string,
  now = new Date()
): string {
  const dateTag = now.toISOString().slice(0, 10);
  return `${sanitizeFilenameSegment(prefix)}-${sanitizeFilenameSegment(subject)}-${dateTag}.pdf`;
}

export function prepareCustomerTradeStatementData(params: {
  shopName: string;
  shop?: UserProfile | null;
  rows: ComputedLedgerRow[];
  closingBalance: number;
  periodLabel?: string;
  openingBroughtForward?: number;
  hasOpeningBroughtForward?: boolean;
  totalBilled?: number;
  totalPaid?: number;
  allTimeBilled?: number;
  allTimePaid?: number;
  collectionRatePct?: number;
  isReconciled?: boolean;
  reconciliationVariance?: number;
  openOrders?: Order[];
  perspective?: 'admin' | 'shop';
  now?: Date;
}): CustomerTradeStatementData {
  const now = params.now ?? new Date();
  const closingBalance = roundMoney(params.closingBalance);
  const statusInfo = classifyBalanceStatus(closingBalance);
  const periodBilled = roundMoney(
    params.totalBilled ?? params.rows.reduce((sum, r) => sum + (Number(r.debit) || 0), 0)
  );
  const periodPaid = roundMoney(
    params.totalPaid ?? params.rows.reduce((sum, r) => sum + (Number(r.credit) || 0), 0)
  );
  const allTimeBilled = roundMoney(params.allTimeBilled ?? periodBilled);
  const allTimePaid = roundMoney(params.allTimePaid ?? periodPaid);
  const collectionRatePct =
    params.collectionRatePct ??
    (allTimeBilled > 0 ? Math.min(100, Math.round((allTimePaid / allTimeBilled) * 100)) : 100);

  const creditLimit = roundMoney(params.shop?.creditLimit || 0);
  const creditUsagePct =
    creditLimit > 0 && closingBalance > 0
      ? Math.round((closingBalance / creditLimit) * 100)
      : 0;

  const openOrders: CustomerOpenOrderRow[] = (params.openOrders || [])
    .filter(
      (o) =>
        ['Approved', 'Delivered', 'Completed'].includes(o.status) &&
        roundMoney(o.outstandingBalance) > 0.01
    )
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
    .map((o) => ({
      orderNumber: o.orderNumber,
      dateIso: o.createdAt,
      status: o.status,
      grandTotal: roundMoney(o.grandTotal),
      cashReceived: roundMoney(o.cashReceived),
      outstandingBalance: roundMoney(o.outstandingBalance),
    }));

  const totalOpenOrdersDue = roundMoney(
    openOrders.reduce((sum, o) => sum + o.outstandingBalance, 0)
  );

  const reconciliationLabel =
    params.isReconciled === false && Math.abs(params.reconciliationVariance || 0) >= 0.02
      ? `Variance (${roundMoney(params.reconciliationVariance || 0)})`
      : 'Reconciled';

  const accountStatusLabel =
    params.perspective === 'shop' ? statusInfo.shopLabel : statusInfo.adminLabel;

  return {
    statementNumber: buildStatementNumber('LED', now),
    generatedAtIso: now.toISOString(),
    periodLabel: params.periodLabel || 'All Time',
    shopName: params.shop?.shopName || params.shopName || 'Customer Account',
    contactName: params.shop?.fullName || '',
    phone: params.shop?.phone || '',
    email: params.shop?.email || '',
    address: params.shop?.shopAddress || params.shop?.deliveryAddress || '',
    gstNumber: params.shop?.gstNumber || '',
    creditLimit,
    creditUsagePct,
    accountStatusLabel,
    accountStatusTone: statusInfo.tone,
    reconciliationLabel,
    hasOpeningBroughtForward: Boolean(params.hasOpeningBroughtForward),
    openingBroughtForward: roundMoney(params.openingBroughtForward || 0),
    periodBilled,
    periodPaid,
    closingBalance,
    allTimeBilled,
    allTimePaid,
    collectionRatePct,
    rows: params.rows.map((r) => ({
      dateIso: r.createdAt,
      typeLabel: getLedgerEntryMeta(r.entryType).label,
      referenceId: r.referenceId || '—',
      description: r.description,
      debit: roundMoney(Number(r.debit) || 0),
      credit: roundMoney(Number(r.credit) || 0),
      runningBalance: roundMoney(r.closingBalance),
    })),
    openOrders,
    totalOpenOrdersDue,
  };
}

/**
 * Convenience builder when downloading a customer's trade ledger PDF directly from
 * another tab (e.g. Payment Collection queue/table) given raw store collections.
 */
export function buildCustomerStatementFromLedger(params: {
  shopId: string;
  fallbackShopName?: string;
  shop?: UserProfile | null;
  shopLedgers: ShopLedgerEntry[];
  orders: Order[];
  periodPreset?: LedgerPeriodPreset;
  customStart?: string;
  customEnd?: string;
  now?: Date;
}): CustomerTradeStatementData {
  const statement = buildPeriodLedgerStatement(params.shopLedgers, {
    shopId: params.shopId,
    periodPreset: params.periodPreset ?? 'all',
    customStart: params.customStart,
    customEnd: params.customEnd,
  });

  const shopOpenOrders = params.orders.filter(
    (o) =>
      o.shopId === params.shopId &&
      ['Approved', 'Delivered', 'Completed'].includes(o.status) &&
      roundMoney(o.outstandingBalance) > 0.01
  );

  return prepareCustomerTradeStatementData({
    shopName: params.shop?.shopName || params.fallbackShopName || 'Customer Account',
    shop: params.shop,
    rows: statement.visibleRows,
    closingBalance: statement.periodClosingBalance,
    periodLabel: statement.periodLabel,
    openingBroughtForward: statement.openingBroughtForward,
    hasOpeningBroughtForward: statement.hasOpeningBroughtForward,
    totalBilled: statement.periodBilled,
    totalPaid: statement.periodPaid,
    allTimeBilled: statement.allTimeBilled,
    allTimePaid: statement.allTimePaid,
    collectionRatePct: statement.collectionRatePct,
    openOrders: shopOpenOrders,
    perspective: 'admin',
    now: params.now,
  });
}

export function preparePaymentCollectionStatementData(params: {
  periodLabel: string;
  filterSummary?: string;
  totalReceivables: number;
  onlineReceivables: number;
  offlineReceivables: number;
  enrichedReceipts: Array<{
    payment: PaymentRecord;
    items: PaymentRecordItem[];
    orderTotal: number;
    status: PaymentCollectionStatus;
    remainingBalance: number;
  }>;
  pendingOrders: Array<{
    order: Order;
    received: number;
    remaining: number;
    status: PaymentCollectionStatus;
  }>;
  now?: Date;
}): PaymentCollectionStatementData {
  const now = params.now ?? new Date();
  const methodMap = new Map<string, { count: number; totalAmount: number }>();

  const receipts: CollectionReceiptStatementRow[] = params.enrichedReceipts.map((row) => {
    const method = row.payment.method || 'Cash Collection';
    const prev = methodMap.get(method) || { count: 0, totalAmount: 0 };
    methodMap.set(method, {
      count: prev.count + 1,
      totalAmount: roundMoney(prev.totalAmount + row.payment.amount),
    });

    const itemsSummary =
      row.items.length > 0
        ? row.items
            .slice(0, 3)
            .map((it) => `${it.productName} x${it.quantity}`)
            .join(', ') + (row.items.length > 3 ? ` +${row.items.length - 3} more` : '')
        : 'Account Settlement';

    return {
      receiptNumber: row.payment.receiptNumber,
      dateIso: row.payment.createdAt,
      shopName: row.payment.shopName,
      orderNumber: row.payment.orderNumber || 'Account Credit',
      itemsSummary,
      method,
      orderTotal: roundMoney(row.orderTotal),
      amountCollected: roundMoney(row.payment.amount),
      remainingBalance: roundMoney(row.remainingBalance),
      status: row.status,
      collectedBy: row.payment.collectedBy || 'Executive Admin',
    };
  });

  const pendingOrders: CollectionPendingOrderRow[] = params.pendingOrders.map((item) => ({
    orderNumber: item.order.orderNumber,
    dateIso: item.order.createdAt,
    shopName: item.order.shopName,
    itemCount: item.order.items.reduce((s, it) => s + it.quantity, 0),
    grandTotal: roundMoney(item.order.grandTotal),
    cashReceived: roundMoney(item.received),
    remainingBalance: roundMoney(item.remaining),
    status: item.status,
  }));

  const methodBreakdown: MethodBreakdownItem[] = Array.from(methodMap.entries())
    .map(([method, stats]) => ({
      method,
      count: stats.count,
      totalAmount: roundMoney(stats.totalAmount),
    }))
    .sort((a, b) => b.totalAmount - a.totalAmount);

  const totalCollectedPeriod = roundMoney(
    receipts.reduce((sum, r) => sum + r.amountCollected, 0)
  );
  const pendingOrderTotalDue = roundMoney(
    pendingOrders.reduce((sum, o) => sum + o.remainingBalance, 0)
  );

  return {
    statementNumber: buildStatementNumber('COL', now),
    generatedAtIso: now.toISOString(),
    periodLabel: params.periodLabel || 'All Time',
    filterSummary: params.filterSummary || 'All Statuses',
    totalReceivables: roundMoney(params.totalReceivables),
    onlineReceivables: roundMoney(params.onlineReceivables),
    offlineReceivables: roundMoney(params.offlineReceivables),
    totalCollectedPeriod,
    receiptCount: receipts.length,
    openOrderCount: pendingOrders.length,
    pendingOrderTotalDue,
    methodBreakdown,
    receipts,
    pendingOrders,
  };
}

export function prepareOfflineCollectionStatementData(params: {
  sales: OfflineSale[];
  periodLabel: string;
  filterLabel: string;
  now?: Date;
}): OfflineCollectionStatementData {
  const now = params.now ?? new Date();
  let totalBilled = 0;
  let totalCollected = 0;
  let totalDue = 0;
  let openDueCount = 0;
  let settledCount = 0;

  const rows: OfflineCollectionStatementRow[] = params.sales.map((sale) => {
    const due = roundMoney(Math.max(0, sale.grandTotal - sale.cashReceived));
    totalBilled += sale.grandTotal;
    totalCollected += sale.cashReceived;
    totalDue += due;
    if (due > 0.01) openDueCount += 1;
    else settledCount += 1;

    const itemsSummary =
      sale.items.length > 0
        ? sale.items
            .slice(0, 3)
            .map((it) => `${it.productName || it.sku} x${it.quantity}`)
            .join(', ') + (sale.items.length > 3 ? ` +${sale.items.length - 3} more` : '')
        : 'Counter Wholesale';

    return {
      transactionId: sale.transactionId,
      dateIso: sale.createdAt,
      customerName: sale.customerName,
      customerPhone: sale.customerPhone || '',
      itemsSummary,
      grandTotal: roundMoney(sale.grandTotal),
      cashReceived: roundMoney(sale.cashReceived),
      remainingDue: due,
      status: getOfflineSaleCollectionStatus(sale),
    };
  });

  return {
    statementNumber: buildStatementNumber('OFF', now),
    generatedAtIso: now.toISOString(),
    periodLabel: params.periodLabel || 'All Time',
    filterLabel: params.filterLabel || 'All Bills',
    totalBilled: roundMoney(totalBilled),
    totalCollected: roundMoney(totalCollected),
    totalDue: roundMoney(totalDue),
    billCount: rows.length,
    openDueCount,
    settledCount,
    rows,
  };
}
