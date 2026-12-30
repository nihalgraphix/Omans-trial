import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeCartFlightArc,
  computeSpotlightCoords,
  computeThemeRevealRadius,
  resolveHeroSwipeDirection,
} from './interactiveMotion';

test('resolveHeroSwipeDirection respects distance and velocity thresholds', () => {
  assert.equal(resolveHeroSwipeDirection(-120, 0, 800), 1);
  assert.equal(resolveHeroSwipeDirection(120, 0, 800), -1);
  assert.equal(resolveHeroSwipeDirection(-25, -500, 800), 1);
  assert.equal(resolveHeroSwipeDirection(25, 500, 800), -1);
  assert.equal(resolveHeroSwipeDirection(-12, -100, 800), 0);
  assert.equal(resolveHeroSwipeDirection(10, 0, 800), 0);
});

test('resolveHeroSwipeDirection scales cleanly on narrow mobile viewports', () => {
  assert.equal(resolveHeroSwipeDirection(-50, 0, 360), 1);
  assert.equal(resolveHeroSwipeDirection(50, 0, 360), -1);
  assert.equal(resolveHeroSwipeDirection(-20, 0, 360), 0);
});

test('computeCartFlightArc calculates smooth elevated arc and bounded duration', () => {
  const arc = computeCartFlightArc(
    { left: 200, top: 600, width: 120, height: 40 },
    { left: 1280, top: 20, width: 38, height: 38 }
  );
  assert.ok(arc);
  assert.equal(arc.startX, 260);
  assert.equal(arc.startY, 620);
  assert.equal(arc.endX, 1299);
  assert.equal(arc.endY, 39);
  assert.ok(arc.controlY < arc.endY);
  assert.ok(arc.durationMs >= 420 && arc.durationMs <= 620);
});

test('computeCartFlightArc guards missing or degenerate rects', () => {
  assert.equal(computeCartFlightArc(null, { left: 10, top: 10, width: 20, height: 20 }), null);
  assert.equal(
    computeCartFlightArc(
      { left: 100, top: 100, width: 0, height: 40 },
      { left: 500, top: 20, width: 40, height: 40 }
    ),
    null
  );
  // Almost identical center should skip flying animation
  assert.equal(
    computeCartFlightArc(
      { left: 100, top: 100, width: 40, height: 40 },
      { left: 105, top: 104, width: 40, height: 40 }
    ),
    null
  );
});

test('computeSpotlightCoords clamps pointer positions within 0-100%', () => {
  const rect = { left: 100, top: 200, width: 200, height: 100 };
  assert.deepEqual(computeSpotlightCoords(200, 250, rect), { xPercent: 50, yPercent: 50 });
  assert.deepEqual(computeSpotlightCoords(50, 100, rect), { xPercent: 0, yPercent: 0 });
  assert.deepEqual(computeSpotlightCoords(500, 450, rect), { xPercent: 100, yPercent: 100 });
  assert.equal(computeSpotlightCoords(100, 200, { left: 0, top: 0, width: 0, height: 100 }), null);
});

test('computeThemeRevealRadius reaches farthest viewport corner', () => {
  assert.equal(computeThemeRevealRadius(0, 0, 300, 400), 500);
  assert.equal(computeThemeRevealRadius(150, 200, 300, 400), 250);
  assert.equal(computeThemeRevealRadius(1400, 40, 1440, 900), Math.ceil(Math.hypot(1400, 860)));
});
