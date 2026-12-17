import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  CART_BADGE_BOUNCE_KEYFRAMES,
  CART_BADGE_BOUNCE_TRANSITION,
  LIQUID_SNAPPY_SPRING,
} from '../../utils/liquidMotion';

interface AnimatedCartBadgeProps {
  count: number;
  signature: string;
  wrapperClassName?: string;
  badgeClassName?: string;
  label?: React.ReactNode;
}

/**
 * Renders a shopping cart count badge that enters smoothly from zero and plays
 * a smooth bounce animation whenever any product quantity in the cart updates.
 */
export function AnimatedCartBadge({
  count,
  signature,
  wrapperClassName = 'absolute -top-1 -right-1 pointer-events-none',
  badgeClassName = 'min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--accent)] text-[var(--accent-foreground)] text-[10px] font-mono-num font-semibold flex items-center justify-center shadow-xs',
  label,
}: AnimatedCartBadgeProps) {
  const prefersReducedMotion = useReducedMotion();
  const hasMountedRef = useRef(false);
  const prevSigRef = useRef<string>(signature);
  const [bounceTick, setBounceTick] = useState(0);

  useEffect(() => {
    hasMountedRef.current = true;
    if (prevSigRef.current !== signature) {
      prevSigRef.current = signature;
      setBounceTick((t) => t + 1);
    }
  }, [signature]);

  return (
    <AnimatePresence>
      {count > 0 && (
        <motion.span
          key="cart-badge-shell"
          initial={hasMountedRef.current && !prefersReducedMotion ? { opacity: 0, scale: 0.45 } : false}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.45 }}
          transition={LIQUID_SNAPPY_SPRING}
          className={wrapperClassName}
        >
          <motion.span
            key={bounceTick}
            data-cart-bounce={bounceTick}
            initial={bounceTick > 0 && !prefersReducedMotion ? { scale: 0.9, y: 0 } : false}
            animate={
              bounceTick > 0 && !prefersReducedMotion
                ? CART_BADGE_BOUNCE_KEYFRAMES
                : { scale: 1, y: 0 }
            }
            transition={
              bounceTick > 0 && !prefersReducedMotion
                ? CART_BADGE_BOUNCE_TRANSITION
                : { duration: 0.15 }
            }
            className={`${badgeClassName} will-change-transform`}
          >
            {label ?? count}
          </motion.span>
        </motion.span>
      )}
    </AnimatePresence>
  );
}
