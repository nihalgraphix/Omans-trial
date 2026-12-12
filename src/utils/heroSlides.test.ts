import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SITE_SETTINGS, DEFAULT_HERO_SLIDES } from '../data/defaults';
import {
  getActiveHeroSlides,
  getNextSlideIndex,
  getPrevSlideIndex,
  reorderHeroSlides,
  sanitizeHeroSlides,
  MAX_HERO_SLIDES,
} from './heroSlides';

test('Hero Slider utilities', async (t) => {
  await t.test('wraps next and previous slide indices cleanly', () => {
    assert.equal(getNextSlideIndex(0, 3), 1);
    assert.equal(getNextSlideIndex(2, 3), 0);
    assert.equal(getPrevSlideIndex(0, 3), 2);
    assert.equal(getPrevSlideIndex(1, 3), 0);
    assert.equal(getNextSlideIndex(0, 1), 0);
  });

  await t.test('filters inactive slides and falls back when all configured slides are hidden', () => {
    const withOneHidden = {
      ...DEFAULT_SITE_SETTINGS,
      heroSlides: [
        { ...DEFAULT_HERO_SLIDES[0], active: false },
        { ...DEFAULT_HERO_SLIDES[1], active: true },
      ],
    };
    const active = getActiveHeroSlides(withOneHidden);
    assert.equal(active.length, 1);
    assert.equal(active[0].id, DEFAULT_HERO_SLIDES[1].id);

    const allHidden = {
      ...DEFAULT_SITE_SETTINGS,
      homepageTitle: 'Fallback Title',
      heroSlides: [{ ...DEFAULT_HERO_SLIDES[0], active: false }],
    };
    const fallback = getActiveHeroSlides(allHidden);
    assert.equal(fallback.length, 1);
    assert.equal(fallback[0].title, 'Fallback Title');
  });

  await t.test('reorders slides immutably and ignores out-of-bounds moves', () => {
    const original = [...DEFAULT_HERO_SLIDES];
    const moved = reorderHeroSlides(original, 0, 2);
    assert.deepEqual(
      moved.map((s) => s.id),
      [original[1].id, original[2].id, original[0].id]
    );
    assert.equal(original[0].id, DEFAULT_HERO_SLIDES[0].id);
    assert.deepEqual(reorderHeroSlides(original, -1, 1), original);
  });

  await t.test('sanitizes slide count, IDs, strings, and CTA actions', () => {
    const oversized = Array.from({ length: 12 }, (_, idx) => ({
      id: `bad id!! ${idx}`,
      eyebrow: '  Eyebrow  ',
      title: '  Title  ',
      description: '  Desc  ',
      imageUrl: '  /img.jpg  ',
      ctaLabel: '  Shop  ',
      ctaAction: 'invalid-action' as unknown as 'catalog',
      active: true,
    }));
    const cleaned = sanitizeHeroSlides(oversized);
    assert.equal(cleaned.length, MAX_HERO_SLIDES);
    assert.equal(cleaned[0].id, 'badid0');
    assert.equal(cleaned[0].ctaAction, 'catalog');
    assert.equal(cleaned[0].title, 'Title');
  });
});
