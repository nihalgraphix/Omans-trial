import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAllShopsLedgerSummary,
  buildPeriodLedgerStatement,
  classifyBalanceStatus,
  computeShopLedgerReconciliation,
} from './ledgerEngine';
import type { Order, PaymentRecord, ShopLedgerEntry, UserProfile } from '../types';

const makeShop = (uid: string, name: string, creditLimit = 50000): UserProfile => ({
  uid,
  email: `${uid}@example.com`,
  fullName: name,
  shopName: name,
  role: 'shop',
  businessTitle: 'Wholesale Shop',
  accountStatus: 'active',
  profileComplete: true,
  creditLimit,
  createdAt: '2026-11-01T00:00:00Z',
  updatedAt: '2026-11-01T00:00:00Z',
});

test('computes accurate Opening Balance Brought Forward and running balances across date filters', () => {
  const entries: ShopLedgerEntry[] = [
    {
      id: 'l1',
      shopId: 's1',
      shopName: 'Alpha Foods',
      entryType: 'order_debit',
      referenceId: 'ORD-1',
      description: 'Approved Order ORD-1',
      debit: 10000,
      credit: 0,
      createdAt: '2026-11-15T10:00:00',
    },
    {
      id: 'l2',
      shopId: 's1',
      shopName: 'Alpha Foods',
      entryType: 'cash_credit',
      referenceId: 'RCP-1',
      description: 'Cash payment RCP-1',
      debit: 0,
      credit: 4000,
      createdAt: '2026-11-20T12:00:00',
    },
    {
      id: 'l3',
      shopId: 's1',
      shopName: 'Alpha Foods',
      entryType: 'order_debit',
      referenceId: 'ORD-2',
      description: 'Approved Order ORD-2',
      debit: 8000,
      credit: 0,
      createdAt: '2026-12-05T10:00:00',
    },
    {
      id: 'l4',
      shopId: 's1',
      shopName: 'Alpha Foods',
      entryType: 'cash_credit',
      referenceId: 'RCP-2',
      description: 'Cash payment RCP-2',
      debit: 0,
      credit: 5000,
      createdAt: '2026-12-10T14:00:00',
    },
  ];

  const decStatement = buildPeriodLedgerStatement(entries, {
    shopId: 's1',
    periodPreset: 'thisMonth',
    referenceDate: new Date('2026-12-13T12:00:00'),
  });

  // November net balance (10,000 - 4,000 = 6,000) MUST carry forward as Opening B/F
  assert.equal(decStatement.hasOpeningBroughtForward, true);
  assert.equal(decStatement.openingBroughtForward, 6000);
  assert.equal(decStatement.periodRows.length, 2);
  assert.equal(decStatement.periodRows[0].openingBalance, 6000);
  assert.equal(decStatement.periodRows[0].closingBalance, 14000);
  assert.equal(decStatement.periodRows[1].openingBalance, 14000);
  assert.equal(decStatement.periodRows[1].closingBalance, 9000);
  assert.equal(decStatement.periodBilled, 8000);
  assert.equal(decStatement.periodPaid, 5000);
  assert.equal(decStatement.periodClosingBalance, 9000);
  assert.equal(decStatement.currentAccountBalance, 9000);
  assert.equal(decStatement.balanceStatus.status, 'Due');

  // Filtering visible rows to payments only preserves accurate closingBalance on each row
  const paymentsOnly = buildPeriodLedgerStatement(entries, {
    shopId: 's1',
    periodPreset: 'thisMonth',
    categoryFilter: 'payments',
    referenceDate: new Date('2026-12-13T12:00:00'),
  });
  assert.equal(paymentsOnly.visibleRows.length, 1);
  assert.equal(paymentsOnly.visibleRows[0].closingBalance, 9000);
});

test('reconciles shop ledger against orders, payments, returns, and manual credit notes accurately', () => {
  const orders: Order[] = [
    {
      id: 'o1',
      orderNumber: 'ORD-1',
      shopId: 's1',
      shopName: 'Alpha Foods',
      deliveryAddress: '1 Main St',
      status: 'Delivered',
      items: [],
      subtotal: 10000,
      discountTotal: 0,
      deliveryCharge: 0,
      grandTotal: 10000,
      costOfGoods: 7000,
      cashReceived: 7000,
      outstandingBalance: 3000,
      paymentStatus: 'Partial',
      statusHistory: [],
      createdAt: '2026-12-01T10:00:00',
      updatedAt: '2026-12-02T10:00:00',
    },
    {
      id: 'o2',
      orderNumber: 'ORD-2',
      shopId: 's1',
      shopName: 'Alpha Foods',
      deliveryAddress: '1 Main St',
      status: 'Cancelled',
      items: [],
      subtotal: 2000,
      discountTotal: 0,
      deliveryCharge: 0,
      grandTotal: 2000,
      costOfGoods: 1400,
      cashReceived: 0,
      outstandingBalance: 0,
      paymentStatus: 'Unpaid',
      statusHistory: [],
      createdAt: '2026-12-03T10:00:00',
      updatedAt: '2026-12-03T11:00:00',
    },
  ];

  const payments: PaymentRecord[] = [
    {
      id: 'p1',
      receiptNumber: 'RCP-1',
      shopId: 's1',
      shopName: 'Alpha Foods',
      orderId: 'o1',
      orderNumber: 'ORD-1',
      amount: 7000,
      method: 'Cash Collection',
      source: 'online',
      idempotencyKey: 'k1',
      createdAt: '2026-12-02T12:00:00',
    },
  ];

  const syncedLedger: ShopLedgerEntry[] = [
    { id: 'l1', shopId: 's1', shopName: 'Alpha Foods', entryType: 'order_debit', referenceId: 'ORD-1', description: 'ORD-1', debit: 10000, credit: 0, createdAt: '2026-12-01T10:00:00' },
    { id: 'l2', shopId: 's1', shopName: 'Alpha Foods', entryType: 'cash_credit', referenceId: 'RCP-1', description: 'RCP-1', debit: 0, credit: 7000, createdAt: '2026-12-02T12:00:00' },
    { id: 'l3', shopId: 's1', shopName: 'Alpha Foods', entryType: 'order_debit', referenceId: 'ORD-2', description: 'ORD-2', debit: 2000, credit: 0, createdAt: '2026-12-03T10:00:00' },
    { id: 'l4', shopId: 's1', shopName: 'Alpha Foods', entryType: 'return_adjustment', referenceId: 'ORD-2', description: 'Cancelled ORD-2', debit: 0, credit: 2000, createdAt: '2026-12-03T11:00:00' },
    { id: 'l5', shopId: 's1', shopName: 'Alpha Foods', entryType: 'credit_note', description: 'Damaged carton credit', debit: 0, credit: 500, createdAt: '2026-12-04T11:00:00' },
  ];

  const rec = computeShopLedgerReconciliation(syncedLedger, orders, payments, 's1');
  assert.equal(rec.ledgerBalance, 2500);
  assert.equal(rec.expectedLedgerBalance, 2500);
  assert.equal(rec.variance, 0);
  assert.equal(rec.isReconciled, true);

  // If the cancelled order reversal entry was missing, reconciliation immediately detects the ₹2,000 variance
  const driftedLedger = syncedLedger.filter((l) => l.id !== 'l4');
  const drifted = computeShopLedgerReconciliation(driftedLedger, orders, payments, 's1');
  assert.equal(drifted.isReconciled, false);
  assert.equal(drifted.variance, 2000);
});

test('builds multi-shop ledger directory summary and classifies settled / due / advance credit balances', () => {
  assert.equal(classifyBalanceStatus(1500).status, 'Due');
  assert.equal(classifyBalanceStatus(0).status, 'Settled');
  assert.equal(classifyBalanceStatus(-400).status, 'Advance Credit');

  const shops = [makeShop('s1', 'Alpha Mart', 5000), makeShop('s2', 'Beta Mart', 10000)];
  const entries: ShopLedgerEntry[] = [
    { id: 'e1', shopId: 's1', shopName: 'Alpha Mart', entryType: 'order_debit', description: 'ORD-1', debit: 8000, credit: 0, createdAt: '2026-12-01T10:00:00' },
    { id: 'e2', shopId: 's1', shopName: 'Alpha Mart', entryType: 'cash_credit', description: 'RCP-1', debit: 0, credit: 2000, createdAt: '2026-12-02T10:00:00' },
    { id: 'e3', shopId: 's2', shopName: 'Beta Mart', entryType: 'order_debit', description: 'ORD-2', debit: 3000, credit: 0, createdAt: '2026-12-01T10:00:00' },
    { id: 'e4', shopId: 's2', shopName: 'Beta Mart', entryType: 'cash_credit', description: 'RCP-2', debit: 0, credit: 3000, createdAt: '2026-12-02T10:00:00' },
  ];

  const summary = buildAllShopsLedgerSummary(shops, entries, [], []);
  assert.equal(summary.totalReceivables, 6000);
  assert.equal(summary.totalBilledAllShops, 11000);
  assert.equal(summary.totalCollectedAllShops, 5000);
  assert.equal(summary.shopsWithDuesCount, 1);
  assert.equal(summary.settledShopsCount, 1);
  assert.equal(summary.items[0].shop.uid, 's1'); // highest due sorted first
  assert.equal(summary.items[0].isOverCreditLimit, true); // 6000 > 5000
  assert.equal(summary.items[1].balanceStatus.status, 'Settled');
});
