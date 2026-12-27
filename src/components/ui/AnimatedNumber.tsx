import React, { useEffect, useMemo, useRef, useState } from 'react';
import { formatAnimatedNumeric, parseNumericDisplay } from '../../utils/animatedNumber';

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Smoothly animates any numeric display string (currency, counts, percentages)
 * from 0 on first mount and from the previous value on subsequent filter updates.
 */
export function AnimatedNumber({
  value,
  durationMs = 560,
  className = '',
}: {
  value: string | number;
  durationMs?: number;
  className?: string;
}) {
  const raw = typeof value === 'number' ? String(value) : String(value ?? '');
  const parsed = useMemo(() => parseNumericDisplay(raw), [raw]);
  const prevValueRef = useRef<number | null>(null);
  const [display, setDisplay] = useState<string>(raw);

  useEffect(() => {
    if (!parsed) {
      prevValueRef.current = null;
      setDisplay(raw);
      return;
    }

    const target = parsed.value;
    if (prefersReducedMotion() || durationMs <= 0) {
      prevValueRef.current = target;
      setDisplay(formatAnimatedNumeric(parsed, target));
      return;
    }

    const from = prevValueRef.current !== null ? prevValueRef.current : 0;
    if (Math.abs(target - from) < 0.0001) {
      prevValueRef.current = target;
      setDisplay(formatAnimatedNumeric(parsed, target));
      return;
    }

    let rafId = 0;
    const startTs = performance.now();

    const tick = (now: number) => {
      const elapsed = now - startTs;
      const t = Math.min(1, elapsed / durationMs);
      // Expo ease-out for crisp deceleration landing cleanly on target
      const eased = t === 1 ? 1 : 1 - Math.pow(2, -10 * t);
      const current = from + (target - from) * eased;
      setDisplay(formatAnimatedNumeric(parsed, current));
      if (t < 1) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        prevValueRef.current = target;
        setDisplay(formatAnimatedNumeric(parsed, target));
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [parsed, raw, durationMs]);

  return <span className={className}>{display}</span>;
}
