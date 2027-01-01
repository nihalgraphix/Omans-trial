import React, { useEffect, useRef, useState } from 'react';
import Lenis from 'lenis';
import { AnimatePresence, motion, useScroll, useSpring } from 'motion/react';
import { ArrowUp } from 'lucide-react';
import {
  LIQUID_SCROLL_CONFIG,
  LIQUID_SPRING,
  liquidScrollEase,
  shouldPreventSmoothScrollNode,
} from '../../utils/liquidMotion';

let activeLenisInstance: Lenis | null = null;

/**
 * Smoothly glides the viewport back to the top using Lenis when active,
 * falling back to native smooth scrolling when reduced motion is preferred.
 */
export function smoothScrollToTop(immediate = false, duration = 0.72): void {
  if (typeof window === 'undefined') return;
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (activeLenisInstance && !reduced) {
    activeLenisInstance.scrollTo(0, {
      immediate,
      duration: immediate ? 0 : duration,
      easing: liquidScrollEase,
    });
    return;
  }
  window.scrollTo({
    top: 0,
    behavior: immediate || reduced ? 'auto' : 'smooth',
  });
}

/**
 * Global Lenis inertial smooth-scroll controller.
 * Keeps desktop wheel scrolling velvety and liquid while preserving native touch
 * momentum, resizing automatically when any section expands/collapses, and yielding
 * cleanly to inner scrollable panes, modals, and interactive Google Maps canvases.
 */
export function LiquidSmoothScroll({ scrollKey }: { scrollKey: string }) {
  const prevKeyRef = useRef<string>(scrollKey);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const motionMedia = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (motionMedia?.matches) return;

    const lenis = new Lenis({
      lerp: LIQUID_SCROLL_CONFIG.lerp,
      duration: LIQUID_SCROLL_CONFIG.duration,
      easing: liquidScrollEase,
      smoothWheel: LIQUID_SCROLL_CONFIG.smoothWheel,
      syncTouch: LIQUID_SCROLL_CONFIG.syncTouch,
      wheelMultiplier: LIQUID_SCROLL_CONFIG.wheelMultiplier,
      touchMultiplier: LIQUID_SCROLL_CONFIG.touchMultiplier,
      prevent: (node) => {
        let el: HTMLElement | null = node as HTMLElement | null;
        let depth = 0;
        while (el && el !== document.body && el !== document.documentElement && depth < 18) {
          depth += 1;
          const quickMatch = shouldPreventSmoothScrollNode({
            getAttribute: (name) => el?.getAttribute(name) ?? null,
            tagName: el.tagName,
            className: typeof el.className === 'string' ? el.className : '',
          });
          if (quickMatch) return true;
          if (el.scrollHeight > el.clientHeight + 2) {
            const ovY = window.getComputedStyle(el).overflowY;
            if (ovY === 'auto' || ovY === 'scroll') return true;
          }
          el = el.parentElement;
        }
        return false;
      },
    });

    activeLenisInstance = lenis;
    let rafId = 0;

    const raf = (time: number) => {
      lenis.raf(time);
      rafId = window.requestAnimationFrame(raf);
    };
    rafId = window.requestAnimationFrame(raf);

    // Keep Lenis scroll bounds synced without hammering resize on every animation tick
    let resizeRaf = 0;
    let lastResizeAt = 0;
    let resizeTimer = 0;
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && document.body) {
      observer = new ResizeObserver(() => {
        const now = performance.now();
        if (now - lastResizeAt < 180) {
          if (!resizeTimer) {
            resizeTimer = window.setTimeout(() => {
              resizeTimer = 0;
              lastResizeAt = performance.now();
              lenis.resize();
            }, 180);
          }
          return;
        }
        lastResizeAt = now;
        if (resizeRaf) window.cancelAnimationFrame(resizeRaf);
        resizeRaf = window.requestAnimationFrame(() => {
          lenis.resize();
        });
      });
      observer.observe(document.body);
    }

    const handleMotionPrefChange = (e: MediaQueryListEvent) => {
      if (e.matches) {
        observer?.disconnect();
        if (resizeTimer) window.clearTimeout(resizeTimer);
        if (resizeRaf) window.cancelAnimationFrame(resizeRaf);
        window.cancelAnimationFrame(rafId);
        lenis.destroy();
        if (activeLenisInstance === lenis) activeLenisInstance = null;
      }
    };
    motionMedia?.addEventListener?.('change', handleMotionPrefChange);

    return () => {
      motionMedia?.removeEventListener?.('change', handleMotionPrefChange);
      observer?.disconnect();
      if (resizeTimer) window.clearTimeout(resizeTimer);
      if (resizeRaf) window.cancelAnimationFrame(resizeRaf);
      window.cancelAnimationFrame(rafId);
      lenis.destroy();
      if (activeLenisInstance === lenis) activeLenisInstance = null;
    };
  }, []);

  // Glide smoothly to top and refresh bounds when switching sections
  useEffect(() => {
    if (prevKeyRef.current !== scrollKey) {
      prevKeyRef.current = scrollKey;
      smoothScrollToTop(false, 0.58);
      if (activeLenisInstance) {
        const id = window.requestAnimationFrame(() => activeLenisInstance?.resize());
        return () => window.cancelAnimationFrame(id);
      }
    }
  }, [scrollKey]);

  return null;
}

/**
 * Razor-thin GPU-composited spring scroll progress bar tucked onto the header edge.
 */
export function LiquidScrollProgress() {
  const { scrollYProgress } = useScroll();
  const smoothScaleX = useSpring(scrollYProgress, {
    stiffness: 200,
    damping: 30,
    restDelta: 0.001,
  });
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onScroll = () => {
      const scrollable = document.documentElement.scrollHeight - window.innerHeight;
      setVisible(scrollable > 120 && window.scrollY > 12);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  return (
    <motion.div
      aria-hidden="true"
      style={{ scaleX: smoothScaleX, transformOrigin: '0% 50%' }}
      className={`pointer-events-none absolute bottom-0 left-5 right-5 h-[2px] rounded-full bg-[var(--accent)] transition-opacity duration-300 ${
        visible ? 'opacity-80' : 'opacity-0'
      }`}
    />
  );
}

/**
 * Frosted liquid-glass back-to-top button that springs in smoothly after scrolling.
 */
export function LiquidBackToTop({ hidden = false }: { hidden?: boolean } = {}) {
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || hidden) {
      setShow(false);
      return;
    }
    const onScroll = () => {
      setShow(window.scrollY > 420);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [hidden]);

  return (
    <AnimatePresence>
      {show && !hidden && (
        <motion.button
          type="button"
          aria-label="Scroll back to top"
          title="Back to top"
          onClick={() => smoothScrollToTop(false, 0.78)}
          initial={{ opacity: 0, scale: 0.82, y: 16 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.82, y: 16 }}
          whileHover={{ scale: 1.07, y: -2 }}
          whileTap={{ scale: 0.94 }}
          transition={LIQUID_SPRING}
          className="fixed right-4 sm:right-6 bottom-[calc(4.5rem+env(safe-area-inset-bottom,0px))] md:bottom-6 z-30 w-10 h-10 rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] text-[#17191C] dark:text-white hover:border-[var(--accent)] hover:text-[var(--accent)] flex items-center justify-center shadow-md cursor-pointer"
        >
          <ArrowUp className="w-4 h-4" strokeWidth={2.2} />
        </motion.button>
      )}
    </AnimatePresence>
  );
}
