import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, ChevronLeft, ChevronRight, Lock, ShoppingCart } from 'lucide-react';
import type { HeroSlideCtaAction, SiteSettings } from '../../types';
import { getActiveHeroSlides, getNextSlideIndex, getPrevSlideIndex } from '../../utils/heroSlides';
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
  const slides = useMemo(() => getActiveHeroSlides(settings), [settings]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  // Keep index valid when Admin edits or removes slides live
  useEffect(() => {
    if (activeIndex >= slides.length) {
      setActiveIndex(0);
    }
  }, [activeIndex, slides.length]);

  const autoplaySeconds = settings.heroAutoplaySeconds ?? 6;

  useEffect(() => {
    if (paused || slides.length <= 1 || autoplaySeconds <= 0) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => getNextSlideIndex(prev, slides.length));
    }, autoplaySeconds * 1000);
    return () => window.clearInterval(timer);
  }, [paused, slides.length, autoplaySeconds]);

  const currentSlide = slides[activeIndex] ?? slides[0];
  if (!currentSlide) return null;

  const goNext = () => setActiveIndex((prev) => getNextSlideIndex(prev, slides.length));
  const goPrev = () => setActiveIndex((prev) => getPrevSlideIndex(prev, slides.length));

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

  const hasBrokenImage = !currentSlide.imageUrl || brokenImages[currentSlide.id];

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Featured wholesale highlights"
      data-banner-ratio="8:3"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') goNext();
        if (e.key === 'ArrowLeft') goPrev();
      }}
      className="relative w-full aspect-[8/3] rounded-[28px] overflow-hidden border border-black/[0.08] dark:border-white/[0.12] bg-[#14171D] shadow-[0_24px_54px_-22px_rgba(15,23,42,0.34),inset_0_1px_0_rgba(255,255,255,0.2)]"
    >
      {/* Animated Slide Backdrop */}
      <AnimatePresence mode="wait">
        <motion.div
          key={`${currentSlide.id}-${currentSlide.imageUrl}`}
          initial={{ opacity: 0.25, scale: 1.02 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0.2 }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          className="absolute inset-0"
        >
          {hasBrokenImage ? (
            <div className="w-full h-full bg-gradient-to-br from-[#171B24] via-[#1E2433] to-[#0F1218]" />
          ) : (
            <img
              src={currentSlide.imageUrl}
              alt={currentSlide.title}
              referrerPolicy="no-referrer"
              onError={() => setBrokenImages((prev) => ({ ...prev, [currentSlide.id]: true }))}
              className="w-full h-full object-cover"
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

        {/* Bottom Content: Copy + Responsive Actions + Slide Bars */}
        <div className="space-y-1.5 sm:space-y-3">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-2 sm:gap-4 text-white">
            <AnimatePresence mode="wait">
              <motion.div
                key={currentSlide.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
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
                    onClick={() => setActiveIndex(idx)}
                    className="py-1 flex items-center"
                  >
                    <span
                      className={`block h-1 sm:h-1.5 rounded-full transition-all ${
                        isActive ? 'w-7 sm:w-10 bg-white' : 'w-3 sm:w-4 bg-white/35 hover:bg-white/60'
                      }`}
                    />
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
