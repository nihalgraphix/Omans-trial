import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCalendarMonthGrid,
  buildDailyDeliveryPlan,
  formatDisplayDate,
  shiftDateKey,
} from './deliveryDayPlan';
import type { Order, OrderStatus } from '../types';

function makeOrder(overrides: Partial<Order> & { id: string; orderNumber: string }): Order {
  return {
    shopId: 'shop-1',
    shopName: 'Sunrise Grocers',
    shopPhone: '+91 98765 00001',
    deliveryAddress: '14 Market Road',
    status: 'Approved',
    items: [
      {
        productId: 'prod-rice',
        productName: 'Basmati Rice 25kg',
        sku: 'RICE-25',
        unitType: 'Bag',
        quantity: 5,
        unitPrice: 1200,
        purchaseCost: 950,
        discountPercent: 0,
        lineTotal: 6000,
        lineCost: 4750,
      },
    ],
    subtotal: 6000,
    discountTotal: 0,
    deliveryCharge: 0,
    grandTotal: 6000,
    costOfGoods: 4750,
    cashReceived: 0,
    outstandingBalance: 6000,
    paymentStatus: 'Unpaid',
    statusHistory: [
      { status: 'Pending', timestamp: '2026-12-10T09:00:00', actor: 'Shop' },
      { status: 'Approved', timestamp: '2026-12-10T10:00:00', actor: 'Admin' },
    ],
    createdAt: '2026-12-10T09:00:00',
    updatedAt: '2026-12-10T10:00:00',
    ...overrides,
  };
}

test('includes approved orders on their day and carries over unconfirmed deliveries to next days with ordered date', () => {
  const unconfirmedOrder = makeOrder({
    id: 'o-1',
    orderNumber: 'ORD-101',
    shopName: 'Sunrise Grocers',
    status: 'Approved',
    createdAt: '2026-12-10T09:00:00',
    statusHistory: [
      { status: 'Pending', timestamp: '2026-12-10T09:00:00', actor: 'Shop' },
      { status: 'Approved', timestamp: '2026-12-10T10:00:00', actor: 'Admin' },
    ],
  });

  // Before approval date: not shown
  const dec09 = buildDailyDeliveryPlan([unconfirmedOrder], '2026-12-09');
  assert.equal(dec09.totalOrders, 0);

  // On approval date: shown as new order, not carry-over
  const dec10 = buildDailyDeliveryPlan([unconfirmedOrder], '2026-12-10');
  assert.equal(dec10.totalOrders, 1);
  assert.equal(dec10.carryOverCount, 0);
  assert.equal(dec10.entries[0].isCarryOver, false);
  assert.equal(dec10.entries[0].orderedDateKey, '2026-12-10');
  assert.equal(dec10.entries[0].dayStatus, 'Pending Delivery');
  assert.equal(dec10.totalQuantity, 5);

  // Next day (Dec 11): still not confirmed delivered -> carries over with original ordered date
  const dec11 = buildDailyDeliveryPlan([unconfirmedOrder], '2026-12-11');
  assert.equal(dec11.totalOrders, 1);
  assert.equal(dec11.carryOverCount, 1);
  assert.equal(dec11.entries[0].isCarryOver, true);
  assert.equal(dec11.entries[0].carryOverDays, 1);
  assert.equal(dec11.entries[0].orderedDateKey, '2026-12-10');
  assert.equal(dec11.entries[0].dayStatus, 'Pending Delivery');

  // Three days later (Dec 13): still carries over
  const dec13 = buildDailyDeliveryPlan([unconfirmedOrder], '2026-12-13');
  assert.equal(dec13.totalOrders, 1);
  assert.equal(dec13.entries[0].carryOverDays, 3);
  assert.equal(dec13.entries[0].orderedDateKey, '2026-12-10');
});

test('stops carrying over an order once delivery is confirmed while preserving previous day archive lists', () => {
  const deliveredOrder = makeOrder({
    id: 'o-2',
    orderNumber: 'ORD-102',
    shopName: 'Metro Mart',
    status: 'Delivered',
    createdAt: '2026-12-10T08:30:00',
    updatedAt: '2026-12-12T15:00:00',
    deliveryProof: {
      recipientName: 'Metro Manager',
      deliveredAt: '2026-12-12T15:00:00',
    },
    statusHistory: [
      { status: 'Pending', timestamp: '2026-12-10T08:30:00', actor: 'Shop' },
      { status: 'Approved', timestamp: '2026-12-10T09:15:00', actor: 'Admin' },
      { status: 'Delivered', timestamp: '2026-12-12T15:00:00', actor: 'Admin' },
    ],
  });

  // Historical Dec 10 list shows it was active on Dec 10 (and notes later confirmation)
  const dec10 = buildDailyDeliveryPlan([deliveredOrder], '2026-12-10');
  assert.equal(dec10.totalOrders, 1);
  assert.equal(dec10.entries[0].confirmedOnThisDate, false);
  assert.equal(dec10.entries[0].confirmedLaterDateKey, '2026-12-12');

  // Historical Dec 11 list shows it carried over on Dec 11
  const dec11 = buildDailyDeliveryPlan([deliveredOrder], '2026-12-11');
  assert.equal(dec11.totalOrders, 1);
  assert.equal(dec11.entries[0].isCarryOver, true);

  // Delivery day Dec 12 shows it as Delivered
  const dec12 = buildDailyDeliveryPlan([deliveredOrder], '2026-12-12');
  assert.equal(dec12.totalOrders, 1);
  assert.equal(dec12.confirmedDeliveredCount, 1);
  assert.equal(dec12.entries[0].dayStatus, 'Delivered');
  assert.equal(dec12.entries[0].orderedDateKey, '2026-12-10');

  // Next day Dec 13: delivery already confirmed -> NO LONGER carried over
  const dec13 = buildDailyDeliveryPlan([deliveredOrder], '2026-12-13');
  assert.equal(dec13.totalOrders, 0);
});

test('excludes Pending, Rejected, and Cancelled orders and aggregates product load totals', () => {
  const pendingOrder = makeOrder({
    id: 'o-pending',
    orderNumber: 'ORD-201',
    status: 'Pending',
    statusHistory: [{ status: 'Pending', timestamp: '2026-12-12T10:00:00', actor: 'Shop' }],
    createdAt: '2026-12-12T10:00:00',
  });
  const cancelledOrder = makeOrder({
    id: 'o-cancelled',
    orderNumber: 'ORD-202',
    status: 'Cancelled',
    createdAt: '2026-12-11T10:00:00',
    updatedAt: '2026-12-12T11:00:00',
    statusHistory: [
      { status: 'Pending', timestamp: '2026-12-11T10:00:00', actor: 'Shop' },
      { status: 'Approved', timestamp: '2026-12-11T10:30:00', actor: 'Admin' },
      { status: 'Cancelled', timestamp: '2026-12-12T11:00:00', actor: 'Admin' },
    ],
  });
  const activeA = makeOrder({
    id: 'o-a',
    orderNumber: 'ORD-203',
    shopName: 'Alpha Foods',
    createdAt: '2026-12-12T08:00:00',
    statusHistory: [{ status: 'Approved', timestamp: '2026-12-12T08:30:00', actor: 'Admin' }],
  });
  const activeB = makeOrder({
    id: 'o-b',
    orderNumber: 'ORD-204',
    shopName: 'Beta Traders',
    createdAt: '2026-12-12T09:00:00',
    statusHistory: [{ status: 'Approved', timestamp: '2026-12-12T09:30:00', actor: 'Admin' }],
    items: [
      {
        productId: 'prod-rice',
        productName: 'Basmati Rice 25kg',
        sku: 'RICE-25',
        unitType: 'Bag',
        quantity: 3,
        unitPrice: 1200,
        purchaseCost: 950,
        discountPercent: 0,
        lineTotal: 3600,
        lineCost: 2850,
      },
      {
        productId: 'prod-oil',
        productName: 'Sunflower Oil 15L',
        sku: 'OIL-15',
        unitType: 'Tin',
        quantity: 4,
        unitPrice: 1800,
        purchaseCost: 1500,
        discountPercent: 0,
        lineTotal: 7200,
        lineCost: 6000,
      },
    ],
    grandTotal: 10800,
    outstandingBalance: 10800,
  });

  const dec12 = buildDailyDeliveryPlan([pendingOrder, cancelledOrder, activeA, activeB], '2026-12-12');
  assert.equal(dec12.totalOrders, 2);
  assert.equal(dec12.totalQuantity, 12); // 5 + 3 + 4
  assert.equal(dec12.productTotals.length, 2);
  assert.equal(dec12.productTotals[0].productId, 'prod-rice');
  assert.equal(dec12.productTotals[0].totalQuantity, 8);
  assert.equal(dec12.productTotals[0].orderCount, 2);
  assert.equal(dec12.productTotals[1].productId, 'prod-oil');
  assert.equal(dec12.productTotals[1].totalQuantity, 4);

  // On Dec 11, cancelledOrder was still approved before being cancelled on Dec 12
  const dec11 = buildDailyDeliveryPlan([cancelledOrder], '2026-12-11');
  assert.equal(dec11.totalOrders, 1);
});

test('builds calendar month grid with accurate past/today counts and clean future cells', () => {
  const ord = makeOrder({
    id: 'o-cal',
    orderNumber: 'ORD-301',
    createdAt: '2026-12-11T09:00:00',
    statusHistory: [{ status: 'Approved', timestamp: '2026-12-11T10:00:00', actor: 'Admin' }],
  });

  const grid = buildCalendarMonthGrid([ord], 2026, 11, '2026-12-13'); // Dec 2026
  assert.ok(grid.length === 35 || grid.length === 42);

  const dec10 = grid.find((c) => c.dateKey === '2026-12-10')!;
  const dec11 = grid.find((c) => c.dateKey === '2026-12-11')!;
  const dec13 = grid.find((c) => c.dateKey === '2026-12-13')!;
  const dec14 = grid.find((c) => c.dateKey === '2026-12-14')!;

  assert.equal(dec10.totalOrders, 0);
  assert.equal(dec11.totalOrders, 1);
  assert.equal(dec11.carryOverOrders, 0);
  assert.equal(dec13.isToday, true);
  assert.equal(dec13.totalOrders, 1);
  assert.equal(dec13.carryOverOrders, 1);
  assert.equal(dec14.isFuture, true);
  assert.equal(dec14.totalOrders, 0);

  assert.equal(shiftDateKey('2026-12-13', -1), '2026-12-12');
  assert.equal(shiftDateKey('2026-12-31', 1), '2027-01-01');
  assert.equal(formatDisplayDate('2026-12-13'), '13 Dec 2026');
});

test('handles legacy Processing/Packed/Dispatched order statuses gracefully as approved pending delivery', () => {
  const legacy = makeOrder({
    id: 'o-legacy',
    orderNumber: 'ORD-999',
    status: 'Dispatched' as unknown as OrderStatus,
    createdAt: '2026-12-11T08:00:00',
    statusHistory: [
      { status: 'Approved', timestamp: '2026-12-11T08:30:00', actor: 'Admin' },
    ],
  });

  const dec12 = buildDailyDeliveryPlan([legacy], '2026-12-12');
  assert.equal(dec12.totalOrders, 1);
  assert.equal(dec12.entries[0].isCarryOver, true);
  assert.equal(dec12.entries[0].dayStatus, 'Pending Delivery');
});
