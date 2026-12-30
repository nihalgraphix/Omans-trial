import type React from 'react';
import { flushSync } from 'react-dom';
import { computeThemeRevealRadius, prefersReducedMotionNow } from './interactiveMotion';

/**
 * Wraps the app theme switch in a smooth expanding circular View Transition
 * anchored to the trigger button's screen center. Uses flushSync and syncs the
 * root class immediately so the browser snapshots the target theme accurately
 * on the first frame. Gracefully falls back when unsupported or reduced motion is on.
 */
export function toggleThemeWithReveal(
  toggleFn: () => void,
  trigger?: React.MouseEvent<HTMLElement> | HTMLElement | null
): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    toggleFn();
    return;
  }

  const startViewTransition = (
    document as unknown as {
      startViewTransition?: (cb: () => void) => { ready: Promise<void>; finished: Promise<void> };
    }
  ).startViewTransition;
  if (typeof startViewTransition !== 'function' || prefersReducedMotionNow()) {
    toggleFn();
    return;
  }

  let originX = window.innerWidth - 64;
  let originY = 42;

  if (trigger) {
    if ('clientX' in trigger && (trigger.clientX > 0 || trigger.clientY > 0)) {
      const rect = trigger.currentTarget?.getBoundingClientRect?.();
      originX = rect ? rect.left + rect.width / 2 : trigger.clientX;
      originY = rect ? rect.top + rect.height / 2 : trigger.clientY;
    } else if ('getBoundingClientRect' in trigger) {
      const rect = trigger.getBoundingClientRect();
      originX = rect.left + rect.width / 2;
      originY = rect.top + rect.height / 2;
    }
  }

  const endRadius = computeThemeRevealRadius(
    originX,
    originY,
    window.innerWidth,
    window.innerHeight
  );

  const nextIsDark = !document.documentElement.classList.contains('dark');

  try {
    const transition = startViewTransition.call(document, () => {
      flushSync(() => {
        toggleFn();
      });
      document.documentElement.classList.toggle('dark', nextIsDark);
    });

    transition.ready
      .then(() => {
        document.documentElement.animate(
          {
            clipPath: [
              `circle(0px at ${originX}px ${originY}px)`,
              `circle(${endRadius}px at ${originX}px ${originY}px)`,
            ],
          },
          {
            duration: 520,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            pseudoElement: '::view-transition-new(root)',
          }
        );
      })
      .catch(() => {
        // Ignore aborted or unsupported pseudo-element animations safely
      });
  } catch {
    toggleFn();
  }
}
