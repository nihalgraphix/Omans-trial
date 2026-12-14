import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOrderLineItems,
  canShopEditOrCancelOrder,
  canShopRequestAmendment,
  computeInventoryValuation,
  deductReservedStock,
  isStorefrontStockEnforced,
  isValidAdminTransition,
  releaseReservedStock,
  reserveProductStock,
} from './inventory';
import type { Product } from '../types';

const sampleProduct = (overrides: Partial<Product> = {}): Product => ({
  id: 'prod-1',
  name: 'Cold-Pressed Olive Oil (6x1L)',
  sku: 'OIL-EV-006',
  categoryId: 'cat-oils',
  categoryName: 'Oils & Condiments',
  unitType: 'Carton',
  purchaseCost: 2200,
  wholesalePrice: 2800,
  discountPercent: 0,
  availableStock: 10,
  reservedStock: 0,
  minStockLevel: 5,
  enabled: true,
  featured: true,
  archived: false,
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
  ...overrides,
});

test('prevents overselling under concurrent shop reservations and handles release/deduct', () => {
  const initial = sampleProduct({ availableStock: 10, reservedStock: 0 });
  const afterShopA = reserveProductStock(initial, 7).updatedProduct;
  assert.equal(afterShopA.availableStock, 3);
  assert.equal(afterShopA.reservedStock, 7);

  // Shop B requests 5 units while only 3 remain -> MUST throw
  assert.throws(() => reserveProductStock(afterShopA, 5), /Insufficient stock/);

  // Shop A cancels -> stock released cleanly
  const released = releaseReservedStock(afterShopA, 7);
  assert.equal(released.availableStock, 10);
  assert.equal(released.reservedStock, 0);

  // Reserve 4 then deduct 4 on dispatch
  const reserved = reserveProductStock(released, 4).updatedProduct;
  const deducted = deductReservedStock(reserved, 4);
  assert.equal(deducted.availableStock, 6);
  assert.equal(deducted.reservedStock, 0);
});

test('storefront stock toggle helper defaults ON and allows backorders safely when OFF', () => {
  assert.equal(isStorefrontStockEnforced(undefined), true);
  assert.equal(isStorefrontStockEnforced({}), true);
  assert.equal(isStorefrontStockEnforced({ enforceStorefrontStock: true }), true);
  assert.equal(isStorefrontStockEnforced({ enforceStorefrontStock: false }), false);

  // When stock enforcement is OFF, 0-stock product can be ordered without error or negative stock
  const zeroStock = sampleProduct({ availableStock: 0, reservedStock: 2 });
  const zeroRes = reserveProductStock(zeroStock, 5, { enforceStock: false });
  assert.equal(zeroRes.reservedDelta, 0);
  assert.equal(zeroRes.updatedProduct.availableStock, 0);
  assert.equal(zeroRes.updatedProduct.reservedStock, 2);

  // Partial stock reserves only what is available while preserving availableStock + reservedStock
  const partialStock = sampleProduct({ availableStock: 3, reservedStock: 4 });
  const partialRes = reserveProductStock(partialStock, 10, { enforceStock: false });
  assert.equal(partialRes.reservedDelta, 3);
  assert.equal(partialRes.updatedProduct.availableStock, 0);
  assert.equal(partialRes.updatedProduct.reservedStock, 7);
  assert.equal(
    partialRes.updatedProduct.availableStock + partialRes.updatedProduct.reservedStock,
    partialStock.availableStock + partialStock.reservedStock
  );

  // Disabled or archived products remain blocked even when stock enforcement is OFF
  assert.throws(
    () => reserveProductStock(sampleProduct({ enabled: false }), 2, { enforceStock: false }),
    /currently unavailable/
  );
  assert.throws(
    () => reserveProductStock(sampleProduct({ archived: true }), 2, { enforceStock: false }),
    /currently unavailable/
  );
});

test('applies shop custom pricing and role discount bonuses properly', () => {
  const prod = sampleProduct({ wholesalePrice: 1000, purchaseCost: 700 });
  const vipOrder = buildOrderLineItems(
    [{ productId: prod.id, quantity: 5 }],
    { [prod.id]: prod },
    { uid: 'shop-vip', role: 'vip_shop' }
  );
  // VIP gets 5% role bonus => 950 * 5 = 4750
  assert.equal(vipOrder.subtotal, 5000);
  assert.equal(vipOrder.discountTotal, 250);
  assert.equal(vipOrder.grandTotal, 4750);
  assert.equal(vipOrder.costOfGoods, 3500);

  const customOrder = buildOrderLineItems(
    [{ productId: prod.id, quantity: 2 }],
    { [prod.id]: { ...prod, shopPrices: { 'shop-1': 900 } } },
    { uid: 'shop-1', role: 'shop' }
  );
  assert.equal(customOrder.grandTotal, 1800);
});

test('enforces shop order edit/cancel rules and inventory valuation', () => {
  assert.equal(canShopEditOrCancelOrder('Pending'), true);
  assert.equal(canShopEditOrCancelOrder('Approved'), false);
  assert.equal(canShopRequestAmendment('Approved'), true);
  assert.equal(canShopRequestAmendment('Completed'), false);
  assert.equal(isValidAdminTransition('Pending', 'Approved'), true);
  assert.equal(isValidAdminTransition('Approved', 'Delivered'), true);
  assert.equal(isValidAdminTransition('Approved', 'Delivery Failed'), true);
  assert.equal(isValidAdminTransition('Cancelled', 'Approved'), false);

  const val = computeInventoryValuation([
    sampleProduct({ id: 'p1', availableStock: 4, reservedStock: 2, minStockLevel: 5, purchaseCost: 100, wholesalePrice: 150 }),
  ]);
  assert.equal(val.totalPurchaseValue, 600);
  assert.equal(val.totalWholesaleValue, 900);
  assert.equal(val.lowStockProducts.length, 1);
});
