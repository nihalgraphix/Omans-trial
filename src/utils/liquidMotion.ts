export const LIQUID_EASE = [0.16, 1, 0.3, 1] as const;

export const LIQUID_SPRING = {
  type: 'spring' as const,
  stiffness: 295,
  damping: 26,
  mass: 0.86,
};

export const LIQUID_GLASS_SPRING = {
  type: 'spring' as const,
  stiffness: 280,
  damping: 25,
  mass: 0.9,
};

export const LIQUID_THUMB_SPRING = {
  type: 'spring' as const,
  stiffness: 330,
  damping: 27,
  mass: 0.82,
};

export const LIQUID_GENTLE_SPRING = {
  type: 'spring' as const,
  stiffness: 215,
  damping: 24,
  mass: 0.96,
};

export const LIQUID_SNAPPY_SPRING = {
  type: 'spring' as const,
  stiffness: 390,
  damping: 29,
  mass: 0.72,
};

export const LIQUID_SCROLL_CONFIG = {
  lerp: 0.068,
  duration: 1.24,
  wheelMultiplier: 0.9,
  touchMultiplier: 1.08,
  smoothWheel: true,
  syncTouch: false,
} as const;

export const PAGE_TRANSITION = {
  initial: { opacity: 0, y: 14, scale: 0.986, filter: 'blur(5px)' },
  animate: {
    opacity: 1,
    y: 0,
    scale: 1,
    filter: 'blur(0px)',
    transition: {
      duration: 0.34,
      ease: LIQUID_EASE,
    },
  },
  exit: {
    opacity: 0,
    y: -8,
    scale: 0.992,
    filter: 'blur(3px)',
    transition: {
      duration: 0.16,
      ease: LIQUID_EASE,
    },
  },
} as const;

export const TAB_PANEL_TRANSITION = {
  initial: { opacity: 0, y: 10, scale: 0.99, filter: 'blur(4px)' },
  animate: {
    opacity: 1,
    y: 0,
    scale: 1,
    filter: 'blur(0px)',
    transition: {
      duration: 0.26,
      ease: LIQUID_EASE,
    },
  },
  exit: {
    opacity: 0,
    y: -5,
    scale: 0.995,
    filter: 'blur(2px)',
    transition: {
      duration: 0.14,
      ease: LIQUID_EASE,
    },
  },
} as const;

export type LiquidTransitionKind = 'page' | 'tab' | 'card' | 'modal';

export interface LiquidTransitionSpec {
  durationMs: number;
  offsetY: number;
  scaleFrom: number;
}

/**
 * Returns deterministic, compositor-only timing specs for every UI motion layer
 * while keeping interactive feedback crisp and within perceptual latency budgets.
 */
export function getLiquidTransitionPreset(kind: LiquidTransitionKind): LiquidTransitionSpec {
  switch (kind) {
    case 'page':
      return { durationMs: 260, offsetY: 12, scaleFrom: 0.994 };
    case 'tab':
      return { durationMs: 200, offsetY: 8, scaleFrom: 1 };
    case 'card':
      return { durationMs: 240, offsetY: 10, scaleFrom: 0.99 };
    case 'modal':
      return { durationMs: 220, offsetY: 16, scaleFrom: 0.96 };
  }
}

/**
 * Exponential ease-out curve for silky liquid scroll deceleration.
 */
export function liquidScrollEase(t: number): number {
  if (!Number.isFinite(t) || t <= 0) return 0;
  if (t >= 1) return 1;
  return Math.min(1, 1.001 - Math.pow(2, -10 * t));
}

/**
 * Computes a capped stagger delay (in seconds) so grids feel liquid without making long lists sluggish.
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

/**
 * Computes a capped CSS stagger delay in milliseconds for section-level reveals.
 */
export function computeSectionStaggerMs(
  index: number,
  stepMs = 32,
  maxMs = 192
): number {
  if (!Number.isFinite(index) || index <= 0) return 0;
  return Math.min(Math.max(0, maxMs), Math.round(index * Math.max(0, stepMs)));
}

export interface ScrollPreventNodeLike {
  getAttribute?: (name: string) => string | null;
  tagName?: string;
  className?: string;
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
 * interactive map canvases, explicitly marked containers, or inner scrollable panes).
 */
export function shouldPreventSmoothScrollNode(node: ScrollPreventNodeLike | null): boolean {
  if (!node) return false;
  if (node.getAttribute?.('data-lenis-prevent') !== null && node.getAttribute?.('data-lenis-prevent') !== undefined) {
    return true;
  }
  const role = node.getAttribute?.('role');
  if (role === 'dialog' || role === 'listbox' || role === 'menu' || role === 'application') {
    return true;
  }
  const cls = typeof node.className === 'string' ? node.className : '';
  if (cls.includes('gm-style')) {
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

export const CART_BADGE_BOUNCE_KEYFRAMES = {
  scale: [1, 1.52, 0.84, 1.24, 0.94, 1.07, 1],
  y: [0, -7, 1.5, -3.5, 0.5, -1, 0],
  rotate: [0, -10, 8, -5, 2.5, 0, 0],
};

export const CART_BADGE_BOUNCE_TRANSITION = {
  duration: 0.58,
  times: [0, 0.2, 0.4, 0.58, 0.74, 0.88, 1],
  ease: [0.22, 1, 0.36, 1] as const,
};

/**
 * Produces a deterministic order-independent signature of cart product quantities
 * so UI badges bounce on every add, increment, decrement, or removal.
 */
export function buildCartQuantitySignature(
  items: ReadonlyArray<{ productId: string; quantity: number }> | undefined | null
): string {
  if (!Array.isArray(items) || items.length === 0) return '';
  return items
    .filter((item) => Boolean(item && item.productId) && Number(item.quantity) > 0)
    .map((item) => `${item.productId}:${Math.floor(Number(item.quantity))}`)
    .sort()
    .join('|');
}
