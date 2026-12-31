import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyOrderPayment,
  buildChronologicalLedger,
  buildPaymentRecordItems,
  computeCombinedMetrics,
  computeOnlineMetrics,
  getDateRangeBounds,
  getOrderPaymentCollectionState,
  getUnconfirmedCollectionOrders,
  hasDuplicateIdempotencyKey,
  setOrderCashReceived,
} from './accounting';
import type { Expense, OfflineSale, Order, PaymentRecord, ShopLedgerEntry } from '../types';

const baseOrder = (overrides: Partial<Order> = {}): Order => ({
  id: 'ord-1',
  orderNumber: 'ORD-1001',
  shopId: 'shop-1',
  shopName: 'Metro Mart',
  deliveryAddress: '12 MG Road',
  status: 'Delivered',
  items: [],
  subtotal: 10000,
  discountTotal: 0,
  deliveryCharge: 0,
  grandTotal: 10000,
  costOfGoods: 7200,
  cashReceived: 7000,
  outstandingBalance: 3000,
  paymentStatus: 'Partial',
  statusHistory: [],
  createdAt: '2026-12-05T10:00:00.000Z',
  updatedAt: '2026-12-05T10:00:00.000Z',
  ...overrides,
});

test('separates order value, recognized revenue, cash received, and outstanding receivable accurately', () => {
  const orders: Order[] = [
    baseOrder({ id: 'ord-1', grandTotal: 10000, costOfGoods: 7000, cashReceived: 7000, outstandingBalance: 3000, status: 'Delivered' }),
    // Pending order MUST NOT be counted as recognized revenue
    baseOrder({ id: 'ord-2', grandTotal: 5000, costOfGoods: 3500, cashReceived: 0, outstandingBalance: 5000, status: 'Pending' }),
    // Cancelled order MUST NOT be counted as recognized revenue
    baseOrder({ id: 'ord-3', grandTotal: 2500, costOfGoods: 1800, cashReceived: 0, outstandingBalance: 0, status: 'Cancelled' }),
  ];

  const expenses: Expense[] = [
    {
      id: 'exp-1',
      transactionId: 'EXP-1',
      category: 'Fuel',
      amount: 500,
      description: 'Van fuel',
      paymentMethod: 'Cash',
      source: 'online',
      reversed: false,
      createdAt: '2026-12-05T12:00:00.000Z',
    },
  ];

  const metrics = computeOnlineMetrics(orders, expenses);
  assert.equal(metrics.recognizedRevenue, 10000);
  assert.equal(metrics.pendingOrderValue, 5000);
  assert.equal(metrics.cashReceived, 7000);
  assert.equal(metrics.outstandingReceivables, 3000);
  assert.equal(metrics.costOfGoodsSold, 7000);
  assert.equal(metrics.grossProfit, 3000);
  assert.equal(metrics.netProfit, 2500);
  assert.equal(metrics.partialCollectionsCount, 1);
  assert.equal(metrics.pendingOrders, 1);
  assert.equal(metrics.cancelledOrders, 1);
});

test('combines online and offline business without duplicating transactions and excludes reversed records', () => {
  const orders: Order[] = [
    baseOrder({ grandTotal: 10000, costOfGoods: 7000, cashReceived: 7000, outstandingBalance: 3000, status: 'Completed' }),
  ];
  const offlineSales: OfflineSale[] = [
    {
      id: 'off-1',
      transactionId: 'OFF-1',
      customerName: 'Walk-in Trader',
      items: [],
      subtotal: 4000,
      discount: 200,
      grandTotal: 3800,
      costOfGoods: 2600,
      cashReceived: 3800,
      outstandingBalance: 0,
      paymentMethod: 'Cash',
      reversed: false,
      createdAt: '2026-12-05T14:00:00.000Z',
    },
    {
      id: 'off-2',
      transactionId: 'OFF-2',
      customerName: 'Reversed Sale',
      items: [],
      subtotal: 9000,
      discount: 0,
      grandTotal: 9000,
      costOfGoods: 6000,
      cashReceived: 9000,
      outstandingBalance: 0,
      paymentMethod: 'Cash',
      reversed: true,
      createdAt: '2026-12-05T15:00:00.000Z',
    },
  ];
  const expenses: Expense[] = [
    { id: 'e1', transactionId: 'E1', category: 'Fuel', amount: 400, description: 'Online van', paymentMethod: 'Cash', source: 'online', reversed: false, createdAt: '2026-12-05T11:00:00.000Z' },
    { id: 'e2', transactionId: 'E2', category: 'Packaging', amount: 300, description: 'Counter bags', paymentMethod: 'Cash', source: 'offline', reversed: false, createdAt: '2026-12-05T11:00:00.000Z' },
    { id: 'e3', transactionId: 'E3', category: 'Rent', amount: 1000, description: 'Depot rent', paymentMethod: 'Cash', source: 'shared', reversed: false, createdAt: '2026-12-05T11:00:00.000Z' },
  ];

  const combined = computeCombinedMetrics(orders, offlineSales, expenses);
  assert.equal(combined.combinedRevenue, 13800);
  assert.equal(combined.combinedCashReceived, 10800);
  assert.equal(combined.combinedOutstanding, 3000);
  assert.equal(combined.combinedCogs, 9600);
  assert.equal(combined.combinedGrossProfit, 4200);
  assert.equal(combined.combinedExpenses, 1700);
  assert.equal(combined.combinedNetProfit, 2500);
});

test('supports partial payments and blocks overpayment', () => {
  const step1 = applyOrderPayment({ grandTotal: 10000, cashReceived: 0 }, 7000);
  assert.equal(step1.cashReceived, 7000);
  assert.equal(step1.outstandingBalance, 3000);
  assert.equal(step1.paymentStatus, 'Partial');

  const step2 = applyOrderPayment({ grandTotal: 10000, cashReceived: 7000 }, 3000);
  assert.equal(step2.cashReceived, 10000);
  assert.equal(step2.outstandingBalance, 0);
  assert.equal(step2.paymentStatus, 'Paid');

  assert.throws(() => applyOrderPayment({ grandTotal: 10000, cashReceived: 7000 }, 3500));
});

test('computes chronological shop ledger running balance correctly', () => {
  const entries: ShopLedgerEntry[] = [
    { id: 'l2', shopId: 's1', shopName: 'Shop A', entryType: 'cash_credit', description: 'Cash collected', debit: 0, credit: 7000, createdAt: '2026-12-05T12:00:00.000Z' },
    { id: 'l1', shopId: 's1', shopName: 'Shop A', entryType: 'order_debit', description: 'Order ORD-1001', debit: 10000, credit: 0, createdAt: '2026-12-05T10:00:00.000Z' },
  ];
  const ledger = buildChronologicalLedger(entries, 's1');
  assert.equal(ledger.rows[0].openingBalance, 0);
  assert.equal(ledger.rows[0].closingBalance, 10000);
  assert.equal(ledger.rows[1].openingBalance, 10000);
  assert.equal(ledger.rows[1].closingBalance, 3000);
  assert.equal(ledger.closingBalance, 3000);
});

test('detects duplicate payment idempotency keys and computes date bounds', () => {
  const payments: PaymentRecord[] = [
    { id: 'p1', receiptNumber: 'RCP-1', shopId: 's1', shopName: 'Shop A', amount: 1000, method: 'Cash Collection', source: 'online', idempotencyKey: 'key-123', createdAt: '2026-12-05T10:00:00.000Z' },
  ];
  assert.equal(hasDuplicateIdempotencyKey(payments, 'key-123'), true);
  assert.equal(hasDuplicateIdempotencyKey(payments, 'key-456'), false);

  const bounds = getDateRangeBounds('today', undefined, undefined, new Date('2026-12-07T10:00:00Z'));
  assert.ok(bounds.start && bounds.end);
  assert.ok(bounds.start.getTime() < bounds.end.getTime());
});

test('classifies order payment collection into Not Completed, Pending Payment, and Completed and filters dropdown queue', () => {
  const unpaid = baseOrder({ id: 'o-unpaid', orderNumber: 'ORD-2001', grandTotal: 5000, cashReceived: 0, outstandingBalance: 5000, paymentStatus: 'Unpaid', status: 'Pending' });
  const partial = baseOrder({ id: 'o-partial', orderNumber: 'ORD-2002', grandTotal: 5000, cashReceived: 2000, outstandingBalance: 3000, paymentStatus: 'Partial', status: 'Approved' });
  const paid = baseOrder({ id: 'o-paid', orderNumber: 'ORD-2003', grandTotal: 5000, cashReceived: 5000, outstandingBalance: 0, paymentStatus: 'Paid', status: 'Delivered' });
  const cancelled = baseOrder({ id: 'o-cancel', orderNumber: 'ORD-2004', grandTotal: 5000, cashReceived: 0, outstandingBalance: 0, paymentStatus: 'Unpaid', status: 'Cancelled' });

  const sUnpaid = getOrderPaymentCollectionState(unpaid);
  assert.equal(sUnpaid.status, 'Not Completed');
  assert.equal(sUnpaid.remaining, 5000);
  assert.equal(sUnpaid.isFullyConfirmed, false);

  const sPartial = getOrderPaymentCollectionState(partial);
  assert.equal(sPartial.status, 'Pending Payment');
  assert.equal(sPartial.received, 2000);
  assert.equal(sPartial.remaining, 3000);
  assert.equal(sPartial.isFullyConfirmed, false);

  const sPaid = getOrderPaymentCollectionState(paid);
  assert.equal(sPaid.status, 'Completed');
  assert.equal(sPaid.remaining, 0);
  assert.equal(sPaid.isFullyConfirmed, true);

  const queue = getUnconfirmedCollectionOrders([unpaid, partial, paid, cancelled]);
  assert.deepEqual(queue.map((o) => o.id).sort(), ['o-partial', 'o-unpaid']);

  const snapshot = buildPaymentRecordItems([
    {
      productId: 'p1',
      productName: 'Sunflower Oil 15L',
      sku: 'OM-1001',
      unitType: 'Tin',
      quantity: 4,
      unitPrice: 1250,
      purchaseCost: 1000,
      discountPercent: 0,
      lineTotal: 5000,
      lineCost: 4000,
    },
  ]);
  assert.equal(snapshot.length, 1);
  assert.equal(snapshot[0].productName, 'Sunflower Oil 15L');
  assert.equal(snapshot[0].quantity, 4);
  assert.equal(snapshot[0].lineTotal, 5000);
});

test('setOrderCashReceived replaces total cash received instead of adding onto previous amount', () => {
  const increased = setOrderCashReceived({ grandTotal: 10000, cashReceived: 4000 }, 7500);
  assert.equal(increased.cashReceived, 7500);
  assert.equal(increased.outstandingBalance, 2500);
  assert.equal(increased.paymentStatus, 'Partial');
  assert.equal(increased.delta, 3500);

  const reduced = setOrderCashReceived({ grandTotal: 10000, cashReceived: 7500 }, 3000);
  assert.equal(reduced.cashReceived, 3000);
  assert.equal(reduced.outstandingBalance, 7000);
  assert.equal(reduced.paymentStatus, 'Partial');
  assert.equal(reduced.delta, -4500);

  const full = setOrderCashReceived({ grandTotal: 10000, cashReceived: 3000 }, 10000);
  assert.equal(full.cashReceived, 10000);
  assert.equal(full.outstandingBalance, 0);
  assert.equal(full.paymentStatus, 'Paid');
  assert.equal(full.delta, 7000);

  const cleared = setOrderCashReceived({ grandTotal: 10000, cashReceived: 3000 }, 0);
  assert.equal(cleared.cashReceived, 0);
  assert.equal(cleared.outstandingBalance, 10000);
  assert.equal(cleared.paymentStatus, 'Unpaid');
  assert.equal(cleared.delta, -3000);

  assert.throws(() => setOrderCashReceived({ grandTotal: 10000, cashReceived: 4000 }, 10500));
  assert.throws(() => setOrderCashReceived({ grandTotal: 10000, cashReceived: 4000 }, -10));
});

