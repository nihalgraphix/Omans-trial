import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeStaggerDelay,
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

  await t.test('computeStaggerDelay caps long list animations to keep responsiveness crisp', () => {
    assert.equal(computeStaggerDelay(-1), 0);
    assert.equal(computeStaggerDelay(0), 0);
    assert.equal(computeStaggerDelay(1, 0.03, 0.2), 0.03);
    assert.equal(computeStaggerDelay(5, 0.03, 0.2), 0.15);
    assert.equal(computeStaggerDelay(50, 0.03, 0.2), 0.2);
  });

  await t.test('shouldPreventSmoothScrollNode protects modals, inputs, and scrollable inner panes', () => {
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
