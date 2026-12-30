import { useCallback, type PointerEvent as ReactPointerEvent } from 'react';
import { computeSpotlightCoords } from '../utils/interactiveMotion';

/**
 * Updates CSS custom properties (--spot-x, --spot-y) directly on fine-pointer
 * hover without causing React re-renders, powering a subtle Liquid Glass sheen.
 */
export function useSpotlightSurface<T extends HTMLElement>() {
  const onPointerMove = useCallback((e: ReactPointerEvent<T>) => {
    if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
    const target = e.currentTarget;
    const coords = computeSpotlightCoords(e.clientX, e.clientY, target.getBoundingClientRect());
    if (!coords) return;
    target.style.setProperty('--spot-x', `${coords.xPercent}%`);
    target.style.setProperty('--spot-y', `${coords.yPercent}%`);
  }, []);

  const onPointerLeave = useCallback((e: ReactPointerEvent<T>) => {
    const target = e.currentTarget;
    target.style.removeProperty('--spot-x');
    target.style.removeProperty('--spot-y');
  }, []);

  return { onPointerMove, onPointerLeave };
}
