import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_PAYMENT_CASH_HISTORY,
  appendCashHistoryEntry,
  buildEffectiveCashHistory,
  buildSingleOrderPaymentState,
  findCanonicalOrderPayment,
  groupPaymentsIntoOrderFolders,
  type EnrichedPaymentRow,
} from './paymentFolders';
import type { Order, PaymentRecord } from '../types';

function makeRow(
  overrides: Partial<PaymentRecord>,
  extra: Partial<Omit<EnrichedPaymentRow, 'payment'>> = {}
): EnrichedPaymentRow {
  const payment: PaymentRecord = {
    id: overrides.id || 'pay-1',
    receiptNumber: overrides.receiptNumber || 'RCP-1001',
    shopId: overrides.shopId || 'shop-1',
    shopName: overrides.shopName || 'Al Noor Mart',
    orderId: overrides.orderId,
    orderNumber: overrides.orderNumber,
    amount: overrides.amount ?? 500,
    method: overrides.method || 'Cash Collection',
    source: 'online',
    cashHistory: overrides.cashHistory,
    idempotencyKey: overrides.idempotencyKey || 'k1',
    createdAt: overrides.createdAt || '2026-12-10T10:00:00.000Z',
    updatedAt: overrides.updatedAt,
  };
  return {
    payment,
    items: extra.items || [],
    orderTotal: extra.orderTotal ?? payment.amount,
    status: extra.status || 'Completed',
    remainingBalance: extra.remainingBalance ?? 0,
    cumulativeReceived: extra.cumulativeReceived ?? payment.amount,
    linkedOrder: extra.linkedOrder,
  };
}

function makeOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: 'o1',
    orderNumber: 'ORD-501',
    shopId: 'shop-1',
    shopName: 'Al Noor Mart',
    deliveryAddress: 'Muscat',
    status: 'Approved',
    items: [],
    subtotal: 1000,
    discountTotal: 0,
    grandTotal: 1000,
    costOfGoods: 700,
    cashReceived: 400,
    outstandingBalance: 600,
    paymentStatus: 'Partial',
    statusHistory: [],
    createdAt: '2026-12-10T08:00:00.000Z',
    updatedAt: '2026-12-10T09:00:00.000Z',
    ...overrides,
    deliveryCharge: overrides.deliveryCharge ?? 0,
  };
}

test('groupPaymentsIntoOrderFolders consolidates legacy duplicate RCPs into one canonical RCP with merged cash history', () => {
  const rows: EnrichedPaymentRow[] = [
    makeRow(
      { id: 'p1', receiptNumber: 'RCP-1001', orderId: 'o1', orderNumber: 'ORD-501', amount: 400, createdAt: '2026-12-10T09:00:00.000Z' },
      { orderTotal: 1000, status: 'Pending Payment', remainingBalance: 600, cumulativeReceived: 400 }
    ),
    makeRow(
      { id: 'p2', receiptNumber: 'RCP-1002', orderId: 'o1', orderNumber: 'ORD-501', amount: 600, createdAt: '2026-12-11T12:00:00.000Z' },
      { orderTotal: 1000, status: 'Completed', remainingBalance: 0, cumulativeReceived: 1000 }
    ),
    makeRow(
      { id: 'p3', receiptNumber: 'RCP-1003', orderId: 'o2', orderNumber: 'ORD-502', amount: 250, createdAt: '2026-12-12T08:00:00.000Z' },
      { orderTotal: 800, status: 'Pending Payment', remainingBalance: 550, cumulativeReceived: 250 }
    ),
  ];

  const folders = groupPaymentsIntoOrderFolders(rows);
  assert.equal(folders.length, 2);

  // Newest folder first (ORD-502)
  assert.equal(folders[0].orderNumber, 'ORD-502');
  assert.equal(folders[0].primaryReceiptNumber, 'RCP-1003');
  assert.equal(folders[0].totalConfirmedInFolder, 250);
  assert.equal(folders[0].updateCount, 1);

  // ORD-501 keeps oldest RCP-1001 as its single canonical RCP and exposes newest-first merged history
  assert.equal(folders[1].orderNumber, 'ORD-501');
  assert.equal(folders[1].primaryReceiptNumber, 'RCP-1001');
  assert.equal(folders[1].totalConfirmedInFolder, 1000);
  assert.equal(folders[1].status, 'Completed');
  assert.equal(folders[1].remainingBalance, 0);
  assert.equal(folders[1].updateCount, 2);
  assert.deepEqual(
    folders[1].cashHistory.map((h) => [h.previousAmount, h.amount, h.delta]),
    [
      [400, 1000, 600],
      [0, 400, 400],
    ]
  );
});

test('groupPaymentsIntoOrderFolders does not double-count when live linkedOrder is attached', () => {
  const linkedOrder = makeOrder({ grandTotal: 1000, cashReceived: 750, outstandingBalance: 250, paymentStatus: 'Partial' });
  const rows: EnrichedPaymentRow[] = [
    makeRow(
      { id: 'p1', receiptNumber: 'RCP-1001', orderId: 'o1', orderNumber: 'ORD-501', amount: 400, createdAt: '2026-12-10T09:00:00.000Z' },
      { linkedOrder, orderTotal: 1000, status: 'Pending Payment', remainingBalance: 250, cumulativeReceived: 750 }
    ),
    makeRow(
      { id: 'p2', receiptNumber: 'RCP-1002', orderId: 'o1', orderNumber: 'ORD-501', amount: 350, createdAt: '2026-12-11T09:00:00.000Z' },
      { linkedOrder, orderTotal: 1000, status: 'Pending Payment', remainingBalance: 250, cumulativeReceived: 750 }
    ),
  ];

  const [folder] = groupPaymentsIntoOrderFolders(rows);
  assert.equal(folder.primaryReceiptNumber, 'RCP-1001');
  assert.equal(folder.totalConfirmedInFolder, 750);
  assert.equal(folder.cumulativeReceived, 750);
  assert.equal(folder.remainingBalance, 250);
});

test('groupPaymentsIntoOrderFolders groups general account credits per shop separately from orders', () => {
  const rows: EnrichedPaymentRow[] = [
    makeRow({ id: 'a1', receiptNumber: 'RCP-2001', shopId: 's1', shopName: 'Shop A', amount: 300, createdAt: '2026-12-10T10:00:00.000Z' }),
    makeRow({ id: 'a2', receiptNumber: 'RCP-2002', shopId: 's1', shopName: 'Shop A', amount: 200, createdAt: '2026-12-11T10:00:00.000Z' }),
    makeRow({ id: 'a3', receiptNumber: 'RCP-2003', shopId: 's2', shopName: 'Shop B', amount: 700, createdAt: '2026-12-12T10:00:00.000Z' }),
  ];

  const folders = groupPaymentsIntoOrderFolders(rows);
  assert.equal(folders.length, 2);
  assert.equal(folders[0].isOrderFolder, false);
  assert.equal(folders[0].shopName, 'Shop B');
  assert.equal(folders[0].totalConfirmedInFolder, 700);
  assert.equal(folders[1].isOrderFolder, false);
  assert.equal(folders[1].shopName, 'Shop A');
  assert.equal(folders[1].receiptCount, 2);
  assert.equal(folders[1].totalConfirmedInFolder, 500);
});

test('buildSingleOrderPaymentState creates one RCP, updates it in place with history, merges legacy duplicates, and supports editing cash down to 0', () => {
  let seq = 0;
  const makeId = (prefix: string) => `${prefix}-${++seq}`;

  // 1. Initial cash recorded -> creates single RCP-5100
  const first = buildSingleOrderPaymentState({
    existingPayments: [],
    orderId: 'o1',
    orderNumber: 'ORD-501',
    shopId: 'shop-1',
    shopName: 'Al Noor Mart',
    orderTotal: 1000,
    items: [],
    prevReceived: 0,
    nextTotal: 300,
    method: 'Cash on Delivery',
    collectedBy: 'Admin',
    notes: 'First drop',
    now: '2026-12-10T10:00:00.000Z',
    makeId,
    makeReceiptNumber: () => 'RCP-5100',
  });

  assert.equal(first.isNew, true);
  assert.equal(first.receiptNumber, 'RCP-5100');
  assert.equal(first.paymentDoc.amount, 300);
  assert.equal(first.paymentDoc.collectionStatus, 'Pending Payment');
  assert.equal(first.paymentDoc.cashHistory?.length, 1);
  assert.equal(first.paymentDoc.cashHistory?.[0].delta, 300);

  // 2. Edit cash up to 700 (with a legacy duplicate present) -> preserves RCP-5100, marks duplicate for deletion
  const legacyDup: PaymentRecord = {
    id: 'pay-dup',
    receiptNumber: 'RCP-5999',
    shopId: 'shop-1',
    shopName: 'Al Noor Mart',
    orderId: 'o1',
    orderNumber: 'ORD-501',
    amount: 200,
    method: 'Cash Collection',
    source: 'online',
    idempotencyKey: 'dup-k',
    createdAt: '2026-12-11T10:00:00.000Z',
  };

  const second = buildSingleOrderPaymentState({
    existingPayments: [first.paymentDoc, legacyDup],
    orderId: 'o1',
    orderNumber: 'ORD-501',
    shopId: 'shop-1',
    shopName: 'Al Noor Mart',
    orderTotal: 1000,
    items: [],
    prevReceived: 500,
    nextTotal: 700,
    method: 'Cash Collection',
    collectedBy: 'Driver',
    notes: 'Updated total',
    now: '2026-12-12T10:00:00.000Z',
    makeId,
    makeReceiptNumber: () => 'RCP-9999',
  });

  assert.equal(second.isNew, false);
  assert.equal(second.receiptNumber, 'RCP-5100');
  assert.equal(second.paymentDoc.id, first.paymentDoc.id);
  assert.equal(second.duplicatePaymentsToDelete.length, 1);
  assert.equal(second.duplicatePaymentsToDelete[0].id, 'pay-dup');
  assert.equal(second.paymentDoc.amount, 700);
  assert.equal(second.paymentDoc.cashHistory?.length, 3);
  assert.deepEqual(
    second.paymentDoc.cashHistory?.map((h) => h.amount),
    [300, 500, 700]
  );

  // 3. Edit cash down to 0 -> keeps same RCP-5100 doc with Not Completed status & negative delta history
  const third = buildSingleOrderPaymentState({
    existingPayments: [second.paymentDoc],
    orderId: 'o1',
    orderNumber: 'ORD-501',
    shopId: 'shop-1',
    shopName: 'Al Noor Mart',
    orderTotal: 1000,
    items: [],
    prevReceived: 700,
    nextTotal: 0,
    method: 'Cash Collection',
    collectedBy: 'Admin',
    notes: 'Cash returned',
    now: '2026-12-13T10:00:00.000Z',
    makeId,
    makeReceiptNumber: () => 'RCP-8888',
  });

  assert.equal(third.receiptNumber, 'RCP-5100');
  assert.equal(third.paymentDoc.amount, 0);
  assert.equal(third.paymentDoc.remainingBalance, 1000);
  assert.equal(third.paymentDoc.collectionStatus, 'Not Completed');
  assert.equal(third.paymentDoc.cashHistory?.length, 4);
  const lastEntry = third.paymentDoc.cashHistory?.[3];
  assert.equal(lastEntry?.previousAmount, 700);
  assert.equal(lastEntry?.amount, 0);
  assert.equal(lastEntry?.delta, -700);

  // Effective display history is newest-first
  const displayHistory = buildEffectiveCashHistory(third.paymentDoc);
  assert.equal(displayHistory[0].amount, 0);
  assert.equal(displayHistory[3].amount, 300);
});

test('appendCashHistoryEntry caps stored entries at MAX_PAYMENT_CASH_HISTORY keeping newest entries', () => {
  let history: PaymentRecord['cashHistory'] = [];
  for (let i = 1; i <= MAX_PAYMENT_CASH_HISTORY + 15; i += 1) {
    history = appendCashHistoryEntry(history, {
      id: `h-${i}`,
      previousAmount: i - 1,
      amount: i,
      delta: 1,
      method: 'Cash Collection',
      updatedAt: `2026-12-10T10:${String(i % 60).padStart(2, '0')}:00.000Z`,
    });
  }
  assert.equal(history.length, MAX_PAYMENT_CASH_HISTORY);
  assert.equal(history[0].id, 'h-16');
  assert.equal(history[history.length - 1].id, `h-${MAX_PAYMENT_CASH_HISTORY + 15}`);
});

test('findCanonicalOrderPayment picks oldest record for the order within the same shop', () => {
  const { canonicalPayment, legacyDuplicates } = findCanonicalOrderPayment(
    [
      {
        id: 'b',
        receiptNumber: 'RCP-2002',
        shopId: 'shop-1',
        shopName: 'A',
        orderId: 'ord-1',
        amount: 200,
        method: 'Cash Collection',
        source: 'online',
        idempotencyKey: 'k2',
        createdAt: '2026-12-11T00:00:00.000Z',
      },
      {
        id: 'a',
        receiptNumber: 'RCP-2001',
        shopId: 'shop-1',
        shopName: 'A',
        orderId: 'ord-1',
        amount: 100,
        method: 'Cash Collection',
        source: 'online',
        idempotencyKey: 'k1',
        createdAt: '2026-12-10T00:00:00.000Z',
      },
      {
        id: 'other-shop',
        receiptNumber: 'RCP-9999',
        shopId: 'shop-2',
        shopName: 'B',
        orderId: 'ord-1',
        amount: 500,
        method: 'Cash Collection',
        source: 'online',
        idempotencyKey: 'k3',
        createdAt: '2026-12-09T00:00:00.000Z',
      },
    ],
    'ord-1',
    'shop-1'
  );
  assert.equal(canonicalPayment?.id, 'a');
  assert.equal(canonicalPayment?.receiptNumber, 'RCP-2001');
  assert.deepEqual(
    legacyDuplicates.map((d) => d.id),
    ['b']
  );
});
