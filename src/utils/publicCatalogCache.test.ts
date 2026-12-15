import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_PUBLIC_CATALOG_CACHE_CHARS,
  parsePublicCatalogCache,
  serializePublicCatalogCache,
} from './publicCatalogCache';
import type { Category, Product } from '../types';

const makeCategory = (overrides: Partial<Category> = {}): Category => ({
  id: 'cat-1',
  name: 'Beverages',
  slug: 'beverages',
  description: 'Cold & hot drinks',
  active: true,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  ...overrides,
});

const makeProduct = (overrides: Partial<Product> = {}): Product => ({
  id: 'prod-1',
  name: 'Sparkling Citrus',
  sku: 'SC-01',
  categoryId: 'cat-1',
  categoryName: 'Beverages',
  wholesalePrice: 450,
  purchaseCost: 320,
  unitType: 'Case',
  availableStock: 25,
  reservedStock: 0,
  minStockLevel: 5,
  enabled: true,
  featured: false,
  archived: false,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  ...overrides,
});

test('publicCatalogCache utilities', async (t) => {
  await t.test('filters out inactive categories and disabled or archived products', () => {
    const raw = serializePublicCatalogCache({
      categories: [
        makeCategory({ id: 'c1', active: true }),
        makeCategory({ id: 'c2', active: false }),
      ],
      products: [
        makeProduct({ id: 'p1', enabled: true, archived: false }),
        makeProduct({ id: 'p2', enabled: false, archived: false }),
        makeProduct({ id: 'p3', enabled: true, archived: true }),
      ],
      updatedAt: 1700000000000,
    });

    const parsed = parsePublicCatalogCache(raw);
    assert.ok(parsed);
    assert.deepEqual(
      parsed.categories.map((c) => c.id),
      ['c1']
    );
    assert.deepEqual(
      parsed.products.map((p) => p.id),
      ['p1']
    );
    assert.equal(parsed.updatedAt, 1700000000000);
  });

  await t.test('strips oversized inline base64 images to stay within localStorage size budget', () => {
    const hugeImage = 'data:image/png;base64,' + 'A'.repeat(120_000);
    const raw = serializePublicCatalogCache({
      categories: [makeCategory({ id: 'c1', imageUrl: hugeImage })],
      products: [
        makeProduct({
          id: 'p1',
          imageUrl: hugeImage,
          images: [hugeImage, 'https://cdn.example.com/photo.jpg'],
        }),
      ],
    });

    assert.ok(raw.length <= MAX_PUBLIC_CATALOG_CACHE_CHARS);
    const parsed = parsePublicCatalogCache(raw);
    assert.ok(parsed);
    assert.equal(parsed.categories[0].imageUrl, '');
    assert.equal(parsed.products[0].imageUrl, '');
    assert.deepEqual(parsed.products[0].images, ['https://cdn.example.com/photo.jpg']);
  });

  await t.test('handles malformed or missing cache safely', () => {
    assert.equal(parsePublicCatalogCache(null), null);
    assert.equal(parsePublicCatalogCache(''), null);
    assert.equal(parsePublicCatalogCache('{broken-json'), null);
  });
});
