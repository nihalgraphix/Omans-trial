import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowRight, ChevronLeft, ChevronRight, Lock, ShoppingCart } from 'lucide-react';
import type { HeroSlideCtaAction, SiteSettings } from '../../types';
import { getActiveHeroSlides, getNextSlideIndex, getPrevSlideIndex } from '../../utils/heroSlides';
import { resolveHeroSwipeDirection } from '../../utils/interactiveMotion';
import { useSpotlightSurface } from '../../hooks/useSpotlightSurface';
import { AnimatedCartBadge } from './AnimatedCartBadge';

interface HeroSliderProps {
  settings: SiteSettings;
  isSignedIn: boolean;
  cartItemCount: number;
  cartSignature?: string;
  onOpenCart: () => void;
  onOpenCategories?: () => void;
  onRequireSignIn?: () => void;
  onScrollToCatalog?: () => void;
}

const SLIDE_EASE = [0.22, 1, 0.36, 1] as const;

export function HeroSlider({
  settings,
  isSignedIn,
  cartItemCount,
  cartSignature,
  onOpenCart,
  onOpenCategories,
  onRequireSignIn,
  onScrollToCatalog,
}: HeroSliderProps) {
  const prefersReducedMotion = useReducedMotion();
  const spotlight = useSpotlightSurface<HTMLElement>();
  const slides = useMemo(() => getActiveHeroSlides(settings), [settings]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [paused, setPaused] = useState(false);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const sectionRef = useRef<HTMLElement | null>(null);
  const pointerStartRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const [dragOffset, setDragOffset] = useState(0);

  // Keep index valid when Admin edits or removes slides live
  useEffect(() => {
    if (activeIndex >= slides.length) {
      setActiveIndex(0);
    }
  }, [activeIndex, slides.length]);

  const autoplaySeconds = settings.heroAutoplaySeconds ?? 6;
  const autoplayActive = !paused && slides.length > 1 && autoplaySeconds > 0;

  useEffect(() => {
    if (!autoplayActive) return;
    const timer = window.setTimeout(() => {
      setDirection(1);
      setActiveIndex((prev) => getNextSlideIndex(prev, slides.length));
    }, autoplaySeconds * 1000);
    return () => window.clearTimeout(timer);
  }, [autoplayActive, activeIndex, slides.length, autoplaySeconds]);

  const currentSlide = slides[activeIndex] ?? slides[0];
  if (!currentSlide) return null;

  const goNext = () => {
    setDirection(1);
    setActiveIndex((prev) => getNextSlideIndex(prev, slides.length));
  };

  const goPrev = () => {
    setDirection(-1);
    setActiveIndex((prev) => getPrevSlideIndex(prev, slides.length));
  };

  const goToIndex = (idx: number) => {
    if (idx === activeIndex) return;
    setDirection(idx > activeIndex ? 1 : -1);
    setActiveIndex(idx);
  };

  const handleSlideCta = (action?: HeroSlideCtaAction) => {
    switch (action) {
      case 'categories':
        if (onOpenCategories) onOpenCategories();
        else onScrollToCatalog?.();
        break;
      case 'cart':
        onOpenCart();
        break;
      case 'sign-in':
        onRequireSignIn?.();
        break;
      case 'quick-order':
      case 'catalog':
      default:
        onScrollToCatalog?.();
        break;
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (slides.length <= 1) return;
    // Ignore clicks starting on interactive buttons/links
    if ((e.target as HTMLElement)?.closest('button, a, input, [role="tab"]')) return;
    pointerStartRef.current = { x: e.clientX, y: e.clientY, time: performance.now() };
    setPaused(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    spotlight.onPointerMove(e);
    const start = pointerStartRef.current;
    if (!start) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    // Only apply horizontal visual pull if the gesture is predominantly horizontal
    if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 6) {
      setDragOffset(Math.max(-64, Math.min(64, dx * 0.35)));
    }
  };

  const finishPointerGesture = (clientX?: number) => {
    const start = pointerStartRef.current;
    pointerStartRef.current = null;
    setDragOffset(0);
    setPaused(false);
    if (!start || typeof clientX !== 'number' || slides.length <= 1) return;
    const deltaX = clientX - start.x;
    const elapsedSec = Math.max(0.05, (performance.now() - start.time) / 1000);
    const velocityX = deltaX / elapsedSec;
    const width = sectionRef.current?.clientWidth || 720;
    const swipeDir = resolveHeroSwipeDirection(deltaX, velocityX, width);
    if (swipeDir === 1) goNext();
    else if (swipeDir === -1) goPrev();
  };

  const hasBrokenImage = !currentSlide.imageUrl || brokenImages[currentSlide.id];

  return (
    <section
      ref={sectionRef}
      aria-roledescription="carousel"
      aria-label="Featured wholesale highlights"
      data-banner-ratio="8:3"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => {
        setPaused(false);
        setDragOffset(0);
        pointerStartRef.current = null;
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(e) => finishPointerGesture(e.clientX)}
      onPointerCancel={() => finishPointerGesture()}
      onPointerLeave={spotlight.onPointerLeave}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') goNext();
        if (e.key === 'ArrowLeft') goPrev();
      }}
      className="spotlight-surface relative w-full aspect-[8/3] rounded-[28px] overflow-hidden border border-black/[0.08] dark:border-white/[0.12] bg-[#14171D] shadow-[0_24px_54px_-22px_rgba(15,23,42,0.34),inset_0_1px_0_rgba(255,255,255,0.2)] select-none touch-pan-y cursor-grab active:cursor-grabbing"
    >
      {/* Animated Directional Slide Backdrop with Subtle Ken Burns Drift */}
      <AnimatePresence mode="sync" custom={direction}>
        <motion.div
          key={`${currentSlide.id}-${currentSlide.imageUrl}`}
          custom={direction}
          initial={
            prefersReducedMotion
              ? { opacity: 0 }
              : { opacity: 0, x: direction > 0 ? 36 : -36, scale: 1.035 }
          }
          animate={{ opacity: 1, x: dragOffset, scale: 1 }}
          exit={
            prefersReducedMotion
              ? { opacity: 0 }
              : { opacity: 0, x: direction > 0 ? -28 : 28, scale: 0.99 }
          }
          transition={{ duration: 0.56, ease: SLIDE_EASE }}
          className="absolute inset-0 will-change-transform"
        >
          {hasBrokenImage ? (
            <div className="w-full h-full bg-gradient-to-br from-[#171B24] via-[#1E2433] to-[#0F1218]" />
          ) : (
            <img
              src={currentSlide.imageUrl}
              alt={currentSlide.title}
              draggable={false}
              referrerPolicy="no-referrer"
              onError={() => setBrokenImages((prev) => ({ ...prev, [currentSlide.id]: true }))}
              className={`w-full h-full object-cover ${
                !prefersReducedMotion && slides.length > 0 ? 'hero-ken-burns-active' : ''
              } ${paused ? 'hero-ken-burns-paused' : ''}`}
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-tr from-[#101114]/90 via-[#101114]/55 to-[#101114]/20" />
        </motion.div>
      </AnimatePresence>

      {/* Overlay Container Locked Inside Constant 8:3 Frame */}
      <div className="absolute inset-0 z-10 flex flex-col justify-between p-3 sm:p-6 lg:p-8">
        {/* Top Row: Slide Counter & Prev/Next Arrows */}
        <div className="flex items-center justify-between gap-3">
          <div className="px-2.5 py-1 rounded-full bg-black/30 backdrop-blur-md border border-white/20 text-[10px] sm:text-[11px] font-mono-num tracking-wider text-white/90 shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]">
            {String(activeIndex + 1).padStart(2, '0')} / {String(slides.length).padStart(2, '0')}
          </div>
          {slides.length > 1 && (
            <div className="flex items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={goPrev}
                aria-label="Previous hero slide"
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/15 hover:bg-white/28 border border-white/30 text-white flex items-center justify-center backdrop-blur-xl shadow-[0_6px_16px_-6px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.3)] transition-all"
              >
                <ChevronLeft className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </button>
              <button
                type="button"
                onClick={goNext}
                aria-label="Next hero slide"
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/15 hover:bg-white/28 border border-white/30 text-white flex items-center justify-center backdrop-blur-xl shadow-[0_6px_16px_-6px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.3)] transition-all"
              >
                <ChevronRight className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </button>
            </div>
          )}
        </div>

        {/* Bottom Content: Copy + Responsive Actions + Progress Slide Bars */}
        <div className="space-y-1.5 sm:space-y-3">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-2 sm:gap-4 text-white">
            <AnimatePresence mode="wait">
              <motion.div
                key={currentSlide.id}
                initial={
                  prefersReducedMotion
                    ? { opacity: 0 }
                    : { opacity: 0, y: 10, x: direction > 0 ? 12 : -12 }
                }
                animate={{ opacity: 1, y: 0, x: 0 }}
                exit={
                  prefersReducedMotion
                    ? { opacity: 0 }
                    : { opacity: 0, y: -6, x: direction > 0 ? -8 : 8 }
                }
                transition={{ duration: 0.3, ease: SLIDE_EASE }}
                className="max-w-2xl min-w-0"
              >
                {currentSlide.eyebrow && (
                  <p className="text-[10px] sm:text-xs font-medium text-white/80 tracking-wide truncate">
                    {currentSlide.eyebrow}
                  </p>
                )}
                <h1 className="text-sm sm:text-2xl lg:text-3xl font-semibold tracking-tight mt-0.5 sm:mt-1 text-balance leading-tight line-clamp-2">
                  {currentSlide.title}
                </h1>
                {currentSlide.description && (
                  <p className="hidden sm:block text-xs lg:text-sm text-white/85 mt-1.5 max-w-xl leading-relaxed line-clamp-2">
                    {currentSlide.description}
                  </p>
                )}
              </motion.div>
            </AnimatePresence>

            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2.5 shrink-0">
              {currentSlide.ctaLabel && currentSlide.ctaAction !== 'quick-order' && (
                <button
                  type="button"
                  onClick={() => handleSlideCta(currentSlide.ctaAction)}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 sm:px-5 py-1.5 sm:py-2.5 sm:min-h-[42px] text-[11px] sm:text-sm font-semibold rounded-full bg-white/95 text-[#0B0B0D] hover:bg-white shadow-[0_10px_24px_-8px_rgba(0,0,0,0.4),inset_0_1px_0_rgba(255,255,255,1)] whitespace-nowrap transition-all"
                >
                  <span>{currentSlide.ctaLabel}</span>
                  <ArrowRight className="w-3 h-3 sm:w-4 sm:h-4" />
                </button>
              )}
              {!isSignedIn && onRequireSignIn && (
                <button
                  type="button"
                  onClick={onRequireSignIn}
                  className="hidden sm:inline-flex items-center justify-center gap-2 px-5 py-2 sm:py-2.5 min-h-[42px] text-xs sm:text-sm font-semibold rounded-full bg-[var(--accent)] text-[var(--accent-foreground)] shadow-[0_10px_24px_-8px_var(--accent-ring)] whitespace-nowrap hover:opacity-95 transition-opacity"
                >
                  <Lock className="w-4 h-4" />
                  <span>Sign In to Order</span>
                </button>
              )}
              {cartItemCount > 0 && (
                <button
                  type="button"
                  data-cart-target="true"
                  onClick={onOpenCart}
                  className="hidden sm:inline-flex items-center justify-center gap-2 px-5 py-2 sm:py-2.5 min-h-[42px] text-xs sm:text-sm font-semibold rounded-full bg-white/95 text-[#0B0B0D] hover:bg-white shadow-[0_10px_24px_-8px_rgba(0,0,0,0.4)] whitespace-nowrap"
                >
                  <ShoppingCart className="w-4 h-4" />
                  <span>Cart</span>
                  <AnimatedCartBadge
                    count={cartItemCount}
                    signature={cartSignature || String(cartItemCount)}
                    wrapperClassName="inline-flex shrink-0"
                    badgeClassName="min-w-[20px] h-[20px] px-1.5 rounded-full bg-[var(--accent)] text-[var(--accent-foreground)] text-[11px] font-mono-num font-semibold inline-flex items-center justify-center"
                  />
                </button>
              )}
            </div>
          </div>

          {slides.length > 1 && (
            <div className="flex items-center gap-1.5 sm:gap-2" role="tablist" aria-label="Hero slides">
              {slides.map((slide, idx) => {
                const isActive = idx === activeIndex;
                return (
                  <button
                    key={slide.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    aria-label={`Go to slide ${idx + 1}: ${slide.title}`}
                    onClick={() => goToIndex(idx)}
                    className="py-1 flex items-center"
                  >
                    <span
                      className={`relative block h-1 sm:h-1.5 rounded-full overflow-hidden transition-all duration-300 ${
                        isActive ? 'w-8 sm:w-12 bg-white/30' : 'w-3 sm:w-4 bg-white/35 hover:bg-white/60'
                      }`}
                    >
                      {isActive && (
                        <motion.span
                          key={`progress-${slide.id}-${activeIndex}-${autoplayActive ? 'play' : 'pause'}`}
                          initial={{ scaleX: autoplayActive && !prefersReducedMotion ? 0 : 1 }}
                          animate={{ scaleX: 1 }}
                          transition={
                            autoplayActive && !prefersReducedMotion
                              ? { duration: autoplaySeconds, ease: 'linear' }
                              : { duration: 0.15 }
                          }
                          className="absolute inset-0 origin-left rounded-full bg-white"
                        />
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
