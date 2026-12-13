export const LIQUID_EASE = [0.22, 1, 0.36, 1] as const;

export const LIQUID_SPRING = {
  type: 'spring' as const,
  stiffness: 360,
  damping: 32,
  mass: 0.78,
};

export const LIQUID_GENTLE_SPRING = {
  type: 'spring' as const,
  stiffness: 260,
  damping: 28,
  mass: 0.9,
};

export const LIQUID_SNAPPY_SPRING = {
  type: 'spring' as const,
  stiffness: 460,
  damping: 34,
  mass: 0.65,
};

export const LIQUID_SCROLL_CONFIG = {
  lerp: 0.092,
  duration: 1.05,
  wheelMultiplier: 0.95,
  touchMultiplier: 1.1,
  smoothWheel: true,
  syncTouch: false,
} as const;

export const PAGE_TRANSITION = {
  initial: { opacity: 0, y: 10, scale: 0.995 },
  animate: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: {
      duration: 0.24,
      ease: LIQUID_EASE,
    },
  },
  exit: {
    opacity: 0,
    y: -6,
    scale: 0.997,
    transition: {
      duration: 0.14,
      ease: LIQUID_EASE,
    },
  },
} as const;

/**
 * Exponential ease-out curve for silky liquid scroll deceleration.
 */
export function liquidScrollEase(t: number): number {
  if (!Number.isFinite(t) || t <= 0) return 0;
  if (t >= 1) return 1;
  return Math.min(1, 1.001 - Math.pow(2, -10 * t));
}

/**
 * Computes a capped stagger delay so grids feel liquid without making long lists sluggish.
 */
export function computeStaggerDelay(
  index: number,
  stepSeconds = 0.028,
  maxDelaySeconds = 0.22
): number {
  if (!Number.isFinite(index) || index <= 0) return 0;
  const safeStep = Math.max(0, stepSeconds);
  const safeMax = Math.max(0, maxDelaySeconds);
  return Math.min(safeMax, Number((index * safeStep).toFixed(4)));
}

export interface ScrollPreventNodeLike {
  getAttribute?: (name: string) => string | null;
  tagName?: string;
  scrollHeight?: number;
  clientHeight?: number;
  scrollWidth?: number;
  clientWidth?: number;
  overflowY?: string;
  overflowX?: string;
}

/**
 * Determines whether a DOM node (or ancestor) should use native scrolling instead
 * of being intercepted by smooth-scroll wheel inertia (modals, selects, textareas,
 * explicitly marked containers, or inner vertically scrollable panes).
 */
export function shouldPreventSmoothScrollNode(node: ScrollPreventNodeLike | null): boolean {
  if (!node) return false;
  if (node.getAttribute?.('data-lenis-prevent') !== null && node.getAttribute?.('data-lenis-prevent') !== undefined) {
    return true;
  }
  const role = node.getAttribute?.('role');
  if (role === 'dialog' || role === 'listbox' || role === 'menu') {
    return true;
  }
  const tag = (node.tagName || '').toUpperCase();
  if (tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'OPTION') {
    return true;
  }
  const ovY = node.overflowY || '';
  if (
    (ovY === 'auto' || ovY === 'scroll') &&
    typeof node.scrollHeight === 'number' &&
    typeof node.clientHeight === 'number' &&
    node.scrollHeight > node.clientHeight + 2
  ) {
    return true;
  }
  return false;
}
