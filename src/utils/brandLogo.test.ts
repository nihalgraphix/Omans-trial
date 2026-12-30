import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_BRAND_LOGO_URL,
  getBrandMonogram,
  MAX_LOGO_DATA_URL_CHARS,
  normalizeBrandName,
  normalizeBrandTagline,
  parseBrandCache,
  resolveBrandLogoUrl,
  serializeBrandCache,
  validateBrandLogoUrl,
} from './brandLogo';

test('Brand logo utilities', async (t) => {
  await t.test('generates crisp two-letter monograms from brand names', () => {
    assert.equal(getBrandMonogram("Oman's"), 'OM');
    assert.equal(getBrandMonogram('Al Noor Foods'), 'AN');
    assert.equal(getBrandMonogram('  '), 'OM');
  });

  await t.test('normalizes legacy OMANS and Verve Wholesale brand names to Oman\'s', () => {
    assert.equal(normalizeBrandName('OMANS'), "Oman's");
    assert.equal(normalizeBrandName('omans'), "Oman's");
    assert.equal(normalizeBrandName('Verve Wholesale'), "Oman's");
    assert.equal(normalizeBrandName(''), "Oman's");
    assert.equal(normalizeBrandName("Oman's Foods"), "Oman's Foods");
  });

  await t.test('accepts empty, https, local path, and valid base64 image logo URLs', () => {
    assert.deepEqual(validateBrandLogoUrl(''), { valid: true, normalized: '' });
    assert.equal(validateBrandLogoUrl('https://cdn.example.com/logo.png').valid, true);
    assert.equal(validateBrandLogoUrl('/assets/logo.svg').valid, true);
    assert.equal(validateBrandLogoUrl('data:image/png;base64,iVBORw0KGgo=').valid, true);
    assert.equal(validateBrandLogoUrl('data:image/svg+xml;base64,PHN2Zz4=').valid, true);
  });

  await t.test('rejects unsafe schemes, malformed URLs, and oversized uploads', () => {
    assert.equal(validateBrandLogoUrl('javascript:alert(1)').valid, false);
    assert.equal(validateBrandLogoUrl('not-a-valid-url').valid, false);
    assert.equal(validateBrandLogoUrl('data:text/plain;base64,aGVsbG8=').valid, false);
    const oversized = 'data:image/png;base64,' + 'A'.repeat(MAX_LOGO_DATA_URL_CHARS + 50);
    assert.equal(validateBrandLogoUrl(oversized).valid, false);
  });

  await t.test('serializes and safely parses cached brand identity for instant loading screens', () => {
    const raw = serializeBrandCache({
      logoUrl: 'data:image/png;base64,iVBORw0KGgo=',
      brandName: "Oman's Foods",
      tagline: 'Wholesale Distribution',
      accentColor: '#1F6FEB',
    });
    const parsed = parseBrandCache(raw);
    assert.deepEqual(parsed, {
      logoUrl: 'data:image/png;base64,iVBORw0KGgo=',
      brandName: "Oman's Foods",
      tagline: 'Wholesale Distribution',
      accentColor: '#1F6FEB',
    });

    // Strips unsafe logo URLs and upgrades legacy OMANS brand cache to Oman's
    const tampered = JSON.stringify({
      logoUrl: 'javascript:alert(1)',
      brandName: 'OMANS',
      tagline: 'Foods',
    });
    const parsedTampered = parseBrandCache(tampered);
    assert.equal(parsedTampered?.logoUrl, '');
    assert.equal(parsedTampered?.brandName, "Oman's");

    // Handles malformed JSON safely
    assert.equal(parseBrandCache('{not-json'), null);
    assert.equal(parseBrandCache(null), null);
  });

  await t.test('falls back to the Oman\'s Foods & Beverages default logo and normalizes Food Products taglines', () => {
    assert.equal(DEFAULT_BRAND_LOGO_URL, '/brand-logo.png');
    assert.equal(resolveBrandLogoUrl(''), DEFAULT_BRAND_LOGO_URL);
    assert.equal(resolveBrandLogoUrl('   '), DEFAULT_BRAND_LOGO_URL);
    assert.equal(resolveBrandLogoUrl('javascript:alert(1)'), DEFAULT_BRAND_LOGO_URL);
    assert.equal(
      resolveBrandLogoUrl('/assets/aistudio/Oman_s_Foods___Beverages_Logo-Photoroom_8919ecc3.png'),
      DEFAULT_BRAND_LOGO_URL
    );
    assert.equal(
      resolveBrandLogoUrl('/src/assets/images/Oman’s Foods & Beverages Logo-Photoroom.png'),
      DEFAULT_BRAND_LOGO_URL
    );
    assert.equal(
      resolveBrandLogoUrl('https://cdn.example.com/custom.png'),
      'https://cdn.example.com/custom.png'
    );
    assert.equal(
      normalizeBrandTagline('Food Products & Direct Trade Distribution'),
      'Foods & Beverages & Direct Trade Distribution'
    );
  });
});
