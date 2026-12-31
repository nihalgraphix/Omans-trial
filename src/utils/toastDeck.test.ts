import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDeckSlotStyle,
  computeRubberBandOffset,
  computeSwipeDismissTarget,
  evaluateSwipeDismiss,
  resolveSwipeAxis,
} from './toastDeck';

test('computeDeckSlotStyle layers newest toast on top and tucks older ones underneath', () => {
  const front = computeDeckSlotStyle(0);
  const second = computeDeckSlotStyle(1);
  const third = computeDeckSlotStyle(2);
  const hidden = computeDeckSlotStyle(3);

  assert.equal(front.y, 0);
  assert.equal(front.scale, 1);
  assert.equal(front.opacity, 1);
  assert.equal(front.interactive, true);
  assert.ok(front.zIndex > second.zIndex);

  assert.equal(front.contentOpacity, 1);
  assert.ok(second.y > front.y);
  assert.ok(second.scale < front.scale);
  assert.equal(second.interactive, false);
  assert.equal(second.contentOpacity, 0);
  assert.ok(second.zIndex > third.zIndex);

  assert.ok(third.y > second.y);
  assert.ok(third.scale < second.scale);
  assert.equal(third.interactive, false);

  assert.equal(hidden.opacity, 0);
  assert.equal(hidden.contentOpacity, 0);
  assert.equal(hidden.interactive, false);
});

test('resolveSwipeAxis respects dead-zone and locks horizontal vs vertical gestures', () => {
  assert.equal(resolveSwipeAxis(3, 2), 'none');
  assert.equal(resolveSwipeAxis(18, 6), 'x');
  assert.equal(resolveSwipeAxis(-14, 14), 'x');
  assert.equal(resolveSwipeAxis(4, -16), 'y');
  assert.equal(resolveSwipeAxis(0, 12), 'y');
});

test('computeRubberBandOffset passes upward drag through and resists downward pull', () => {
  assert.equal(computeRubberBandOffset(-40), -40);
  assert.equal(computeRubberBandOffset(0), 0);
  const resisted = computeRubberBandOffset(100);
  assert.ok(resisted > 0 && resisted < 25);
});

test('evaluateSwipeDismiss detects left, right, and upward dismissal by distance or velocity', () => {
  // Distance thresholds
  assert.equal(
    evaluateSwipeDismiss({ dx: 92, dy: 4, velocityX: 0.1, velocityY: 0, axis: 'x' }),
    'right'
  );
  assert.equal(
    evaluateSwipeDismiss({ dx: -85, dy: 0, velocityX: -0.1, velocityY: 0, axis: 'x' }),
    'left'
  );
  assert.equal(
    evaluateSwipeDismiss({ dx: 2, dy: -52, velocityX: 0, velocityY: -0.1, axis: 'y' }),
    'up'
  );

  // Fast flick velocity thresholds
  assert.equal(
    evaluateSwipeDismiss({ dx: 36, dy: 0, velocityX: 0.62, velocityY: 0, axis: 'x' }),
    'right'
  );
  assert.equal(
    evaluateSwipeDismiss({ dx: -34, dy: 0, velocityX: -0.58, velocityY: 0, axis: 'x' }),
    'left'
  );
  assert.equal(
    evaluateSwipeDismiss({ dx: 0, dy: -22, velocityX: 0, velocityY: -0.5, axis: 'y' }),
    'up'
  );

  // Insufficient drag or downward drag snaps back
  assert.equal(
    evaluateSwipeDismiss({ dx: 40, dy: 0, velocityX: 0.1, velocityY: 0, axis: 'x' }),
    null
  );
  assert.equal(
    evaluateSwipeDismiss({ dx: 0, dy: 65, velocityX: 0, velocityY: 0.8, axis: 'y' }),
    null
  );
  assert.equal(
    evaluateSwipeDismiss({ dx: 0, dy: 0, velocityX: 0, velocityY: 0, axis: 'none' }),
    null
  );
});

test('computeSwipeDismissTarget produces off-screen targets for each direction', () => {
  const right = computeSwipeDismissTarget('right', 390);
  const left = computeSwipeDismissTarget('left', 390);
  const up = computeSwipeDismissTarget('up', 390);

  assert.ok(right.x >= 450 && right.opacity === 0 && right.rotate > 0);
  assert.ok(left.x <= -450 && left.opacity === 0 && left.rotate < 0);
  assert.ok(up.y < -100 && up.x === 0 && up.opacity === 0);
});
