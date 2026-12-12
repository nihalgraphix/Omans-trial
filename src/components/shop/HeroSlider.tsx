import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, ChevronLeft, ChevronRight, Lock, ShoppingCart, Zap } from 'lucide-react';
import type { HeroSlideCtaAction, SiteSettings } from '../../types';
import { getActiveHeroSlides, getNextSlideIndex, getPrevSlideIndex } from '../../utils/heroSlides';

interface HeroSliderProps {
  settings: SiteSettings;
  isSignedIn: boolean;
  cartItemCount: number;
  onOpenQuickOrder: () => void;
  onOpenCart: () => void;
  onOpenCategories?: () => void;
  onRequireSignIn?: () => void;
  onScrollToCatalog?: () => void;
}

export function HeroSlider({
  settings,
  isSignedIn,
  cartItemCount,
  onOpenQuickOrder,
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
      case 'quick-order':
        onOpenQuickOrder();
        break;
      case 'sign-in':
        onRequireSignIn?.();
        break;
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
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') goNext();
        if (e.key === 'ArrowLeft') goPrev();
      }}
      className="relative rounded-[20px] sm:rounded-[24px] overflow-hidden border border-[#E9EBEF] dark:border-[#30333A] min-h-[260px] sm:min-h-[296px] flex flex-col justify-between bg-[#14171D]"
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
          <div className="absolute inset-0 bg-gradient-to-tr from-[#101114]/92 via-[#101114]/65 to-[#101114]/25" />
        </motion.div>
      </AnimatePresence>

      {/* Top Row: Slide Counter & Prev/Next Arrows */}
      <div className="relative z-10 px-4 sm:px-8 pt-4 sm:pt-5 flex items-center justify-between gap-4">
        <div className="text-[11px] font-mono-num tracking-wider text-white/80">
          {String(activeIndex + 1).padStart(2, '0')} / {String(slides.length).padStart(2, '0')}
        </div>
        {slides.length > 1 && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={goPrev}
              aria-label="Previous hero slide"
              className="w-10 h-10 sm:w-9 sm:h-9 rounded-xl bg-black/40 hover:bg-black/60 border border-white/20 text-white flex items-center justify-center backdrop-blur-xs transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={goNext}
              aria-label="Next hero slide"
              className="w-10 h-10 sm:w-9 sm:h-9 rounded-xl bg-black/40 hover:bg-black/60 border border-white/20 text-white flex items-center justify-center backdrop-blur-xs transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Main Slide Copy + Actions */}
      <div className="relative z-10 px-4 sm:px-8 pt-5 pb-4 sm:pb-5 flex flex-col xl:flex-row xl:items-end justify-between gap-4 sm:gap-5 text-white">
        <AnimatePresence mode="wait">
          <motion.div
            key={currentSlide.id}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="max-w-2xl"
          >
            {currentSlide.eyebrow && (
              <p className="text-[11px] sm:text-xs font-medium text-white/80 tracking-wide">{currentSlide.eyebrow}</p>
            )}
            <h1 className="text-xl sm:text-3xl font-semibold tracking-tight mt-1.5 text-balance leading-snug">
              {currentSlide.title}
            </h1>
            {currentSlide.description && (
              <p className="text-xs sm:text-sm text-white/85 mt-2 max-w-xl leading-relaxed">
                {currentSlide.description}
              </p>
            )}
          </motion.div>
        </AnimatePresence>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {currentSlide.ctaLabel && currentSlide.ctaAction !== 'quick-order' && (
            <button
              type="button"
              onClick={() => handleSlideCta(currentSlide.ctaAction)}
              className="inline-flex items-center justify-center gap-2 px-3.5 sm:px-4 py-2.5 min-h-[42px] text-xs sm:text-sm font-medium rounded-xl bg-white text-[#17191C] hover:bg-white/90 shadow-md whitespace-nowrap transition-colors"
            >
              <span>{currentSlide.ctaLabel}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onOpenQuickOrder}
            className="inline-flex items-center justify-center gap-2 px-3.5 sm:px-4 py-2.5 min-h-[42px] text-xs sm:text-sm font-medium rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/25 backdrop-blur-xs whitespace-nowrap transition-colors"
          >
            <Zap className="w-4 h-4" />
            <span>Quick Order Pad</span>
          </button>
          {!isSignedIn && onRequireSignIn && (
            <button
              type="button"
              onClick={onRequireSignIn}
              className="inline-flex items-center justify-center gap-2 px-3.5 sm:px-4 py-2.5 min-h-[42px] text-xs sm:text-sm font-medium rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] shadow-lg whitespace-nowrap hover:opacity-95 transition-opacity"
            >
              <Lock className="w-4 h-4" />
              <span>Sign In to Order</span>
            </button>
          )}
          {cartItemCount > 0 && (
            <button
              type="button"
              onClick={onOpenCart}
              className="inline-flex items-center justify-center gap-2 px-3.5 sm:px-4 py-2.5 min-h-[42px] text-xs sm:text-sm font-medium rounded-xl bg-white text-[#17191C] shadow-lg whitespace-nowrap"
            >
              <ShoppingCart className="w-4 h-4" />
              <span>View Cart ({cartItemCount})</span>
            </button>
          )}
        </div>
      </div>

      {/* Bottom Slide Indicator Bars */}
      {slides.length > 1 && (
        <div className="relative z-10 px-4 sm:px-8 pb-4 sm:pb-5 flex items-center gap-2" role="tablist" aria-label="Hero slides">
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
                className="py-2 flex items-center"
              >
                <span
                  className={`block h-1.5 rounded-full transition-all ${
                    isActive ? 'w-10 bg-white' : 'w-4 bg-white/35 hover:bg-white/60'
                  }`}
                />
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
