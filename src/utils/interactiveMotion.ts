export interface Point2D {
  x: number;
  y: number;
}

export interface RectLike {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface CartFlightArc {
  startX: number;
  startY: number;
  controlX: number;
  controlY: number;
  endX: number;
  endY: number;
  durationMs: number;
}

export interface SpotlightCoords {
  xPercent: number;
  yPercent: number;
}

/**
 * Determines whether a horizontal pointer/touch drag gesture should advance or
 * rewind the hero carousel slide based on drag distance and release velocity.
 * Returns 1 for next slide, -1 for previous slide, or 0 to snap back.
 */
export function resolveHeroSwipeDirection(
  deltaX: number,
  velocityX: number,
  containerWidth: number
): -1 | 0 | 1 {
  if (!Number.isFinite(deltaX) || !Number.isFinite(velocityX)) return 0;
  const safeWidth = Number.isFinite(containerWidth) && containerWidth > 0 ? containerWidth : 360;
  const distanceThreshold = Math.min(72, Math.max(36, safeWidth * 0.12));
  const velocityThreshold = 420;

  if (deltaX <= -distanceThreshold || (deltaX <= -18 && velocityX <= -velocityThreshold)) {
    return 1;
  }
  if (deltaX >= distanceThreshold || (deltaX >= 18 && velocityX >= velocityThreshold)) {
    return -1;
  }
  return 0;
}

/**
 * Computes a gentle upward arc between an Add-to-Cart source rect and the
 * currently visible cart trigger rect so the flying thumbnail reads clearly
 * without obstructing content or lingering too long.
 */
export function computeCartFlightArc(
  source: RectLike | null | undefined,
  target: RectLike | null | undefined
): CartFlightArc | null {
  if (!source || !target) return null;
  if (
    !Number.isFinite(source.left) ||
    !Number.isFinite(source.top) ||
    !Number.isFinite(target.left) ||
    !Number.isFinite(target.top) ||
    source.width <= 0 ||
    source.height <= 0 ||
    target.width <= 0 ||
    target.height <= 0
  ) {
    return null;
  }

  const startX = source.left + source.width / 2;
  const startY = source.top + source.height / 2;
  const endX = target.left + target.width / 2;
  const endY = target.top + target.height / 2;

  const dx = endX - startX;
  const dy = endY - startY;
  const distance = Math.hypot(dx, dy);

  if (distance < 16) return null;

  // Lift the arc slightly higher when travelling upward toward the desktop header,
  // or gently bow outward when travelling downward toward the mobile bottom dock.
  const arcLift = Math.min(130, Math.max(46, distance * 0.22));
  const controlX = (startX + endX) / 2;
  const controlY = Math.min(startY, endY) - arcLift;

  const durationMs = Math.round(Math.min(620, Math.max(420, 340 + distance * 0.24)));

  return {
    startX,
    startY,
    controlX,
    controlY,
    endX,
    endY,
    durationMs,
  };
}

/**
 * Normalizes pointer coordinates relative to an element's bounding rect into
 * clamped percentage values [0, 100] for GPU-only CSS radial spotlight lighting.
 */
export function computeSpotlightCoords(
  clientX: number,
  clientY: number,
  rect: RectLike | null | undefined
): SpotlightCoords | null {
  if (!rect || rect.width <= 0 || rect.height <= 0) return null;
  if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) return null;

  const rawX = ((clientX - rect.left) / rect.width) * 100;
  const rawY = ((clientY - rect.top) / rect.height) * 100;

  return {
    xPercent: Math.round(Math.min(100, Math.max(0, rawX)) * 10) / 10,
    yPercent: Math.round(Math.min(100, Math.max(0, rawY)) * 10) / 10,
  };
}

/**
 * Computes the radius needed for a circular View Transition reveal originating
 * at (originX, originY) to cover the farthest corner of the viewport.
 */
export function computeThemeRevealRadius(
  originX: number,
  originY: number,
  viewportWidth: number,
  viewportHeight: number
): number {
  const safeW = Math.max(1, Number.isFinite(viewportWidth) ? viewportWidth : 1);
  const safeH = Math.max(1, Number.isFinite(viewportHeight) ? viewportHeight : 1);
  const clampedX = Math.min(safeW, Math.max(0, Number.isFinite(originX) ? originX : safeW / 2));
  const clampedY = Math.min(safeH, Math.max(0, Number.isFinite(originY) ? originY : safeH / 2));

  const maxX = Math.max(clampedX, safeW - clampedX);
  const maxY = Math.max(clampedY, safeH - clampedY);

  return Math.ceil(Math.hypot(maxX, maxY));
}

/**
 * Safe runtime check for user reduced-motion preference that also returns false
 * cleanly in non-browser environments (SSR / Node unit tests).
 */
export function prefersReducedMotionNow(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
