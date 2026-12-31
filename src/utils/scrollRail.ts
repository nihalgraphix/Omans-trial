import type { WheelEvent } from 'react';

export const LANDSCAPE_SCROLL_RAIL_CLASS =
  'landscape-scroll-rail flex items-center flex-nowrap overflow-x-auto max-w-full min-w-0';

/**
 * Translates vertical mouse-wheel scrolling into smooth horizontal scrolling
 * when a landscape filter rail overflows horizontally.
 */
export function handleLandscapeRailWheel(event: WheelEvent<HTMLElement>): void {
  const el = event.currentTarget;
  if (el.scrollWidth <= el.clientWidth + 1) return;
  if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
    el.scrollLeft += event.deltaY;
  }
}
