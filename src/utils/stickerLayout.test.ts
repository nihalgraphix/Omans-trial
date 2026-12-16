import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeStickerSheetLayout,
  DEFAULT_STICKER_LAYOUT,
  resolvePaperDimensions,
  resolveStickerDimensions,
  type StickerLayoutConfig,
} from './stickerLayout';

test('resolveStickerDimensions supports preset and clamped custom sizes', () => {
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

test('computeStickerSheetLayout auto-fits A4 Portrait 75x50 stickers into 2x5 = 10 per page', () => {
  const layout = computeStickerSheetLayout({
    ...DEFAULT_STICKER_LAYOUT,
    paperId: 'a4',
    orientation: 'portrait',
    layoutMode: 'auto',
    sizeId: '75x50',
    copies: 12,
  });

  assert.equal(layout.cols, 2);
  assert.equal(layout.rows, 5);
  assert.equal(layout.perPage, 10);
  assert.equal(layout.totalPages, 2);
  assert.equal(layout.exceedsPaperWidth, false);
  assert.equal(layout.exceedsPaperHeight, false);
  assert.equal(layout.placements[10].pageIndex, 1);
  assert.equal(layout.placements[10].slotIndex, 0);
});

test('computeStickerSheetLayout handles skipSlots and custom grid overflow detection cleanly', () => {
  const layout = computeStickerSheetLayout({
    ...DEFAULT_STICKER_LAYOUT,
    paperId: 'a4',
    orientation: 'portrait',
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
  const paper = resolvePaperDimensions(config, 75, 50);
  assert.equal(paper.widthMm, 297);
  assert.equal(paper.heightMm, 210);
});
