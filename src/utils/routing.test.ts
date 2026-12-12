import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateDriverSettlement,
  groupOrdersIntoStops,
  haversineDistanceKm,
  optimizeStopSequence,
} from './routing';
import type { Order } from '../types';

test('groups multiple orders for the same shop into one stop and optimizes stop sequence', () => {
  const orders: Order[] = [
    {
      id: 'o1', orderNumber: 'ORD-1', shopId: 's1', shopName: 'Far Shop', deliveryAddress: 'Far St',
      deliveryLat: 13.10, deliveryLng: 77.70, status: 'Approved', items: [], subtotal: 1000, discountTotal: 0,
      deliveryCharge: 0, grandTotal: 1000, costOfGoods: 700, cashReceived: 0, outstandingBalance: 1000,
      paymentStatus: 'Unpaid', statusHistory: [], createdAt: '2026-12-05T10:00:00Z', updatedAt: '2026-12-05T10:00:00Z',
    },
    {
      id: 'o2', orderNumber: 'ORD-2', shopId: 's2', shopName: 'Near Shop', deliveryAddress: 'Near St',
      deliveryLat: 12.98, deliveryLng: 77.60, status: 'Approved', items: [], subtotal: 2000, discountTotal: 0,
      deliveryCharge: 0, grandTotal: 2000, costOfGoods: 1400, cashReceived: 500, outstandingBalance: 1500,
      paymentStatus: 'Partial', statusHistory: [], createdAt: '2026-12-05T10:00:00Z', updatedAt: '2026-12-05T10:00:00Z',
    },
    {
      id: 'o3', orderNumber: 'ORD-3', shopId: 's2', shopName: 'Near Shop', deliveryAddress: 'Near St',
      deliveryLat: 12.98, deliveryLng: 77.60, status: 'Approved', items: [], subtotal: 500, discountTotal: 0,
      deliveryCharge: 0, grandTotal: 500, costOfGoods: 300, cashReceived: 0, outstandingBalance: 500,
      paymentStatus: 'Unpaid', statusHistory: [], createdAt: '2026-12-05T10:05:00Z', updatedAt: '2026-12-05T10:05:00Z',
    },
  ];

  const stops = groupOrdersIntoStops(orders);
  assert.equal(stops.length, 2);
  const near = stops.find((s) => s.shopId === 's2')!;
  assert.equal(near.orderIds.length, 2);
  assert.equal(near.expectedCash, 2000);

  const depot = { lat: 12.9716, lng: 77.5946 };
  const result = optimizeStopSequence(depot, stops);
  assert.equal(result.orderedStops[0].shopId, 's2');
  assert.equal(result.orderedStops[1].shopId, 's1');
  assert.ok(result.estimatedDistanceKm > 0);
  assert.ok(haversineDistanceKm(depot, { lat: 12.98, lng: 77.60 }) < 5);
});

test('calculates driver settlement cash shortage, excess, and balanced status', () => {
  const shortage = calculateDriverSettlement(10000, 9650);
  assert.equal(shortage.status, 'Shortage');
  assert.equal(shortage.shortage, 350);

  const excess = calculateDriverSettlement(10000, 10200);
  assert.equal(excess.status, 'Excess');
  assert.equal(excess.excess, 200);

  const balanced = calculateDriverSettlement(10000, 10000);
  assert.equal(balanced.status, 'Balanced');
  assert.equal(balanced.variance, 0);
});
