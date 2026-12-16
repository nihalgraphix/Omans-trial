import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeStickerSheetLayout,
  DEFAULT_STICKER_LAYOUT,
  resolvePaperDimensions,
  resolveStickerDimensions,
  type StickerLayoutConfig,
} from './stickerLayout';

test('resolveStickerDimensions supports 49x30 default, 70x50, 50x30 presets, and clamped custom sizes', () => {
  const defaultPreset = resolveStickerDimensions({
    sizeId: '49x30',
    customStickerWidthMm: 49,
    customStickerHeightMm: 30,
  });
  assert.equal(defaultPreset.widthMm, 49);
  assert.equal(defaultPreset.heightMm, 30);

  const preset70 = resolveStickerDimensions({
    sizeId: '70x50',
    customStickerWidthMm: 70,
    customStickerHeightMm: 50,
  });
  assert.equal(preset70.widthMm, 70);
  assert.equal(preset70.heightMm, 50);

  const preset = resolveStickerDimensions({
    sizeId: '50x30',
    customStickerWidthMm: 75,
    customStickerHeightMm: 50,
  });
  assert.equal(preset.widthMm, 50);
  assert.equal(preset.heightMm, 30);

  const custom = resolveStickerDimensions({
    sizeId: 'custom',
    customStickerWidthMm: 88,
    customStickerHeightMm: 10, // clamped to min 20
  });
  assert.equal(custom.widthMm, 88);
  assert.equal(custom.heightMm, 20);
});

test('DEFAULT_STICKER_LAYOUT fits 49x30 mm stickers on A4 Landscape with zero margins (6x7 = 42/page)', () => {
  const layout = computeStickerSheetLayout(DEFAULT_STICKER_LAYOUT);
  assert.equal(layout.paperId, 'a4');
  assert.equal(layout.paperWidthMm, 297);
  assert.equal(layout.paperHeightMm, 210);
  assert.equal(layout.stickerWidthMm, 49);
  assert.equal(layout.stickerHeightMm, 30);
  assert.equal(layout.marginTopMm, 0);
  assert.equal(layout.marginRightMm, 0);
  assert.equal(layout.marginBottomMm, 0);
  assert.equal(layout.marginLeftMm, 0);
  assert.equal(layout.cols, 6);
  assert.equal(layout.rows, 7);
  assert.equal(layout.perPage, 42);
  assert.equal(layout.originXMm, 0);
  assert.equal(layout.originYMm, 0);
  assert.equal(layout.exceedsPaperWidth, false);
  assert.equal(layout.exceedsPaperHeight, false);
});

test('computeStickerSheetLayout produces exact thermal 1:1 pages when paperId is thermal', () => {
  const layout = computeStickerSheetLayout({
    ...DEFAULT_STICKER_LAYOUT,
    paperId: 'thermal',
    sizeId: '75x50',
    copies: 3,
  });

  assert.equal(layout.isThermalSingle, true);
  assert.equal(layout.paperWidthMm, 75);
  assert.equal(layout.paperHeightMm, 50);
  assert.equal(layout.perPage, 1);
  assert.equal(layout.totalPages, 3);
  assert.equal(layout.placements.length, 3);
  assert.equal(layout.placements[2].pageIndex, 2);
});

test('computeStickerSheetLayout honors independent top, right, bottom, and left margins', () => {
  // With 15mm right margin on A4 Portrait (210mm) and 70x50 stickers, 3x70=210 doesn't fit (avail=195), so auto-fit reduces to 2 cols
  const constrained = computeStickerSheetLayout({
    ...DEFAULT_STICKER_LAYOUT,
    sizeId: '70x50',
    orientation: 'portrait',
    marginTopMm: 12,
    marginRightMm: 15,
    marginBottomMm: 50, // availH = 297 - 12 - 50 = 235 -> 4 rows of 50mm
    marginLeftMm: 8,
    copies: 10,
  });

  assert.equal(constrained.cols, 2);
  assert.equal(constrained.rows, 4);
  assert.equal(constrained.originXMm, 8);
  assert.equal(constrained.originYMm, 12);
  assert.equal(constrained.exceedsPaperWidth, false);
  assert.equal(constrained.exceedsPaperHeight, false);

  // Explicit custom grid that violates right or bottom margin flags overflow cleanly
  const overflowBottomRight = computeStickerSheetLayout({
    ...DEFAULT_STICKER_LAYOUT,
    sizeId: '70x50',
    orientation: 'portrait',
    layoutMode: 'custom',
    customCols: 3,
    customRows: 5,
    marginTopMm: 10,
    marginRightMm: 10,
    marginBottomMm: 45, // 10 + 250 + 45 = 305 > 297
    marginLeftMm: 5, // 5 + 210 + 10 = 225 > 210
  });
  assert.equal(overflowBottomRight.exceedsPaperWidth, true);
  assert.equal(overflowBottomRight.exceedsPaperHeight, true);
});

test('computeStickerSheetLayout handles skipSlots and custom grid overflow detection cleanly', () => {
  const layout = computeStickerSheetLayout({
    ...DEFAULT_STICKER_LAYOUT,
    paperId: 'a4',
    orientation: 'portrait',
    sizeId: '75x50',
    layoutMode: 'custom',
    customCols: 2,
    customRows: 5,
    skipSlots: 3,
    copies: 9,
  });

  // 3 skipped + 9 copies = 12 slots -> 2 pages (10 per page)
  assert.equal(layout.totalPages, 2);
  assert.equal(layout.firstPageSlots[0].status, 'skipped');
  assert.equal(layout.firstPageSlots[2].status, 'skipped');
  assert.equal(layout.firstPageSlots[3].status, 'filled');
  assert.equal(layout.firstPageSlots[3].copyNumber, 1);

  const overflowLayout = computeStickerSheetLayout({
    ...DEFAULT_STICKER_LAYOUT,
    paperId: 'a5',
    orientation: 'portrait',
    sizeId: '75x50',
    layoutMode: 'custom',
    customCols: 3, // 3 * 75 = 225mm > 148mm A5 width
    customRows: 2,
    copies: 6,
  });
  assert.equal(overflowLayout.exceedsPaperWidth, true);
});

test('resolvePaperDimensions flips landscape width and height properly', () => {
  const config: StickerLayoutConfig = {
    ...DEFAULT_STICKER_LAYOUT,
    paperId: 'a4',
    orientation: 'landscape',
  };
  const paper = resolvePaperDimensions(config, 70, 50);
  assert.equal(paper.widthMm, 297);
  assert.equal(paper.heightMm, 210);
});
