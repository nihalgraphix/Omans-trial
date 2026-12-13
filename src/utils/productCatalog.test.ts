import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampOrderQuantity,
  getProductGalleryImages,
  getRelatedProducts,
} from './productCatalog';
import { Product } from '../types';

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

test('clampOrderQuantity bounds requested quantities safely to stock limits', () => {
  assert.equal(clampOrderQuantity(5, 10), 5);
  assert.equal(clampOrderQuantity(0, 10), 1);
  assert.equal(clampOrderQuantity(-4, 10), 1);
  assert.equal(clampOrderQuantity(99, 10), 10);
  assert.equal(clampOrderQuantity(2.9, 10), 2);
  assert.equal(clampOrderQuantity(3, 0), 0);
});

test('getRelatedProducts prioritizes same category, excludes archived/disabled/self, and respects showOutOfStock', () => {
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
});
