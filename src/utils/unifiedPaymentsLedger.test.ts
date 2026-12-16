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
} from '../types';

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

test('resolveUnifiedPaymentsTab routes only collections and offline tabs cleanly', () => {
  assert.equal(resolveUnifiedPaymentsTab(undefined), 'collections');
  assert.equal(resolveUnifiedPaymentsTab(null), 'collections');
  assert.equal(resolveUnifiedPaymentsTab('collections'), 'collections');
  assert.equal(resolveUnifiedPaymentsTab('offline'), 'offline');
  assert.equal(resolveUnifiedPaymentsTab('ledgers'), 'collections');
});

test('computeUnifiedFinanceSummary combines online order dues, offline dues, and period collections cleanly', () => {
  const summary = computeUnifiedFinanceSummary({
    orders: sampleOrders,
    payments: samplePayments,
    offlineSales: sampleOfflineSales,
    calendarFilter: DEFAULT_FINANCE_CALENDAR,
  });

  // Online remaining = 800 + 500 = 1300; Offline due (non-reversed) = 600
  assert.equal(summary.onlineReceivables, 1300);
  assert.equal(summary.offlineReceivables, 600);
  assert.equal(summary.totalReceivables, 1900);

  // Cash collected = 400 online + 300 offline = 700
  assert.equal(summary.onlineCashCollectedPeriod, 400);
  assert.equal(summary.offlineCashCollectedPeriod, 300);
  assert.equal(summary.totalCashCollectedPeriod, 700);

  // Queues
  assert.equal(summary.openOnlineOrdersCount, 2);
  assert.equal(summary.pendingPaymentOnlineCount, 1);
  assert.equal(summary.notCompletedOnlineCount, 1);
  assert.equal(summary.openOfflineDueCount, 1);
});

test('computeUnifiedFinanceSummary scopes collected cash to selected calendar day while keeping live dues accurate', () => {
  const summary = computeUnifiedFinanceSummary({
    orders: sampleOrders,
    payments: samplePayments,
    offlineSales: sampleOfflineSales,
    calendarFilter: { preset: 'custom', startDate: '2026-04-10', endDate: '2026-04-10' },
  });

  // Only the April 10 online payment (400) falls in that day; April 11 offline sale is outside
  assert.equal(summary.onlineCashCollectedPeriod, 400);
  assert.equal(summary.offlineCashCollectedPeriod, 0);
  assert.equal(summary.totalCashCollectedPeriod, 400);
  // Live receivables remain complete across all unpaid accounts
  assert.equal(summary.totalReceivables, 1900);
});
