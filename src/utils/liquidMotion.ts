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
  lerp: 0.082,
  duration: 1.12,
  wheelMultiplier: 0.92,
  touchMultiplier: 1.05,
  smoothWheel: true,
  syncTouch: false,
} as const;

export const PAGE_TRANSITION = {
  initial: { opacity: 0, y: 12, scale: 0.994 },
  animate: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: {
      duration: 0.26,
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

export const TAB_PANEL_TRANSITION = {
  initial: { opacity: 0, y: 8 },
  animate: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.2,
      ease: LIQUID_EASE,
    },
  },
  exit: {
    opacity: 0,
    y: -4,
    transition: {
      duration: 0.12,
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
  scale: [1, 1.34, 0.9, 1.1, 1],
  y: [0, -4, 1, -1.5, 0],
};

export const CART_BADGE_BOUNCE_TRANSITION = {
  duration: 0.46,
  times: [0, 0.28, 0.56, 0.78, 1],
  ease: LIQUID_EASE,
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
