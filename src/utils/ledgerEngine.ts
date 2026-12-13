import type { LedgerEntryType, Order, PaymentRecord, ShopLedgerEntry, UserProfile } from '../types';
import {
  buildChronologicalLedger,
  RECOGNIZED_REVENUE_STATUSES,
  roundMoney,
  type ComputedLedgerRow,
} from './accounting';

export type LedgerPeriodPreset =
  | 'all'
  | 'today'
  | 'last7'
  | 'last30'
  | 'thisMonth'
  | 'prevMonth'
  | 'custom';

export type LedgerCategoryFilter = 'all' | 'orders' | 'payments' | 'adjustments';

export interface LedgerEntryMeta {
  label: string;
  shortLabel: string;
  category: 'orders' | 'payments' | 'adjustments';
  helpText: string;
}

export const LEDGER_ENTRY_META: Record<LedgerEntryType, LedgerEntryMeta> = {
  order_debit: {
    label: 'Order Billed',
    shortLabel: 'Order',
    category: 'orders',
    helpText: 'Approved wholesale order added to balance due',
  },
  cash_credit: {
    label: 'Cash Payment',
    shortLabel: 'Payment',
    category: 'payments',
    helpText: 'Cash received reducing balance due',
  },
  return_adjustment: {
    label: 'Return / Cancellation Credit',
    shortLabel: 'Return Credit',
    category: 'adjustments',
    helpText: 'Credit issued for returned or cancelled order',
  },
  discount_adjustment: {
    label: 'Discount Credit',
    shortLabel: 'Discount',
    category: 'adjustments',
    helpText: 'Trade discount credited to shop account',
  },
  credit_note: {
    label: 'Credit Note',
    shortLabel: 'Credit Note',
    category: 'adjustments',
    helpText: 'Credit note reducing balance due',
  },
  manual_correction: {
    label: 'Manual Adjustment',
    shortLabel: 'Adjustment',
    category: 'adjustments',
    helpText: 'Manual account balance adjustment by Executive Admin',
  },
};

export function getLedgerEntryMeta(entryType: string): LedgerEntryMeta {
  if (entryType === 'cash_payment') {
    return LEDGER_ENTRY_META.cash_credit;
  }
  return (
    LEDGER_ENTRY_META[entryType as LedgerEntryType] ?? {
      label: entryType.replace(/_/g, ' '),
      shortLabel: 'Entry',
      category: 'adjustments',
      helpText: 'Account ledger entry',
    }
  );
}

export interface BalanceStatusInfo {
  status: 'Due' | 'Settled' | 'Advance Credit';
  adminLabel: string;
  shopLabel: string;
  tone: 'warning' | 'positive';
}

export function classifyBalanceStatus(balance: number): BalanceStatusInfo {
  const clean = roundMoney(balance);
  if (clean > 0.01) {
    return {
      status: 'Due',
      adminLabel: 'Balance Due',
      shopLabel: 'Amount Due',
      tone: 'warning',
    };
  }
  if (clean < -0.01) {
    return {
      status: 'Advance Credit',
      adminLabel: 'Advance Credit',
      shopLabel: 'Credit Balance',
      tone: 'positive',
    };
  }
  return {
    status: 'Settled',
    adminLabel: 'Settled',
    shopLabel: 'Account Settled',
    tone: 'positive',
  };
}

export function getLedgerPeriodBounds(
  preset: LedgerPeriodPreset,
  customStart?: string,
  customEnd?: string,
  referenceDate: Date = new Date()
): { start: Date | null; end: Date | null; label: string } {
  const now = new Date(referenceDate);
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
  const endOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);

  switch (preset) {
    case 'today':
      return { start: startOfDay(now), end: endOfDay(now), label: 'Today' };
    case 'last7': {
      const s = new Date(now);
      s.setDate(s.getDate() - 6);
      return { start: startOfDay(s), end: endOfDay(now), label: 'Last 7 Days' };
    }
    case 'last30': {
      const s = new Date(now);
      s.setDate(s.getDate() - 29);
      return { start: startOfDay(s), end: endOfDay(now), label: 'Last 30 Days' };
    }
    case 'thisMonth':
      return {
        start: new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0),
        end: endOfDay(now),
        label: 'This Month',
      };
    case 'prevMonth':
      return {
        start: new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0, 0),
        end: new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999),
        label: 'Previous Month',
      };
    case 'custom': {
      const start = customStart ? new Date(`${customStart}T00:00:00`) : null;
      const end = customEnd ? new Date(`${customEnd}T23:59:59.999`) : null;
      const label =
        customStart && customEnd
          ? `${customStart} to ${customEnd}`
          : customStart
          ? `From ${customStart}`
          : customEnd
          ? `Until ${customEnd}`
          : 'Custom Range';
      return { start, end, label };
    }
    case 'all':
    default:
      return { start: null, end: null, label: 'All Time' };
  }
}

export interface PeriodLedgerStatement {
  periodLabel: string;
  hasOpeningBroughtForward: boolean;
  openingBroughtForward: number;
  periodRows: ComputedLedgerRow[];
  visibleRows: ComputedLedgerRow[];
  periodBilled: number;
  periodPaid: number;
  periodClosingBalance: number;
  allTimeBilled: number;
  allTimePaid: number;
  currentAccountBalance: number;
  balanceStatus: BalanceStatusInfo;
  collectionRatePct: number;
}

export function buildPeriodLedgerStatement(
  entries: ShopLedgerEntry[],
  options: {
    shopId: string;
    periodPreset?: LedgerPeriodPreset;
    customStart?: string;
    customEnd?: string;
    categoryFilter?: LedgerCategoryFilter;
    searchQuery?: string;
    referenceDate?: Date;
  }
): PeriodLedgerStatement {
  const {
    shopId,
    periodPreset = 'all',
    customStart,
    customEnd,
    categoryFilter = 'all',
    searchQuery = '',
    referenceDate = new Date(),
  } = options;

  const full = buildChronologicalLedger(entries, shopId);
  const { start, end, label } = getLedgerPeriodBounds(
    periodPreset,
    customStart,
    customEnd,
    referenceDate
  );

  let openingBroughtForward = 0;
  const periodRows: ComputedLedgerRow[] = [];

  for (const row of full.rows) {
    const t = new Date(row.createdAt).getTime();
    if (start && t < start.getTime()) {
      openingBroughtForward = row.closingBalance;
      continue;
    }
    if (end && t > end.getTime()) {
      continue;
    }
    periodRows.push(row);
  }

  const periodBilled = roundMoney(periodRows.reduce((sum, r) => sum + (Number(r.debit) || 0), 0));
  const periodPaid = roundMoney(periodRows.reduce((sum, r) => sum + (Number(r.credit) || 0), 0));
  const periodClosingBalance =
    periodRows.length > 0
      ? periodRows[periodRows.length - 1].closingBalance
      : roundMoney(openingBroughtForward);

  const q = searchQuery.trim().toLowerCase();
  const visibleRows = periodRows.filter((row) => {
    const meta = getLedgerEntryMeta(row.entryType);
    if (categoryFilter !== 'all' && meta.category !== categoryFilter) {
      return false;
    }
    if (!q) return true;
    return (
      row.description.toLowerCase().includes(q) ||
      (row.referenceId && row.referenceId.toLowerCase().includes(q)) ||
      meta.label.toLowerCase().includes(q) ||
      String(row.debit).includes(q) ||
      String(row.credit).includes(q)
    );
  });

  const collectionRatePct =
    full.totalDebit > 0
      ? Math.min(100, Math.max(0, Math.round((full.totalCredit / full.totalDebit) * 100)))
      : full.totalCredit > 0
      ? 100
      : 0;

  return {
    periodLabel: label,
    hasOpeningBroughtForward: start !== null,
    openingBroughtForward: roundMoney(openingBroughtForward),
    periodRows,
    visibleRows,
    periodBilled,
    periodPaid,
    periodClosingBalance,
    allTimeBilled: full.totalDebit,
    allTimePaid: full.totalCredit,
    currentAccountBalance: full.closingBalance,
    balanceStatus: classifyBalanceStatus(full.closingBalance),
    collectionRatePct,
  };
}

export interface ShopLedgerReconciliation {
  ledgerBalance: number;
  expectedLedgerBalance: number;
  approvedOrdersTotal: number;
  recordedPaymentsTotal: number;
  ordersOutstanding: number;
  manualAdjustmentsNet: number;
  variance: number;
  isReconciled: boolean;
}

export function computeShopLedgerReconciliation(
  entries: ShopLedgerEntry[],
  orders: Order[],
  payments: PaymentRecord[],
  shopId: string
): ShopLedgerReconciliation {
  const shopEntries = entries.filter((e) => e.shopId === shopId);
  const ledger = buildChronologicalLedger(shopEntries, shopId);

  const recognizedOrders = orders.filter(
    (o) => o.shopId === shopId && RECOGNIZED_REVENUE_STATUSES.has(o.status)
  );
  const approvedOrdersTotal = roundMoney(
    recognizedOrders.reduce((sum, o) => sum + (Number(o.grandTotal) || 0), 0)
  );
  const ordersOutstanding = roundMoney(
    recognizedOrders.reduce((sum, o) => sum + (Number(o.outstandingBalance) || 0), 0)
  );

  const shopPayments = payments.filter((p) => p.shopId === shopId);
  const recordedPaymentsTotal = roundMoney(
    shopPayments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
  );

  const manualAdjustmentTypes = new Set<string>([
    'credit_note',
    'discount_adjustment',
    'manual_correction',
  ]);
  const manualAdjustmentsNet = roundMoney(
    shopEntries
      .filter((e) => manualAdjustmentTypes.has(e.entryType))
      .reduce((sum, e) => sum + (Number(e.debit) || 0) - (Number(e.credit) || 0), 0)
  );

  const expectedLedgerBalance = roundMoney(
    approvedOrdersTotal - recordedPaymentsTotal + manualAdjustmentsNet
  );
  const variance = roundMoney(ledger.closingBalance - expectedLedgerBalance);

  return {
    ledgerBalance: ledger.closingBalance,
    expectedLedgerBalance,
    approvedOrdersTotal,
    recordedPaymentsTotal,
    ordersOutstanding,
    manualAdjustmentsNet,
    variance,
    isReconciled: Math.abs(variance) < 0.02,
  };
}

export interface ShopLedgerDirectoryItem {
  shop: UserProfile;
  totalBilled: number;
  totalPaid: number;
  balanceDue: number;
  balanceStatus: BalanceStatusInfo;
  collectionRatePct: number;
  creditLimit: number;
  creditUsagePct: number;
  isOverCreditLimit: boolean;
  entryCount: number;
  lastActivityAt: string | null;
  reconciliation: ShopLedgerReconciliation;
}

export interface AllShopsLedgerSummary {
  items: ShopLedgerDirectoryItem[];
  totalReceivables: number;
  totalAdvanceCredits: number;
  totalBilledAllShops: number;
  totalCollectedAllShops: number;
  overallCollectionRatePct: number;
  shopsWithDuesCount: number;
  settledShopsCount: number;
  varianceCount: number;
}

export function buildAllShopsLedgerSummary(
  shops: UserProfile[],
  entries: ShopLedgerEntry[],
  orders: Order[],
  payments: PaymentRecord[]
): AllShopsLedgerSummary {
  const items: ShopLedgerDirectoryItem[] = shops.map((shop) => {
    const ledger = buildChronologicalLedger(entries, shop.uid);
    const reconciliation = computeShopLedgerReconciliation(entries, orders, payments, shop.uid);
    const balanceStatus = classifyBalanceStatus(ledger.closingBalance);
    const creditLimit = Number(shop.creditLimit) || 0;
    const creditUsagePct =
      creditLimit > 0 && ledger.closingBalance > 0
        ? Math.round((ledger.closingBalance / creditLimit) * 100)
        : 0;
    const collectionRatePct =
      ledger.totalDebit > 0
        ? Math.min(100, Math.max(0, Math.round((ledger.totalCredit / ledger.totalDebit) * 100)))
        : ledger.totalCredit > 0
        ? 100
        : 0;
    const lastRow = ledger.rows[ledger.rows.length - 1];

    return {
      shop,
      totalBilled: ledger.totalDebit,
      totalPaid: ledger.totalCredit,
      balanceDue: ledger.closingBalance,
      balanceStatus,
      collectionRatePct,
      creditLimit,
      creditUsagePct,
      isOverCreditLimit: creditLimit > 0 && ledger.closingBalance > creditLimit,
      entryCount: ledger.rows.length,
      lastActivityAt: lastRow?.createdAt ?? null,
      reconciliation,
    };
  });

  // Sort: highest balance due first, then alphabetically
  items.sort((a, b) => {
    if (b.balanceDue !== a.balanceDue) return b.balanceDue - a.balanceDue;
    return (a.shop.shopName || a.shop.fullName).localeCompare(b.shop.shopName || b.shop.fullName);
  });

  const totalReceivables = roundMoney(
    items.reduce((sum, i) => sum + Math.max(0, i.balanceDue), 0)
  );
  const totalAdvanceCredits = roundMoney(
    items.reduce((sum, i) => sum + (i.balanceDue < 0 ? Math.abs(i.balanceDue) : 0), 0)
  );
  const totalBilledAllShops = roundMoney(items.reduce((sum, i) => sum + i.totalBilled, 0));
  const totalCollectedAllShops = roundMoney(items.reduce((sum, i) => sum + i.totalPaid, 0));
  const overallCollectionRatePct =
    totalBilledAllShops > 0
      ? Math.min(100, Math.max(0, Math.round((totalCollectedAllShops / totalBilledAllShops) * 100)))
      : 0;

  return {
    items,
    totalReceivables,
    totalAdvanceCredits,
    totalBilledAllShops,
    totalCollectedAllShops,
    overallCollectionRatePct,
    shopsWithDuesCount: items.filter((i) => i.balanceStatus.status === 'Due').length,
    settledShopsCount: items.filter((i) => i.balanceStatus.status !== 'Due').length,
    varianceCount: items.filter((i) => !i.reconciliation.isReconciled).length,
  };
}
