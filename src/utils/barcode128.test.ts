import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addMonthsToDateKey,
  createStickerDraft,
  DEFAULT_STICKER_ADDRESS,
  DEFAULT_STICKER_PHONE,
  encodeCode128B,
  formatStickerDate,
  formatStickerPriceDisplay,
  normalizeCode128Input,
} from './barcode128';
import type { Product } from '../types';

const sampleProduct: Product = {
  id: 'prod-1',
  name: 'Oman Roasted Cashews 500g',
  sku: 'OM-CAS-500',
  barcode: '8901234500112',
  categoryId: 'cat-1',
  categoryName: 'Dry Fruits',
  unitType: 'Packet',
  purchaseCost: 300,
  wholesalePrice: 420,
  availableStock: 50,
  reservedStock: 0,
  minStockLevel: 10,
  expiryDate: '2027-06-15',
  enabled: true,
  featured: false,
  archived: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

test('encodeCode128B encodes valid Start-B, modulo-103 checksum, and Stop pattern', () => {
  const result = encodeCode128B('8901234500112');
  assert.equal(result.encodedText, '8901234500112');
  // 1 (Start) + 13 chars + 1 (Checksum) + 1 (Stop) => 15 * 11 + 13 = 178 modules
  assert.equal(result.totalModules, 15 * 11 + 13);
  assert.equal(result.binary.length, result.totalModules);
  assert.ok(result.binary.startsWith('11010010000')); // Start B = 211214 -> 11010010000
  assert.ok(result.binary.endsWith('1100011101011')); // Stop = 2331112
  assert.ok(result.checksum >= 0 && result.checksum < 103);
  assert.equal(
    result.bars.reduce((sum, b) => sum + b.w, 0),
    result.binary.split('').filter((ch) => ch === '1').length
  );
});

test('normalizeCode128Input strips non-ASCII characters and falls back cleanly when blank', () => {
  assert.equal(normalizeCode128Input('  SKU₹101  '), 'SKU101');
  assert.equal(normalizeCode128Input('   '), 'OMANS-001');
});

test('createStickerDraft pre-fills Oman’s default Cochin address, phone, barcode, price, and dates', () => {
  const fixedNow = new Date(2026, 11, 15, 10, 0, 0);
  const draft = createStickerDraft(sampleProduct, undefined, fixedNow);

  assert.equal(draft.productName, 'Oman Roasted Cashews 500g');
  assert.equal(draft.barcodeValue, '8901234500112');
  assert.equal(draft.skuLabel, 'OM-CAS-500');
  assert.equal(draft.priceText, '420');
  assert.equal(draft.unitLabel, 'Packet');
  assert.equal(draft.packedDate, '2026-12-15');
  assert.equal(draft.expiryDate, '2027-06-15');
  assert.equal(draft.address, DEFAULT_STICKER_ADDRESS);
  assert.equal(draft.phone, DEFAULT_STICKER_PHONE);
  assert.equal(DEFAULT_STICKER_PHONE, '9895673344');
});

test('createStickerDraft falls back to SKU when product barcode is missing', () => {
  const noBarcodeProduct: Product = { ...sampleProduct, barcode: '' };
  const draft = createStickerDraft(noBarcodeProduct, undefined, new Date(2026, 11, 15));
  assert.equal(draft.barcodeValue, 'OM-CAS-500');
});

test('addMonthsToDateKey, formatStickerDate, and formatStickerPriceDisplay format sticker metadata accurately', () => {
  assert.equal(addMonthsToDateKey('2026-12-15', 6), '2027-06-15');
  assert.equal(addMonthsToDateKey('2026-12-15', 12), '2027-12-15');
  assert.match(formatStickerDate('2026-12-15'), /15.*Dec.*2026/i);
  assert.equal(formatStickerDate(''), '—');
  assert.equal(formatStickerPriceDisplay('420', '₹', 'Packet'), '₹ 420 / Packet');
  assert.equal(formatStickerPriceDisplay('420.5', '₹'), '₹ 420.50');
});
