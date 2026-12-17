import test from 'node:test';
import assert from 'node:assert/strict';
import { buildProductSharePayload, buildProductShareUrl } from './productShare';

test('buildProductShareUrl appends product query parameter cleanly and strips hashes', () => {
  assert.equal(
    buildProductShareUrl('prod-123', 'https://shop.omans.example/?foo=bar#section'),
    'https://shop.omans.example/?foo=bar&product=prod-123'
  );

  assert.equal(
    buildProductShareUrl('prod-999', 'https://shop.omans.example/?product=old-id'),
    'https://shop.omans.example/?product=prod-999'
  );
});

test('buildProductSharePayload formats brand title, price, unit, SKU, and URL', () => {
  const payload = buildProductSharePayload(
    {
      id: 'sku-42',
      name: 'Masala Banana Chips',
      sku: 'OM-042',
      unitType: 'Carton',
      wholesalePrice: 480,
    },
    {
      brandName: "Oman's",
      currencySymbol: '₹',
      baseHref: 'https://shop.omans.example/',
      unitPrice: 450,
    }
  );

  assert.equal(payload.title, "Masala Banana Chips — Oman's");
  assert.match(payload.text, /Masala Banana Chips/);
  assert.match(payload.text, /450/);
  assert.match(payload.text, /Carton/);
  assert.match(payload.text, /SKU OM-042/);
  assert.equal(payload.url, 'https://shop.omans.example/?product=sku-42');
});
