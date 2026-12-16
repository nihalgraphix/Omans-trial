import test from 'node:test';
import assert from 'node:assert/strict';
import { computeShopPendingDuesSummary } from './shopDues';
import type { Order } from '../types';

const makeOrder = (overrides: Partial<Order>): Order => ({
  id: 'ord-1',
  orderNumber: 'OM-1001',
  shopId: 'shop-1',
  shopName: 'Kochi Spice Depot',
  deliveryAddress: 'MG Road, Cochin',
  status: 'Approved',
  items: [],
  subtotal: 1000,
  discountTotal: 0,
  deliveryCharge: 0,
  grandTotal: 1000,
  costOfGoods: 750,
  cashReceived: 0,
  outstandingBalance: 1000,
  paymentStatus: 'Unpaid',
  statusHistory: [],
  createdAt: '2026-12-10T10:00:00.000Z',
  updatedAt: '2026-12-10T10:00:00.000Z',
  ...overrides,
});

test('computeShopPendingDuesSummary calculates unpaid, partial, paid totals and excludes cancelled/rejected', () => {
  const orders: Order[] = [
    makeOrder({ id: 'o1', orderNumber: 'OM-101', status: 'Approved', grandTotal: 1200, cashReceived: 400 }),
    makeOrder({ id: 'o2', orderNumber: 'OM-102', status: 'Delivered', grandTotal: 800, cashReceived: 0 }),
    makeOrder({ id: 'o3', orderNumber: 'OM-103', status: 'Pending', grandTotal: 500, cashReceived: 0 }),
    makeOrder({ id: 'o4', orderNumber: 'OM-104', status: 'Completed', grandTotal: 600, cashReceived: 600 }),
    makeOrder({ id: 'o5', orderNumber: 'OM-105', status: 'Cancelled', grandTotal: 900, cashReceived: 0 }),
    makeOrder({ id: 'o6', orderNumber: 'OM-106', status: 'Returned', grandTotal: 300, cashReceived: 0 }),
  ];

  const summary = computeShopPendingDuesSummary(orders, 5000);

  assert.equal(summary.dueOrders.length, 3);
  assert.equal(summary.partialCount, 1);
  assert.equal(summary.unpaidCount, 2);
  // 800 (partial remaining) + 800 (delivered unpaid) + 500 (pending unpaid) = 2100
  assert.equal(summary.totalDue, 2100);
  assert.equal(summary.confirmedDueTotal, 1600);
  assert.equal(summary.pendingApprovalDueTotal, 500);
  assert.equal(summary.totalBilled, 3100);
  assert.equal(summary.totalPaid, 1000);
  assert.equal(summary.availableCredit, 2900);
  assert.equal(summary.creditUtilizationPct, 42);
});

test('computeShopPendingDuesSummary handles settled shops cleanly', () => {
  const summary = computeShopPendingDuesSummary(
    [makeOrder({ id: 'o1', status: 'Completed', grandTotal: 1500, cashReceived: 1500 })],
    10000
  );
  assert.equal(summary.dueOrders.length, 0);
  assert.equal(summary.totalDue, 0);
  assert.equal(summary.totalPaid, 1500);
  assert.equal(summary.availableCredit, 10000);
});
