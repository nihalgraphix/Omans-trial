import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeAccentTokens,
  darkenHex,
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

  await t.test('generates complete accent token suite including darkened hover and rgba soft/ring', () => {
    const tokens = computeAccentTokens('#059669');
    assert.equal(tokens.accent, '#059669');
    assert.equal(tokens.accentHover, darkenHex('#059669', 0.14));
    assert.equal(tokens.accentSoft, 'rgba(5, 150, 105, 0.12)');
    assert.equal(tokens.accentRing, 'rgba(5, 150, 105, 0.30)');
    assert.equal(tokens.accentForeground, '#FFFFFF');
  });
});
