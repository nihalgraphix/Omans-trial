import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeUnifiedFinanceSummary,
  resolveUnifiedPaymentsTab,
} from './unifiedPaymentsLedger';
import { DEFAULT_FINANCE_CALENDAR } from './financeCalendar';
import type {
  OfflineSale,
  Order,
  PaymentRecord,
  ShopLedgerEntry,
  UserProfile,
} from '../types';

const sampleShop: UserProfile = {
  uid: 'shop-1',
  email: 'alnoor@shop.test',
  fullName: 'Noor Ali',
  shopName: 'Al Noor Mart',
  role: 'shop',
  accountStatus: 'active',
  businessTitle: 'Retail Grocery',
  profileComplete: true,
  creditLimit: 5000,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const sampleOrders: Order[] = [
  {
    id: 'ord-1',
    orderNumber: 'ORD-1001',
    shopId: 'shop-1',
    shopName: 'Al Noor Mart',
    items: [],
    subtotal: 1200,
    discountTotal: 0,
    deliveryAddress: 'Ruwi Market',
    deliveryCharge: 0,
    grandTotal: 1200,
    costOfGoods: 900,
    cashReceived: 400,
    outstandingBalance: 800,
    status: 'Approved',
    paymentStatus: 'Partial',
    statusHistory: [],
    createdAt: '2026-04-10T10:00:00.000Z',
    updatedAt: '2026-04-10T10:00:00.000Z',
  },
  {
    id: 'ord-2',
    orderNumber: 'ORD-1002',
    shopId: 'shop-1',
    shopName: 'Al Noor Mart',
    items: [],
    subtotal: 500,
    discountTotal: 0,
    deliveryAddress: 'Ruwi Market',
    deliveryCharge: 0,
    grandTotal: 500,
    costOfGoods: 350,
    cashReceived: 0,
    outstandingBalance: 500,
    status: 'Approved',
    paymentStatus: 'Unpaid',
    statusHistory: [],
    createdAt: '2026-04-12T10:00:00.000Z',
    updatedAt: '2026-04-12T10:00:00.000Z',
  },
];

const samplePayments: PaymentRecord[] = [
  {
    id: 'pay-1',
    receiptNumber: 'RCP-1001',
    shopId: 'shop-1',
    shopName: 'Al Noor Mart',
    orderId: 'ord-1',
    orderNumber: 'ORD-1001',
    amount: 400,
    method: 'Cash Collection',
    source: 'online',
    idempotencyKey: 'idem-pay-1',
    createdAt: '2026-04-10T12:00:00.000Z',
  },
];

const sampleLedgers: ShopLedgerEntry[] = [
  {
    id: 'led-1',
    shopId: 'shop-1',
    shopName: 'Al Noor Mart',
    entryType: 'order_debit',
    referenceId: 'ORD-1001',
    description: 'Order ORD-1001',
    debit: 1200,
    credit: 0,
    createdAt: '2026-04-10T10:00:00.000Z',
  },
  {
    id: 'led-2',
    shopId: 'shop-1',
    shopName: 'Al Noor Mart',
    entryType: 'cash_credit',
    referenceId: 'RCP-1001',
    description: 'Cash payment RCP-1001',
    debit: 0,
    credit: 400,
    createdAt: '2026-04-10T12:00:00.000Z',
  },
  {
    id: 'led-3',
    shopId: 'shop-1',
    shopName: 'Al Noor Mart',
    entryType: 'order_debit',
    referenceId: 'ORD-1002',
    description: 'Order ORD-1002',
    debit: 500,
    credit: 0,
    createdAt: '2026-04-12T10:00:00.000Z',
  },
];

const sampleOfflineSales: OfflineSale[] = [
  {
    id: 'off-1',
    transactionId: 'OFF-3200',
    customerName: 'Counter Wholesale Buyer',
    items: [],
    subtotal: 900,
    discount: 0,
    grandTotal: 900,
    costOfGoods: 650,
    cashReceived: 300,
    outstandingBalance: 600,
    paymentMethod: 'Cash Partial',
    reversed: false,
    createdAt: '2026-04-11T09:00:00.000Z',
  },
  {
    id: 'off-rev',
    transactionId: 'OFF-3201',
    customerName: 'Reversed Sale',
    items: [],
    subtotal: 500,
    discount: 0,
    grandTotal: 500,
    costOfGoods: 350,
    cashReceived: 0,
    outstandingBalance: 500,
    paymentMethod: 'Credit / Due',
    reversed: true,
    createdAt: '2026-04-11T10:00:00.000Z',
  },
];

test('resolveUnifiedPaymentsTab routes deep-linked shopId to ledgers and defaults to collections', () => {
  assert.equal(resolveUnifiedPaymentsTab(undefined, null), 'collections');
  assert.equal(resolveUnifiedPaymentsTab(undefined, 'shop-1'), 'ledgers');
  assert.equal(resolveUnifiedPaymentsTab('offline', 'shop-1'), 'offline');
  assert.equal(resolveUnifiedPaymentsTab('ledgers', null), 'ledgers');
});

test('computeUnifiedFinanceSummary combines online shop dues, offline dues, and period collections cleanly', () => {
  const summary = computeUnifiedFinanceSummary({
    orders: sampleOrders,
    payments: samplePayments,
    offlineSales: sampleOfflineSales,
    shops: [sampleShop],
    shopLedgers: sampleLedgers,
    calendarFilter: DEFAULT_FINANCE_CALENDAR,
  });

  // Online ledger balance due = 1200 - 400 + 500 = 1300; Offline due (non-reversed) = 600
  assert.equal(summary.onlineReceivables, 1300);
  assert.equal(summary.offlineReceivables, 600);
  assert.equal(summary.totalReceivables, 1900);

  // Cash collected = 400 online + 300 offline = 700
  assert.equal(summary.onlineCashCollectedPeriod, 400);
  assert.equal(summary.offlineCashCollectedPeriod, 300);
  assert.equal(summary.totalCashCollectedPeriod, 700);

  // Queues & Ledger health
  assert.equal(summary.openOnlineOrdersCount, 2);
  assert.equal(summary.pendingPaymentOnlineCount, 1);
  assert.equal(summary.notCompletedOnlineCount, 1);
  assert.equal(summary.openOfflineDueCount, 1);
  assert.equal(summary.shopsWithDuesCount, 1);
  assert.equal(summary.varianceShopsCount, 0);
});

test('computeUnifiedFinanceSummary scopes collected cash to selected calendar day while keeping live dues accurate', () => {
  const summary = computeUnifiedFinanceSummary({
    orders: sampleOrders,
    payments: samplePayments,
    offlineSales: sampleOfflineSales,
    shops: [sampleShop],
    shopLedgers: sampleLedgers,
    calendarFilter: { preset: 'custom', startDate: '2026-04-10', endDate: '2026-04-10' },
  });

  // Only the April 10 online payment (400) falls in that day; April 11 offline sale is outside
  assert.equal(summary.onlineCashCollectedPeriod, 400);
  assert.equal(summary.offlineCashCollectedPeriod, 0);
  assert.equal(summary.totalCashCollectedPeriod, 400);
  // Live receivables remain complete across all unpaid accounts
  assert.equal(summary.totalReceivables, 1900);
});
