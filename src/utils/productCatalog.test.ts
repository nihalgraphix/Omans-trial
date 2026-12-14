import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampOrderQuantity,
  getProductGalleryImages,
  getRelatedProducts,
  summarizeOrderItems,
} from './productCatalog';
import { OrderItem, Product } from '../types';

function makeProduct(overrides: Partial<Product>): Product {
  return {
    id: 'p-1',
    name: 'Test Product',
    sku: 'OM-100',
    categoryId: 'cat-1',
    categoryName: 'Snacks',
    unitType: 'Carton',
    purchaseCost: 100,
    wholesalePrice: 150,
    availableStock: 20,
    reservedStock: 0,
    minStockLevel: 5,
    enabled: true,
    featured: false,
    archived: false,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

test('getProductGalleryImages deduplicates primary and extra images and ignores blanks', () => {
  const urls = getProductGalleryImages({
    imageUrl: ' https://cdn.example.com/a.jpg ',
    images: ['https://cdn.example.com/a.jpg', '', '   ', 'https://cdn.example.com/b.jpg'],
  });
  assert.deepEqual(urls, ['https://cdn.example.com/a.jpg', 'https://cdn.example.com/b.jpg']);
});

test('clampOrderQuantity bounds requested quantities safely to stock limits or unrestricted cap', () => {
  assert.equal(clampOrderQuantity(5, 10), 5);
  assert.equal(clampOrderQuantity(0, 10), 1);
  assert.equal(clampOrderQuantity(-4, 10), 1);
  assert.equal(clampOrderQuantity(99, 10), 10);
  assert.equal(clampOrderQuantity(2.9, 10), 2);
  assert.equal(clampOrderQuantity(3, 0), 0);

  // When stock enforcement is OFF, allow ordering even at 0 stock and above availableStock
  assert.equal(clampOrderQuantity(3, 0, false), 3);
  assert.equal(clampOrderQuantity(99, 10, false), 99);
  assert.equal(clampOrderQuantity(0, 0, false), 1);
  assert.equal(clampOrderQuantity(250000, 0, false), 100000);
});

test('getRelatedProducts prioritizes same category, excludes archived/disabled/self, and respects showOutOfStock & enforceStock', () => {
  const current = makeProduct({ id: 'p-main', categoryId: 'cat-chips' });
  const sameCat = makeProduct({ id: 'p-same', name: 'Banana Chips', categoryId: 'cat-chips', availableStock: 12 });
  const otherFeatured = makeProduct({ id: 'p-feat', name: 'Masala Mix', categoryId: 'cat-other', featured: true, availableStock: 15 });
  const outOfStock = makeProduct({ id: 'p-oos', name: 'Empty Stock', categoryId: 'cat-chips', availableStock: 0 });
  const archived = makeProduct({ id: 'p-arch', categoryId: 'cat-chips', archived: true });
  const disabled = makeProduct({ id: 'p-dis', categoryId: 'cat-chips', enabled: false });

  const withOos = getRelatedProducts(current, [current, otherFeatured, outOfStock, sameCat, archived, disabled], {
    showOutOfStock: true,
    limit: 4,
  });
  assert.deepEqual(
    withOos.map((p) => p.id),
    ['p-same', 'p-oos', 'p-feat']
  );

  const withoutOos = getRelatedProducts(current, [current, otherFeatured, outOfStock, sameCat], {
    showOutOfStock: false,
    limit: 4,
  });
  assert.deepEqual(
    withoutOos.map((p) => p.id),
    ['p-same', 'p-feat']
  );

  // When stock enforcement is OFF, 0-stock items stay visible regardless of showOutOfStock
  const unenforced = getRelatedProducts(current, [current, otherFeatured, outOfStock, sameCat], {
    showOutOfStock: false,
    enforceStock: false,
    limit: 4,
  });
  assert.equal(unenforced.some((p) => p.id === 'p-oos'), true);
});

test('summarizeOrderItems totals quantities, slices visible rows, and formats CSV summary', () => {
  const items: OrderItem[] = [
    {
      productId: 'p1',
      productName: 'Banana Chips Bowl',
      sku: 'OM-1612',
      unitType: 'Carton',
      quantity: 4,
      unitPrice: 222,
      purchaseCost: 180,
      discountPercent: 0,
      lineTotal: 888,
      lineCost: 720,
    },
    {
      productId: 'p2',
      productName: 'Spicy Mixture',
      sku: 'OM-1613',
      unitType: 'Box',
      quantity: 6,
      unitPrice: 300,
      purchaseCost: 240,
      discountPercent: 0,
      lineTotal: 1800,
      lineCost: 1440,
    },
    {
      productId: 'p3',
      productName: 'Roasted Peanuts',
      sku: 'OM-1614',
      unitType: 'Packet',
      quantity: 10,
      unitPrice: 50,
      purchaseCost: 35,
      discountPercent: 0,
      lineTotal: 500,
      lineCost: 350,
    },
  ];

  const summary = summarizeOrderItems(items, 2);
  assert.equal(summary.itemCount, 3);
  assert.equal(summary.totalQuantity, 20);
  assert.equal(summary.visibleItems.length, 2);
  assert.equal(summary.hiddenCount, 1);
  assert.equal(
    summary.csvSummary,
    'Banana Chips Bowl x 4 Carton; Spicy Mixture x 6 Box; Roasted Peanuts x 10 Packet'
  );
});
