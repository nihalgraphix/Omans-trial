import type {
  OfflineSale,
  Order,
  PaymentRecord,
  ShopLedgerEntry,
  UserProfile,
} from '../types';
import {
  getOrderPaymentCollectionState,
  getUnconfirmedCollectionOrders,
  roundMoney,
} from './accounting';
import {
  isIsoInCalendarFilter,
  type FinanceCalendarValue,
} from './financeCalendar';
import { buildAllShopsLedgerSummary } from './ledgerEngine';

export type UnifiedFinanceTab = 'collections' | 'ledgers' | 'offline';

export interface UnifiedFinanceSummary {
  // Receivables across both channels
  onlineReceivables: number;
  offlineReceivables: number;
  totalReceivables: number;
  // Cash collected inside the active calendar filter window
  onlineCashCollectedPeriod: number;
  offlineCashCollectedPeriod: number;
  totalCashCollectedPeriod: number;
  onlineReceiptsCountPeriod: number;
  offlineBillsCountPeriod: number;
  // Open queues
  openOnlineOrdersCount: number;
  notCompletedOnlineCount: number;
  pendingPaymentOnlineCount: number;
  openOfflineDueCount: number;
  // Shop ledger health
  totalShopsCount: number;
  shopsWithDuesCount: number;
  settledShopsCount: number;
  varianceShopsCount: number;
}

/**
 * Resolves which tab of the unified Payments & Shop Ledgers hub should open initially.
 */
export function resolveUnifiedPaymentsTab(
  initialTab?: UnifiedFinanceTab | null,
  initialShopId?: string | null
): UnifiedFinanceTab {
  if (initialTab === 'collections' || initialTab === 'ledgers' || initialTab === 'offline') {
    return initialTab;
  }
  if (initialShopId && initialShopId.trim()) {
    return 'ledgers';
  }
  return 'collections';
}

/**
 * Single source of truth for the top KPI strip in the unified Payments & Shop Ledgers hub.
 * Keeps Online Order Collections, Shop Ledgers, and Offline Collections 100% consistent.
 */
export function computeUnifiedFinanceSummary(params: {
  orders: Order[];
  payments: PaymentRecord[];
  offlineSales: OfflineSale[];
  shops: UserProfile[];
  shopLedgers: ShopLedgerEntry[];
  calendarFilter: FinanceCalendarValue;
}): UnifiedFinanceSummary {
  const { orders, payments, offlineSales, shops, shopLedgers, calendarFilter } = params;

  const unconfirmedOrders = getUnconfirmedCollectionOrders(orders);
  let notCompletedOnlineCount = 0;
  let pendingPaymentOnlineCount = 0;
  let onlineOrderRemaining = 0;

  for (const ord of unconfirmedOrders) {
    const st = getOrderPaymentCollectionState(ord);
    onlineOrderRemaining += st.remaining;
    if (st.status === 'Not Completed') notCompletedOnlineCount += 1;
    else if (st.status === 'Pending Payment') pendingPaymentOnlineCount += 1;
  }

  const directory = buildAllShopsLedgerSummary(shops, shopLedgers, orders, payments);

  // Use ledger directory receivables when ledgers exist; fallback to unpaid order total if no ledger entries yet
  const onlineReceivables = roundMoney(
    directory.totalReceivables > 0 || shopLedgers.length > 0
      ? directory.totalReceivables
      : onlineOrderRemaining
  );

  const activeOfflineSales = offlineSales.filter((s) => !s.reversed);
  let offlineReceivables = 0;
  let openOfflineDueCount = 0;
  let offlineCashCollectedPeriod = 0;
  let offlineBillsCountPeriod = 0;

  for (const sale of activeOfflineSales) {
    const due = roundMoney(Math.max(0, sale.grandTotal - sale.cashReceived));
    if (due > 0.01) {
      offlineReceivables += due;
      openOfflineDueCount += 1;
    }

    if (isIsoInCalendarFilter(sale.createdAt, calendarFilter)) {
      offlineBillsCountPeriod += 1;
      offlineCashCollectedPeriod += Math.min(sale.cashReceived, sale.grandTotal);
    }
  }

  const periodPayments = payments.filter((p) =>
    isIsoInCalendarFilter(p.createdAt, calendarFilter)
  );
  const onlineCashCollectedPeriod = roundMoney(
    periodPayments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
  );

  offlineReceivables = roundMoney(offlineReceivables);
  offlineCashCollectedPeriod = roundMoney(offlineCashCollectedPeriod);

  return {
    onlineReceivables,
    offlineReceivables,
    totalReceivables: roundMoney(onlineReceivables + offlineReceivables),
    onlineCashCollectedPeriod,
    offlineCashCollectedPeriod,
    totalCashCollectedPeriod: roundMoney(onlineCashCollectedPeriod + offlineCashCollectedPeriod),
    onlineReceiptsCountPeriod: periodPayments.length,
    offlineBillsCountPeriod,
    openOnlineOrdersCount: unconfirmedOrders.length,
    notCompletedOnlineCount,
    pendingPaymentOnlineCount,
    openOfflineDueCount,
    totalShopsCount: directory.items.length,
    shopsWithDuesCount: directory.shopsWithDuesCount,
    settledShopsCount: directory.settledShopsCount,
    varianceShopsCount: directory.varianceCount,
  };
}
