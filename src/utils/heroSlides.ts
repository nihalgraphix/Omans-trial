import type { HeroSlide, HeroSlideCtaAction, SiteSettings } from '../types';

export const MAX_HERO_SLIDES = 8;

const ALLOWED_CTA_ACTIONS: HeroSlideCtaAction[] = [
  'catalog',
  'categories',
  'cart',
  'quick-order',
  'sign-in',
];

export const LEGACY_PRESET_SLIDE_IDS = new Set([
  'slide-depot-supply',
  'slide-bulk-volume',
  'slide-express-dispatch',
  'fallback-hero-settings',
]);

export function isLegacyPresetSlide(slide: Partial<HeroSlide> | null | undefined): boolean {
  if (!slide) return true;
  if (slide.id && LEGACY_PRESET_SLIDE_IDS.has(slide.id)) return true;
  if (
    typeof slide.imageUrl === 'string' &&
    /^\/src\/assets\/images\/hero_(wholesale_depot|bulk_supply_pallets|express_dispatch_fleet)_/.test(
      slide.imageUrl.trim()
    )
  ) {
    return true;
  }
  return false;
}

export function filterCustomHeroSlides(slides: HeroSlide[] | undefined | null): HeroSlide[] {
  if (!Array.isArray(slides)) return [];
  return slides.filter((s) => Boolean(s) && !isLegacyPresetSlide(s));
}

export function getActiveHeroSlides(settings: SiteSettings): HeroSlide[] {
  const customSlides = filterCustomHeroSlides(settings.heroSlides);
  return customSlides.filter(
    (s) => s.active !== false && Boolean(s.title?.trim() || s.imageUrl?.trim())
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
  return filterCustomHeroSlides(slides)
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
        title: (slide.title || '').trim().slice(0, 140),
        description: (slide.description || '').trim().slice(0, 320),
        imageUrl: (slide.imageUrl || '').trim().slice(0, 90000),
        ctaLabel: (slide.ctaLabel || '').trim().slice(0, 40),
        ctaAction,
        active: slide.active !== false,
      };
    });
}

export function createBlankHeroSlide(index: number): HeroSlide {
  return {
    id: `custom-slide-${Date.now().toString(36)}-${index + 1}`,
    eyebrow: '',
    title: '',
    description: '',
    imageUrl: '',
    ctaLabel: 'Browse Catalog',
    ctaAction: 'catalog',
    active: true,
  };
}
