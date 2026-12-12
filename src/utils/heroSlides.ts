import type { HeroSlide, HeroSlideCtaAction, SiteSettings } from '../types';
import { BRAND_HERO_IMAGE, DEFAULT_HERO_SLIDES } from '../data/defaults';

export const MAX_HERO_SLIDES = 8;

const ALLOWED_CTA_ACTIONS: HeroSlideCtaAction[] = [
  'catalog',
  'categories',
  'cart',
  'quick-order',
  'sign-in',
];

export function getActiveHeroSlides(settings: SiteSettings): HeroSlide[] {
  const configured = Array.isArray(settings.heroSlides) ? settings.heroSlides : null;

  if (configured && configured.length > 0) {
    const activeSlides = configured.filter((s) => s && s.active !== false && s.title?.trim());
    if (activeSlides.length > 0) {
      return activeSlides;
    }
    return [
      {
        id: 'fallback-hero-settings',
        eyebrow: settings.headerText || DEFAULT_HERO_SLIDES[0].eyebrow,
        title: settings.homepageTitle || DEFAULT_HERO_SLIDES[0].title,
        description: settings.homepageDescription || DEFAULT_HERO_SLIDES[0].description,
        imageUrl: BRAND_HERO_IMAGE,
        ctaLabel: 'Browse Categories',
        ctaAction: 'categories',
        active: true,
      },
    ];
  }

  return DEFAULT_HERO_SLIDES.map((slide, idx) =>
    idx === 0
      ? {
          ...slide,
          eyebrow: settings.headerText || slide.eyebrow,
          title: settings.homepageTitle || slide.title,
          description: settings.homepageDescription || slide.description,
        }
      : slide
  );
}

export function getNextSlideIndex(currentIndex: number, totalSlides: number): number {
  if (totalSlides <= 1) return 0;
  return (currentIndex + 1) % totalSlides;
}

export function getPrevSlideIndex(currentIndex: number, totalSlides: number): number {
  if (totalSlides <= 1) return 0;
  return (currentIndex - 1 + totalSlides) % totalSlides;
}

export function reorderHeroSlides(slides: HeroSlide[], fromIndex: number, toIndex: number): HeroSlide[] {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= slides.length ||
    toIndex >= slides.length
  ) {
    return slides;
  }
  const next = [...slides];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export function sanitizeHeroSlides(slides: HeroSlide[]): HeroSlide[] {
  return slides
    .slice(0, MAX_HERO_SLIDES)
    .map((slide, idx) => {
      const safeId =
        (slide.id || `slide-${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) ||
        `slide-${idx + 1}`;
      const ctaAction: HeroSlideCtaAction = ALLOWED_CTA_ACTIONS.includes(
        slide.ctaAction as HeroSlideCtaAction
      )
        ? (slide.ctaAction as HeroSlideCtaAction)
        : 'catalog';
      return {
        id: safeId,
        eyebrow: (slide.eyebrow || '').trim().slice(0, 140),
        title: (slide.title || 'Wholesale Highlight').trim().slice(0, 140),
        description: (slide.description || '').trim().slice(0, 320),
        imageUrl: (slide.imageUrl || BRAND_HERO_IMAGE).trim().slice(0, 90000),
        ctaLabel: (slide.ctaLabel || '').trim().slice(0, 40),
        ctaAction,
        active: slide.active !== false,
      };
    });
}

export function createBlankHeroSlide(index: number): HeroSlide {
  return {
    id: `slide-${Date.now().toString(36)}-${index + 1}`,
    eyebrow: 'Wholesale announcement · Direct dispatch',
    title: `Featured Supply Highlight ${index + 1}`,
    description:
      'Highlight seasonal inventory arrivals, bulk volume discounts, or metro delivery schedules here.',
    imageUrl: BRAND_HERO_IMAGE,
    ctaLabel: 'Browse Catalog',
    ctaAction: 'catalog',
    active: true,
  };
}
