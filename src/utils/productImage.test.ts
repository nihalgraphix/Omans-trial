import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_PRODUCT_IMAGE_LENGTH,
  computeFitDimensions,
  formatProductImageBadge,
  validateProductImageUrl,
} from './productImage';

test('Product image utilities', async (t) => {
  await t.test('accepts empty, https URLs, local asset paths, and valid base64 image uploads', () => {
    assert.deepEqual(validateProductImageUrl(''), {
      valid: true,
      normalized: '',
      sourceType: 'none',
    });

    const httpsRes = validateProductImageUrl('  https://cdn.example.com/products/oil-15l.jpg?v=2  ');
    assert.equal(httpsRes.valid, true);
    assert.equal(httpsRes.sourceType, 'url');
    assert.equal(httpsRes.normalized, 'https://cdn.example.com/products/oil-15l.jpg?v=2');

    const localRes = validateProductImageUrl('/assets/products/basmati.png');
    assert.equal(localRes.valid, true);
    assert.equal(localRes.sourceType, 'url');

    const dataRes = validateProductImageUrl('data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==');
    assert.equal(dataRes.valid, true);
    assert.equal(dataRes.sourceType, 'upload');
  });

  await t.test('rejects unsafe protocols, invalid strings, and oversized data URLs', () => {
    assert.equal(validateProductImageUrl('javascript:alert(1)').valid, false);
    assert.equal(validateProductImageUrl('data:text/html;base64,PHNjcmlwdD4=').valid, false);
    assert.equal(validateProductImageUrl('not-a-valid-url').valid, false);

    const oversized = `data:image/jpeg;base64,${'A'.repeat(MAX_PRODUCT_IMAGE_LENGTH)}`;
    assert.equal(validateProductImageUrl(oversized).valid, false);
  });

  await t.test('preserves aspect ratio when computing fit dimensions', () => {
    assert.deepEqual(computeFitDimensions(1600, 800, 800), { width: 800, height: 400 });
    assert.deepEqual(computeFitDimensions(600, 1200, 800), { width: 400, height: 800 });
    assert.deepEqual(computeFitDimensions(400, 300, 800), { width: 400, height: 300 });
  });

  await t.test('formats human-readable image source badges', () => {
    assert.equal(formatProductImageBadge(''), 'No image');
    assert.equal(formatProductImageBadge('https://example.com/a.png'), 'Image URL');
    const approx12KbBase64 = `data:image/jpeg;base64,${'A'.repeat(16384)}`;
    assert.equal(formatProductImageBadge(approx12KbBase64), 'Uploaded · 12 KB');
  });
});
