import { computeCartFlightArc, type RectLike } from './interactiveMotion';

export const FLYING_CART_EVENT = 'omans:flying-cart-add';

export interface FlyingCartPayload {
  id: string;
  imageUrl?: string;
  label?: string;
  sourceRect: RectLike;
  targetRect: RectLike;
}

let flightCounter = 0;

/**
 * Finds the currently visible cart target button (desktop top bar, hero banner,
 * or mobile bottom floating dock) so the flying thumbnail always lands accurately.
 */
function findVisibleCartTarget(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  const candidates = Array.from(
    document.querySelectorAll<HTMLElement>('[data-cart-target="true"]')
  );
  for (const el of candidates) {
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.right > 0) {
      return el;
    }
  }
  return null;
}

/**
 * Dispatches a non-blocking flying thumbnail event from an Add-to-Cart button
 * to the visible cart button. Never delays cart mutations.
 */
export function emitFlyingCartItem({
  sourceEl,
  imageUrl,
  label,
}: {
  sourceEl: HTMLElement | null | undefined;
  imageUrl?: string;
  label?: string;
}): void {
  if (typeof window === 'undefined' || !sourceEl) return;
  const targetEl = findVisibleCartTarget();
  if (!targetEl) return;

  const sourceRect = sourceEl.getBoundingClientRect();
  const targetRect = targetEl.getBoundingClientRect();

  // Validate arc geometry before emitting so degenerate clicks never spawn junk portals
  const arc = computeCartFlightArc(sourceRect, targetRect);
  if (!arc) return;

  flightCounter += 1;
  const payload: FlyingCartPayload = {
    id: `flight-${Date.now()}-${flightCounter}`,
    imageUrl: (imageUrl || '').trim() || undefined,
    label,
    sourceRect: {
      left: sourceRect.left,
      top: sourceRect.top,
      width: sourceRect.width,
      height: sourceRect.height,
    },
    targetRect: {
      left: targetRect.left,
      top: targetRect.top,
      width: targetRect.width,
      height: targetRect.height,
    },
  };

  window.dispatchEvent(new CustomEvent<FlyingCartPayload>(FLYING_CART_EVENT, { detail: payload }));
}
