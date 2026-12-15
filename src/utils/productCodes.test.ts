import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildProductCodesCsvData,
  computeProductCodeStats,
  filterAndSortProductCodes,
} from './productCodes';
import { Product } from '../types';

const catalog: Product[] = [
  {
    id: 'p1',
    name: 'Cardamom Tea 1kg',
    sku: 'OMN-TEA-010',
    barcode: '890100000010',
    categoryId: 'cat-bev',
    categoryName: 'Beverages',
    unitType: 'Pack',
    purchaseCost: 150,
    wholesalePrice: 220,
    availableStock: 40,
    reservedStock: 0,
    minStockLevel: 10,
    enabled: true,
    featured: false,
    archived: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'p2',
    name: 'Khalas Dates Carton',
    sku: 'OMN-DAT-002',
    barcode: '',
    categoryId: 'cat-food',
    categoryName: 'Dates & Dry Fruits',
    unitType: 'Carton',
    purchaseCost: 400,
    wholesalePrice: 540,
    availableStock: 12,
    reservedStock: 0,
    minStockLevel: 5,
    enabled: true,
    featured: false,
    archived: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'p3',
    name: 'Legacy Spice Pack',
    sku: 'OMN-TEA-010',
    barcode: '890100000099',
    categoryId: 'cat-food',
    categoryName: 'Dates & Dry Fruits',
    unitType: 'Box',
    purchaseCost: 80,
    wholesalePrice: 120,
    availableStock: 0,
    reservedStock: 0,
    minStockLevel: 2,
    enabled: false,
    featured: false,
    archived: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];

test('computeProductCodeStats accurately counts SKUs, barcodes, missing barcodes, and duplicates', () => {
  const stats = computeProductCodeStats(catalog);
  assert.equal(stats.totalProducts, 3);
  assert.equal(stats.activeProducts, 2);
  assert.equal(stats.codedSkuCount, 3);
  assert.equal(stats.barcodeAssignedCount, 2);
  assert.equal(stats.missingBarcodeCount, 1);
  assert.deepEqual(stats.duplicateSkus, ['OMN-TEA-010']);
});

test('filterAndSortProductCodes filters by search, category, missing_barcode, and sorts by SKU or price', () => {
  const bySku = filterAndSortProductCodes(catalog, { sortBy: 'sku' });
  assert.equal(bySku[0].sku, 'OMN-DAT-002');

  const missingBc = filterAndSortProductCodes(catalog, { statusFilter: 'missing_barcode' });
  assert.equal(missingBc.length, 1);
  assert.equal(missingBc[0].id, 'p2');

  const searchBarcode = filterAndSortProductCodes(catalog, { search: '890100000010' });
  assert.equal(searchBarcode.length, 1);
  assert.equal(searchBarcode[0].id, 'p1');

  const byPrice = filterAndSortProductCodes(catalog, { categoryId: 'cat-food', sortBy: 'price' });
  assert.deepEqual(
    byPrice.map((p) => p.id),
    ['p2', 'p3']
  );
});

test('buildProductCodesCsvData returns aligned headers and rows', () => {
  const csv = buildProductCodesCsvData(catalog);
  assert.equal(csv.headers.length, 8);
  assert.equal(csv.rows.length, 3);
  assert.equal(csv.rows[0][0], 'OMN-TEA-010');
  assert.equal(csv.rows[2][7], 'Archived');
});
