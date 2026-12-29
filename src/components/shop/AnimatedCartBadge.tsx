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
  const prevCountRef = useRef<number>(count);
  const [bounceTick, setBounceTick] = useState(0);
  const [pulseTick, setPulseTick] = useState(0);

  useEffect(() => {
    hasMountedRef.current = true;
    const countIncreased = count > prevCountRef.current;
    prevCountRef.current = count;

    if (prevSigRef.current !== signature) {
      prevSigRef.current = signature;
      setBounceTick((t) => t + 1);
      if (countIncreased) {
        setPulseTick((t) => t + 1);
      }
    } else if (countIncreased) {
      setBounceTick((t) => t + 1);
      setPulseTick((t) => t + 1);
    }
  }, [signature, count]);

  useEffect(() => {
    if (pulseTick === 0) return;
    const timer = window.setTimeout(() => setPulseTick(0), 650);
    return () => window.clearTimeout(timer);
  }, [pulseTick]);

  return (
    <AnimatePresence>
      {count > 0 && (
        <motion.span
          key="cart-badge-shell"
          initial={hasMountedRef.current && !prefersReducedMotion ? { opacity: 0, scale: 0.72 } : false}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.45 }}
          transition={
            hasMountedRef.current
              ? { duration: 0.16, ease: [0.22, 1, 0.36, 1] }
              : LIQUID_SNAPPY_SPRING
          }
          className={wrapperClassName}
        >
          <span className="relative inline-flex items-center justify-center">
            <AnimatePresence>
              {pulseTick > 0 && !prefersReducedMotion && (
                <motion.span
                  key={`cart-pulse-${pulseTick}`}
                  aria-hidden="true"
                  initial={{ scale: 0.85, opacity: 0.7 }}
                  animate={{ scale: 1.9, opacity: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.56, ease: [0.22, 1, 0.36, 1] }}
                  className="pointer-events-none absolute inset-0 rounded-full ring-2 ring-[var(--accent)]"
                />
              )}
            </AnimatePresence>
            <motion.span
              key={bounceTick}
              data-cart-bounce={bounceTick}
              initial={false}
              animate={
                bounceTick > 0 && !prefersReducedMotion
                  ? CART_BADGE_BOUNCE_KEYFRAMES
                  : { scale: 1, y: 0, rotate: 0 }
              }
              transition={
                bounceTick > 0 && !prefersReducedMotion
                  ? CART_BADGE_BOUNCE_TRANSITION
                  : { duration: 0.15 }
              }
              className={`${badgeClassName} relative z-10 will-change-transform`}
            >
              {label ?? count}
            </motion.span>
          </span>
        </motion.span>
      )}
    </AnimatePresence>
  );
}
