import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeSectionStaggerMs,
  computeStaggerDelay,
  getLiquidTransitionPreset,
  liquidScrollEase,
  shouldPreventSmoothScrollNode,
} from './liquidMotion';

test('Liquid Motion & Smooth Scroll utilities', async (t) => {
  await t.test('liquidScrollEase is monotonic and bounded within [0, 1]', () => {
    assert.equal(liquidScrollEase(-0.5), 0);
    assert.equal(liquidScrollEase(0), 0);
    assert.equal(liquidScrollEase(1), 1);
    assert.equal(liquidScrollEase(2), 1);

    let prev = 0;
    for (let i = 1; i <= 10; i++) {
      const val = liquidScrollEase(i / 10);
      assert.ok(val >= prev && val <= 1, `expected monotonic easing at ${i / 10}`);
      prev = val;
    }
    // Exponential ease-out accelerates early (>0.95 by halfway)
    assert.ok(liquidScrollEase(0.5) > 0.95);
  });

  await t.test('computeStaggerDelay and computeSectionStaggerMs cap long lists to stay snappy', () => {
    assert.equal(computeStaggerDelay(-1), 0);
    assert.equal(computeStaggerDelay(0), 0);
    assert.equal(computeStaggerDelay(1, 0.03, 0.2), 0.03);
    assert.equal(computeStaggerDelay(5, 0.03, 0.2), 0.15);
    assert.equal(computeStaggerDelay(50, 0.03, 0.2), 0.2);

    assert.equal(computeSectionStaggerMs(-2), 0);
    assert.equal(computeSectionStaggerMs(0), 0);
    assert.equal(computeSectionStaggerMs(3, 32, 192), 96);
    assert.equal(computeSectionStaggerMs(20, 32, 192), 192);
  });

  await t.test('getLiquidTransitionPreset returns fast, compositor-friendly timings across all layers', () => {
    for (const kind of ['page', 'tab', 'card', 'modal'] as const) {
      const preset = getLiquidTransitionPreset(kind);
      assert.ok(preset.durationMs > 0 && preset.durationMs <= 300, `${kind} duration within 300ms`);
      assert.ok(preset.offsetY >= 0 && preset.offsetY <= 20, `${kind} offset restrained`);
      assert.ok(preset.scaleFrom >= 0.95 && preset.scaleFrom <= 1, `${kind} scale subtle`);
    }
  });

  await t.test('shouldPreventSmoothScrollNode protects modals, inputs, Google Maps, and scrollable inner panes', () => {
    assert.equal(shouldPreventSmoothScrollNode(null), false);
    assert.equal(
      shouldPreventSmoothScrollNode({
        getAttribute: (name) => (name === 'data-lenis-prevent' ? '' : null),
      }),
      true
    );
    assert.equal(
      shouldPreventSmoothScrollNode({
        getAttribute: (name) => (name === 'role' ? 'dialog' : null),
      }),
      true
    );
    assert.equal(
      shouldPreventSmoothScrollNode({
        getAttribute: (name) => (name === 'role' ? 'application' : null),
      }),
      true
    );
    assert.equal(
      shouldPreventSmoothScrollNode({
        tagName: 'DIV',
        className: 'gm-style custom-map-layer',
      }),
      true
    );
    assert.equal(shouldPreventSmoothScrollNode({ tagName: 'TEXTAREA' }), true);
    assert.equal(shouldPreventSmoothScrollNode({ tagName: 'SELECT' }), true);
    assert.equal(
      shouldPreventSmoothScrollNode({
        tagName: 'DIV',
        overflowY: 'auto',
        scrollHeight: 600,
        clientHeight: 300,
      }),
      true
    );
    assert.equal(
      shouldPreventSmoothScrollNode({
        tagName: 'DIV',
        overflowY: 'auto',
        scrollHeight: 300,
        clientHeight: 300,
      }),
      false
    );
  });
});
