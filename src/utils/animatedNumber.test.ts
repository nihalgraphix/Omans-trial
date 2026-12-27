import test from 'node:test';
import assert from 'node:assert/strict';
import { formatAnimatedNumeric, parseNumericDisplay } from './animatedNumber';

test('parseNumericDisplay handles Indian currency, decimals, and percentages', () => {
  const inr = parseNumericDisplay('₹1,24,500.50');
  assert.ok(inr);
  assert.equal(inr.prefix, '₹');
  assert.equal(inr.value, 124500.5);
  assert.equal(inr.decimals, 2);
  assert.equal(inr.useGrouping, true);
  assert.equal(inr.locale, 'en-IN');
  assert.equal(formatAnimatedNumeric(inr, 124500.5), '₹1,24,500.50');

  const negInr = parseNumericDisplay('-₹320');
  assert.ok(negInr);
  assert.equal(negInr.prefix, '₹');
  assert.equal(negInr.value, -320);
  assert.equal(formatAnimatedNumeric(negInr, -320), '-₹320');

  const pct = parseNumericDisplay('18.4%');
  assert.ok(pct);
  assert.equal(pct.value, 18.4);
  assert.equal(pct.suffix, '%');
  assert.equal(formatAnimatedNumeric(pct, 9.2), '9.2%');

  const count = parseNumericDisplay('42');
  assert.ok(count);
  assert.equal(count.value, 42);
  assert.equal(formatAnimatedNumeric(count, 21), '21');
});

test('parseNumericDisplay skips non-KPI strings like dates, IDs, and multi-value strings', () => {
  assert.equal(parseNumericDisplay('2026-12-27'), null);
  assert.equal(parseNumericDisplay('ORD-2026-001'), null);
  assert.equal(parseNumericDisplay('3 / 12'), null);
  assert.equal(parseNumericDisplay('2h 15m'), null);
  assert.equal(parseNumericDisplay(''), null);
  assert.equal(parseNumericDisplay('Healthy'), null);
});
