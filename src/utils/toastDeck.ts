export type SwipeAxis = 'none' | 'x' | 'y';
export type SwipeDismissDirection = 'left' | 'right' | 'up';

export interface DeckSlotStyle {
  y: number;
  scale: number;
  opacity: number;
  zIndex: number;
  interactive: boolean;
  /** Reduces text bleed-through on buried cards while preserving the peeked glass edge. */
  contentOpacity: number;
}

/**
 * Computes layered deck transforms where depth 0 is the newest frontmost notification
 * and older notifications tuck cleanly behind it instead of stacking vertically.
 */
export function computeDeckSlotStyle(depth: number): DeckSlotStyle {
  const safeDepth = Number.isFinite(depth) ? Math.max(0, Math.floor(depth)) : 0;

  if (safeDepth === 0) {
    return {
      y: 0,
      scale: 1,
      opacity: 1,
      zIndex: 40,
      interactive: true,
      contentOpacity: 1,
    };
  }
  if (safeDepth === 1) {
    return {
      y: 10,
      scale: 0.952,
      opacity: 0.94,
      zIndex: 30,
      interactive: false,
      contentOpacity: 0,
    };
  }
  if (safeDepth === 2) {
    return {
      y: 19,
      scale: 0.905,
      opacity: 0.78,
      zIndex: 20,
      interactive: false,
      contentOpacity: 0,
    };
  }
  return {
    y: 25,
    scale: 0.86,
    opacity: 0,
    zIndex: 10,
    interactive: false,
    contentOpacity: 0,
  };
}

/**
 * Locks swipe gesture tracking to horizontal (left/right) or upward vertical dismissal
 * once pointer movement crosses the dead-zone threshold.
 */
export function resolveSwipeAxis(
  dx: number,
  dy: number,
  lockThreshold = 8
): SwipeAxis {
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  if (absX < lockThreshold && absY < lockThreshold) {
    return 'none';
  }
  if (absX >= absY) {
    return 'x';
  }
  return 'y';
}

/**
 * Applies soft rubber-band resistance when dragging downward so the notification feels
 * tethered rather than sliding down over page content.
 */
export function computeRubberBandOffset(dy: number): number {
  if (!Number.isFinite(dy)) return 0;
  if (dy <= 0) return dy;
  return Math.round(dy * 0.18 * 100) / 100;
}

export interface SwipeDismissParams {
  dx: number;
  dy: number;
  velocityX: number; // px per ms
  velocityY: number; // px per ms
  axis: SwipeAxis;
  horizontalDistanceThreshold?: number;
  horizontalVelocityThreshold?: number;
  upwardDistanceThreshold?: number;
  upwardVelocityThreshold?: number;
}

/**
 * Determines whether releasing a swipe gesture should dismiss the live notification
 * left, right, or upward based on distance and flick velocity.
 */
export function evaluateSwipeDismiss(params: SwipeDismissParams): SwipeDismissDirection | null {
  const {
    dx,
    dy,
    velocityX,
    velocityY,
    axis,
    horizontalDistanceThreshold = 80,
    horizontalVelocityThreshold = 0.45,
    upwardDistanceThreshold = 46,
    upwardVelocityThreshold = 0.38,
  } = params;

  if (axis === 'x') {
    if (dx >= horizontalDistanceThreshold || (velocityX >= horizontalVelocityThreshold && dx >= 28)) {
      return 'right';
    }
    if (dx <= -horizontalDistanceThreshold || (velocityX <= -horizontalVelocityThreshold && dx <= -28)) {
      return 'left';
    }
    return null;
  }

  if (axis === 'y') {
    if (dy <= -upwardDistanceThreshold || (velocityY <= -upwardVelocityThreshold && dy <= -18)) {
      return 'up';
    }
    return null;
  }

  return null;
}

export interface SwipeDismissTarget {
  x: number;
  y: number;
  rotate: number;
  opacity: number;
}

/**
 * Computes the off-screen slide target matching the exact swipe direction.
 */
export function computeSwipeDismissTarget(
  direction: SwipeDismissDirection,
  viewportWidth = 420
): SwipeDismissTarget {
  const slideDistance = Math.max(320, Math.round(viewportWidth + 60));
  if (direction === 'right') {
    return { x: slideDistance, y: 8, rotate: 6, opacity: 0 };
  }
  if (direction === 'left') {
    return { x: -slideDistance, y: 8, rotate: -6, opacity: 0 };
  }
  return { x: 0, y: -150, rotate: 0, opacity: 0 };
}

/**
 * Enables slide-to-remove gestures on mobile and tablet widths or coarse-pointer devices.
 */
export const SWIPE_DISMISS_MEDIA_QUERY = '(max-width: 1024px), (pointer: coarse)';
