import test from 'node:test';
import assert from 'node:assert/strict';
import {
  recalculateOfflineSaleValues,
  recalculateOrderAfterPaymentsChange,
  recalculateOrderItemsTotals,
} from './recordEdits';
import type { OrderItem } from '../types';

test('recalculateOrderAfterPaymentsChange transitions Paid -> Partial -> Unpaid cleanly', () => {
  const full = recalculateOrderAfterPaymentsChange(1000, [{ amount: 600 }, { amount: 400 }]);
  assert.equal(full.cashReceived, 1000);
  assert.equal(full.outstandingBalance, 0);
  assert.equal(full.paymentStatus, 'Paid');
  assert.equal(full.collectionStatus, 'Completed');

  const partial = recalculateOrderAfterPaymentsChange(1000, [{ amount: 400 }]);
  assert.equal(partial.cashReceived, 400);
  assert.equal(partial.outstandingBalance, 600);
  assert.equal(partial.paymentStatus, 'Partial');
  assert.equal(partial.collectionStatus, 'Pending Payment');

  const empty = recalculateOrderAfterPaymentsChange(1000, []);
  assert.equal(empty.cashReceived, 0);
  assert.equal(empty.outstandingBalance, 1000);
  assert.equal(empty.paymentStatus, 'Unpaid');
  assert.equal(empty.collectionStatus, 'Not Completed');
});

test('recalculateOrderItemsTotals recomputes line totals, COGS, and balance accurately', () => {
  const items: OrderItem[] = [
    {
      productId: 'p1',
      sku: 'SKU-1',
      productName: 'Chips',
      unitType: 'Carton',
      quantity: 3,
      unitPrice: 200,
      discountPercent: 0,
      purchaseCost: 120,
      lineTotal: 0,
      lineCost: 0,
    },
    {
      productId: 'p2',
      sku: 'SKU-2',
      productName: 'Oil',
      unitType: 'Litre',
      quantity: 0,
      unitPrice: 150,
      discountPercent: 0,
      purchaseCost: 100,
      lineTotal: 0,
      lineCost: 0,
    },
  ];
  const res = recalculateOrderItemsTotals(items, 250);
  assert.equal(res.items.length, 1);
  assert.equal(res.subtotal, 600);
  assert.equal(res.grandTotal, 600);
  assert.equal(res.costOfGoods, 360);
  assert.equal(res.outstandingBalance, 350);
  assert.equal(res.paymentStatus, 'Partial');
});

test('recalculateOfflineSaleValues bounds discount and cash received safely', () => {
  const edited = recalculateOfflineSaleValues(
    { subtotal: 1200, discount: 100, cashReceived: 500 },
    { discount: 200, cashReceived: 1000 }
  );
  assert.equal(edited.discount, 200);
  assert.equal(edited.grandTotal, 1000);
  assert.equal(edited.cashReceived, 1000);
  assert.equal(edited.outstandingBalance, 0);
  assert.equal(edited.paymentStatus, 'Paid');

  const partial = recalculateOfflineSaleValues(
    { subtotal: 1200, discount: 0, cashReceived: 0 },
    { discount: 100, cashReceived: 300 }
  );
  assert.equal(partial.grandTotal, 1100);
  assert.equal(partial.outstandingBalance, 800);
  assert.equal(partial.paymentStatus, 'Partial');
});
