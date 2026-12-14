import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeAccentTokens,
  darkenHex,
  getChartPalette,
  getContrastingForeground,
  normalizeHexColor,
} from './themeColor';

test('Accent Color & Contrast Theme Engine', async (t) => {
  await t.test('normalizes 3-digit, 6-digit, and invalid hex values safely', () => {
    assert.equal(normalizeHexColor('#0f766e'), '#0F766E');
    assert.equal(normalizeHexColor('abc'), '#AABBCC');
    assert.equal(normalizeHexColor('not-a-color'), '#2563EB');
    assert.equal(normalizeHexColor(undefined), '#2563EB');
  });

  await t.test('computes WCAG contrasting foreground text for dark vs bright accents', () => {
    assert.equal(getContrastingForeground('#2563EB'), '#FFFFFF');
    assert.equal(getContrastingForeground('#17191C'), '#FFFFFF');
    assert.equal(getContrastingForeground('#FACC15'), '#101114');
    assert.equal(getContrastingForeground('#E2E8F0'), '#101114');
  });

  await t.test('generates complete accent token suite including darkened hover and rgba soft/ring/border', () => {
    const tokens = computeAccentTokens('#059669');
    assert.equal(tokens.accent, '#059669');
    assert.equal(tokens.accentHover, darkenHex('#059669', 0.14));
    assert.equal(tokens.accentSoft, 'rgba(5, 150, 105, 0.12)');
    assert.equal(tokens.accentRing, 'rgba(5, 150, 105, 0.30)');
    assert.equal(tokens.accentBorder, 'rgba(5, 150, 105, 0.28)');
    assert.equal(tokens.accentRgb, '5, 150, 105');
    assert.equal(tokens.accentForeground, '#FFFFFF');
  });

  await t.test('builds chart series palette led by the active executive accent color', () => {
    const palette = getChartPalette('#dc2626');
    assert.equal(palette[0], '#DC2626');
    assert.equal(palette[3], darkenHex('#DC2626', 0.24));
    assert.ok(palette.length >= 6);
  });
});
