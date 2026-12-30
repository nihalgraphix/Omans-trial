import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Package } from 'lucide-react';
import { FLYING_CART_EVENT, type FlyingCartPayload } from '../../utils/flyingCart';
import { computeCartFlightArc, type CartFlightArc } from '../../utils/interactiveMotion';

interface ActiveFlight {
  id: string;
  imageUrl?: string;
  label?: string;
  arc: CartFlightArc;
}

function sampleQuadraticBezier(arc: CartFlightArc, steps = 5): {
  x: number[];
  y: number[];
} {
  const x: number[] = [];
  const y: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const inv = 1 - t;
    x.push(inv * inv * arc.startX + 2 * inv * t * arc.controlX + t * t * arc.endX - 20);
    y.push(inv * inv * arc.startY + 2 * inv * t * arc.controlY + t * t * arc.endY - 20);
  }
  return { x, y };
}

/**
 * Non-blocking top-layer portal that arcs a tiny frosted product thumbnail from
 * the clicked Add-to-Cart button into the visible cart trigger right before the
 * cart badge plays its bounce animation.
 */
export function FlyingCartOverlay() {
  const prefersReducedMotion = useReducedMotion();
  const [flights, setFlights] = useState<ActiveFlight[]>([]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleFlight = (event: Event) => {
      if (prefersReducedMotion) return;
      const customEvent = event as CustomEvent<FlyingCartPayload>;
      const detail = customEvent.detail;
      if (!detail) return;
      const arc = computeCartFlightArc(detail.sourceRect, detail.targetRect);
      if (!arc) return;

      const flight: ActiveFlight = {
        id: detail.id,
        imageUrl: detail.imageUrl,
        label: detail.label,
        arc,
      };

      setFlights((prev) => [...prev.slice(-4), flight]);

      window.setTimeout(() => {
        setFlights((prev) => prev.filter((item) => item.id !== flight.id));
      }, arc.durationMs + 80);
    };

    window.addEventListener(FLYING_CART_EVENT, handleFlight);
    return () => window.removeEventListener(FLYING_CART_EVENT, handleFlight);
  }, [prefersReducedMotion]);

  if (typeof document === 'undefined' || flights.length === 0) return null;

  return createPortal(
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[95] overflow-hidden"
    >
      <AnimatePresence>
        {flights.map((flight) => {
          const path = sampleQuadraticBezier(flight.arc, 6);
          return (
            <motion.div
              key={flight.id}
              initial={{
                x: path.x[0],
                y: path.y[0],
                scale: 1.05,
                opacity: 0.96,
                rotate: -6,
              }}
              animate={{
                x: path.x,
                y: path.y,
                scale: [1.05, 1.12, 0.96, 0.78, 0.58, 0.42, 0.24],
                opacity: [0.96, 1, 1, 0.95, 0.85, 0.65, 0.15],
                rotate: [-6, -2, 4, 8, 12, 10, 6],
              }}
              exit={{ opacity: 0, scale: 0.15 }}
              transition={{
                duration: flight.arc.durationMs / 1000,
                ease: [0.22, 1, 0.36, 1],
              }}
              className="absolute top-0 left-0 w-10 h-10 rounded-xl overflow-hidden bg-white/95 dark:bg-[#232730]/95 border border-white/90 dark:border-white/20 shadow-[0_12px_28px_-6px_rgba(37,99,235,0.45),0_4px_10px_rgba(15,23,42,0.18)] flex items-center justify-center will-change-transform"
            >
              {flight.imageUrl ? (
                <img
                  src={flight.imageUrl}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <Package className="w-4 h-4 text-[var(--accent)]" />
              )}
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>,
    document.body
  );
}
