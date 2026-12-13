import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SITE_SETTINGS } from '../data/defaults';
import type { HeroSlide } from '../types';
import {
  filterCustomHeroSlides,
  getActiveHeroSlides,
  getNextSlideIndex,
  getPrevSlideIndex,
  isLegacyPresetSlide,
  reorderHeroSlides,
  sanitizeHeroSlides,
  MAX_HERO_SLIDES,
} from './heroSlides';

const CUSTOM_SLIDES: HeroSlide[] = [
  {
    id: 'custom-1',
    eyebrow: 'Seasonal Harvest',
    title: 'Fresh Bulk Spices Arrival',
    description: 'Direct warehouse rates on new harvest packs.',
    imageUrl: 'https://example.com/spices.jpg',
    ctaLabel: 'Browse Catalog',
    ctaAction: 'catalog',
    active: true,
  },
  {
    id: 'custom-2',
    eyebrow: 'Trade Offer',
    title: 'Festival Carton Bundles',
    description: 'Order cartons with same-day dispatch.',
    imageUrl: 'https://example.com/bundles.jpg',
    ctaLabel: 'Open Categories',
    ctaAction: 'categories',
    active: true,
  },
  {
    id: 'custom-3',
    eyebrow: 'Wholesale Notice',
    title: 'Morning Dispatch Schedule',
    description: 'Cut-off time 10 AM for metro routes.',
    imageUrl: '',
    ctaLabel: '',
    ctaAction: 'catalog',
    active: true,
  },
];

test('Hero Slider utilities (no presets)', async (t) => {
  await t.test('wraps next and previous slide indices cleanly', () => {
    assert.equal(getNextSlideIndex(0, 3), 1);
    assert.equal(getNextSlideIndex(2, 3), 0);
    assert.equal(getPrevSlideIndex(0, 3), 2);
    assert.equal(getPrevSlideIndex(1, 3), 0);
    assert.equal(getNextSlideIndex(0, 1), 0);
  });

  await t.test('returns empty list when no custom slides are configured or all are hidden', () => {
    assert.deepEqual(getActiveHeroSlides(DEFAULT_SITE_SETTINGS), []);

    const allHidden = {
      ...DEFAULT_SITE_SETTINGS,
      heroSlides: [{ ...CUSTOM_SLIDES[0], active: false }],
    };
    assert.deepEqual(getActiveHeroSlides(allHidden), []);

    const withOneHidden = {
      ...DEFAULT_SITE_SETTINGS,
      heroSlides: [
        { ...CUSTOM_SLIDES[0], active: false },
        { ...CUSTOM_SLIDES[1], active: true },
      ],
    };
    const active = getActiveHeroSlides(withOneHidden);
    assert.equal(active.length, 1);
    assert.equal(active[0].id, 'custom-2');
  });

  await t.test('strips legacy preset slides while preserving admin-created custom slides', () => {
    const legacy: HeroSlide = {
      id: 'slide-depot-supply',
      eyebrow: 'Old preset',
      title: 'Direct Wholesale Supply',
      description: 'Old preset copy',
      imageUrl: '/src/assets/images/hero_wholesale_depot_1796651055180.jpg',
      active: true,
    };
    assert.equal(isLegacyPresetSlide(legacy), true);
    assert.equal(isLegacyPresetSlide(CUSTOM_SLIDES[0]), false);

    const filtered = filterCustomHeroSlides([legacy, CUSTOM_SLIDES[0]]);
    assert.equal(filtered.length, 1);
    assert.equal(filtered[0].id, 'custom-1');
  });

  await t.test('reorders slides immutably and ignores out-of-bounds moves', () => {
    const original = [...CUSTOM_SLIDES];
    const moved = reorderHeroSlides(original, 0, 2);
    assert.deepEqual(
      moved.map((s) => s.id),
      ['custom-2', 'custom-3', 'custom-1']
    );
    assert.equal(original[0].id, 'custom-1');
    assert.deepEqual(reorderHeroSlides(original, -1, 1), original);
  });

  await t.test('sanitizes slide count, IDs, strings, and CTA actions without injecting preset images', () => {
    const oversized = Array.from({ length: 12 }, (_, idx) => ({
      id: `bad id!! ${idx}`,
      eyebrow: '  Eyebrow  ',
      title: '  Title  ',
      description: '  Desc  ',
      imageUrl: '   ',
      ctaLabel: '  Shop  ',
      ctaAction: 'invalid-action' as unknown as 'catalog',
      active: true,
    }));
    const cleaned = sanitizeHeroSlides(oversized);
    assert.equal(cleaned.length, MAX_HERO_SLIDES);
    assert.equal(cleaned[0].id, 'badid0');
    assert.equal(cleaned[0].ctaAction, 'catalog');
    assert.equal(cleaned[0].title, 'Title');
    assert.equal(cleaned[0].imageUrl, '');
  });
});
