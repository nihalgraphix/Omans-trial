import test from 'node:test';
import assert from 'node:assert/strict';
import {
  groupPaymentsIntoOrderFolders,
  type EnrichedPaymentRow,
} from './paymentFolders';
import type { PaymentRecord } from '../types';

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
    idempotencyKey: overrides.idempotencyKey || 'k1',
    createdAt: overrides.createdAt || '2026-12-10T10:00:00.000Z',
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

test('groupPaymentsIntoOrderFolders merges multiple RCP receipts of the same order into one folder sorted newest-first', () => {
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
  assert.equal(folders[0].receiptCount, 1);
  assert.equal(folders[0].totalConfirmedInFolder, 250);

  // ORD-501 combines both RCP-1001 and RCP-1002
  assert.equal(folders[1].orderNumber, 'ORD-501');
  assert.equal(folders[1].receiptCount, 2);
  assert.equal(folders[1].totalConfirmedInFolder, 1000);
  assert.equal(folders[1].status, 'Completed');
  assert.equal(folders[1].remainingBalance, 0);
  assert.deepEqual(
    folders[1].receipts.map((r) => r.payment.receiptNumber),
    ['RCP-1002', 'RCP-1001']
  );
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
