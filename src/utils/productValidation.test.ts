import test from 'node:test';
import assert from 'node:assert/strict';
import type { Category } from '../types';
import {
  normalizeProductPayload,
  sanitizeNonNegativeNumber,
  sanitizeShopPrices,
} from './productValidation';

const sampleCategories: Category[] = [
  {
    id: 'cat-drinks',
    name: 'Beverages',
    slug: 'beverages',
    active: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];

test('normalizeProductPayload allows missing barcode, category, and SKU', () => {
  const result = normalizeProductPayload({
    input: {
      name: '  Mango Juice 250ml  ',
      sku: '',
      barcode: '   ',
      categoryId: '',
      purchaseCost: 'NaN' as unknown as number,
      wholesalePrice: 45,
      availableStock: 12.9,
      discountPercent: 75,
      shopPrices: { shop1: 42, shop2: -5, shop3: Number.NaN },
    },
    categories: sampleCategories,
    id: 'prod-test-1',
    nowIso: '2026-12-31T00:00:00.000Z',
    normalizedImageUrl: '',
  });

  assert.equal(result.ok, true);
  if (!result.ok) return;

  assert.equal(result.product.name, 'Mango Juice 250ml');
  assert.match(result.product.sku, /^OM-\d{4}$/);
  assert.equal(result.product.barcode, '');
  assert.equal(result.product.categoryId, '');
  assert.equal(result.product.categoryName, 'General');
  assert.equal(result.product.unitType, 'Carton');
  assert.equal(result.product.purchaseCost, 0);
  assert.equal(result.product.wholesalePrice, 45);
  assert.equal(result.product.availableStock, 12);
  assert.equal(result.product.discountPercent, 50);
  assert.deepEqual(result.product.shopPrices, { shop1: 42 });

  // Verify zero undefined values in payload (Firestore rejects undefined)
  for (const [k, v] of Object.entries(result.product)) {
    assert.notEqual(v, undefined, `Field "${k}" should not be undefined`);
  }
});

test('normalizeProductPayload rejects empty product name with clear message', () => {
  const result = normalizeProductPayload({
    input: { name: '   ' },
    categories: sampleCategories,
    id: 'prod-empty',
    nowIso: '2026-12-31T00:00:00.000Z',
    normalizedImageUrl: '',
  });
  assert.equal(result.ok, false);
});

test('normalizeProductPayload resolves matching category name when category is chosen', () => {
  const result = normalizeProductPayload({
    input: {
      name: 'Cola Can',
      sku: 'cola-01',
      categoryId: 'cat-drinks',
      barcode: '890123',
    },
    categories: sampleCategories,
    id: 'prod-2',
    nowIso: '2026-12-31T00:00:00.000Z',
    normalizedImageUrl: '',
  });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.product.sku, 'COLA-01');
  assert.equal(result.product.barcode, '890123');
  assert.equal(result.product.categoryId, 'cat-drinks');
  assert.equal(result.product.categoryName, 'Beverages');
});

test('sanitizeNonNegativeNumber and sanitizeShopPrices guard against invalid inputs', () => {
  assert.equal(sanitizeNonNegativeNumber('', 5), 5);
  assert.equal(sanitizeNonNegativeNumber(-10, 0), 0);
  assert.equal(sanitizeNonNegativeNumber(Number.NaN, 3), 3);
  assert.equal(sanitizeNonNegativeNumber('25.5', 0), 25.5);
  assert.deepEqual(sanitizeShopPrices({ a: 10, b: -1, c: Number.POSITIVE_INFINITY }), { a: 10 });
});
