import {
  STICKER_SIZE_PRESETS,
  type StickerSizeId,
} from './barcode128';

export type StickerPaperId = 'thermal' | 'a4' | 'letter' | 'a5' | 'custom';
export type StickerOrientation = 'portrait' | 'landscape';
export type StickerLayoutMode = 'auto' | 'custom';
export type StickerCutGuideStyle = 'border' | 'dashed' | 'crop_marks' | 'none';

export interface StickerPaperSpec {
  id: StickerPaperId;
  label: string;
  widthMm: number;
  heightMm: number;
  description: string;
}

export const STICKER_PAPER_PRESETS: Record<StickerPaperId, StickerPaperSpec> = {
  thermal: {
    id: 'thermal',
    label: 'Thermal Single',
    widthMm: 75,
    heightMm: 50,
    description: '1:1 exact label roll size',
  },
  a4: {
    id: 'a4',
    label: 'A4 Sheet',
    widthMm: 210,
    heightMm: 297,
    description: '210 × 297 mm standard',
  },
  letter: {
    id: 'letter',
    label: 'US Letter',
    widthMm: 215.9,
    heightMm: 279.4,
    description: '216 × 279 mm',
  },
  a5: {
    id: 'a5',
    label: 'A5 Half-Sheet',
    widthMm: 148,
    heightMm: 210,
    description: '148 × 210 mm',
  },
  custom: {
    id: 'custom',
    label: 'Custom Paper',
    widthMm: 210,
    heightMm: 297,
    description: 'Custom sheet W × H',
  },
};

export interface StickerLayoutConfig {
  sizeId: StickerSizeId | 'custom';
  customStickerWidthMm: number;
  customStickerHeightMm: number;
  paperId: StickerPaperId;
  customPaperWidthMm: number;
  customPaperHeightMm: number;
  orientation: StickerOrientation;
  layoutMode: StickerLayoutMode;
  copies: number;
  customCols: number;
  customRows: number;
  marginTopMm: number;
  marginRightMm: number;
  marginBottomMm: number;
  marginLeftMm: number;
  gapXMm: number;
  gapYMm: number;
  centerOnPage: boolean;
  skipSlots: number;
  cutGuide: StickerCutGuideStyle;
}

export const DEFAULT_STICKER_LAYOUT: StickerLayoutConfig = {
  sizeId: '49x30',
  customStickerWidthMm: 49,
  customStickerHeightMm: 30,
  paperId: 'a4',
  customPaperWidthMm: 210,
  customPaperHeightMm: 297,
  orientation: 'landscape',
  layoutMode: 'auto',
  copies: 1,
  customCols: 6,
  customRows: 7,
  marginTopMm: 0,
  marginRightMm: 0,
  marginBottomMm: 0,
  marginLeftMm: 0,
  gapXMm: 0,
  gapYMm: 0,
  centerOnPage: false,
  skipSlots: 0,
  cutGuide: 'border',
};

export interface StickerPlacement {
  copyIndex: number;
  pageIndex: number;
  slotIndex: number;
  col: number;
  row: number;
  xMm: number;
  yMm: number;
  wMm: number;
  hMm: number;
}

export interface StickerSlotPreview {
  slotIndex: number;
  col: number;
  row: number;
  xMm: number;
  yMm: number;
  wMm: number;
  hMm: number;
  status: 'skipped' | 'filled' | 'empty';
  copyNumber?: number;
}

export interface ComputedStickerSheetLayout {
  paperId: StickerPaperId;
  paperLabel: string;
  paperWidthMm: number;
  paperHeightMm: number;
  stickerWidthMm: number;
  stickerHeightMm: number;
  cols: number;
  rows: number;
  perPage: number;
  copies: number;
  skipSlots: number;
  totalPages: number;
  usedWidthMm: number;
  usedHeightMm: number;
  marginTopMm: number;
  marginRightMm: number;
  marginBottomMm: number;
  marginLeftMm: number;
  originXMm: number;
  originYMm: number;
  gapXMm: number;
  gapYMm: number;
  exceedsPaperWidth: boolean;
  exceedsPaperHeight: boolean;
  isThermalSingle: boolean;
  cutGuide: StickerCutGuideStyle;
  placements: StickerPlacement[];
  firstPageSlots: StickerSlotPreview[];
}

function clamp(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

export function resolveStickerDimensions(config: Pick<
  StickerLayoutConfig,
  'sizeId' | 'customStickerWidthMm' | 'customStickerHeightMm'
>): { widthMm: number; heightMm: number; label: string } {
  if (config.sizeId === 'custom') {
    const w = Math.round(clamp(config.customStickerWidthMm, 25, 190) * 10) / 10;
    const h = Math.round(clamp(config.customStickerHeightMm, 20, 190) * 10) / 10;
    return { widthMm: w, heightMm: h, label: `${w} × ${h} mm` };
  }
  const preset = STICKER_SIZE_PRESETS[config.sizeId] || STICKER_SIZE_PRESETS['49x30'];
  return { widthMm: preset.widthMm, heightMm: preset.heightMm, label: preset.label };
}

export function resolvePaperDimensions(
  config: StickerLayoutConfig,
  stickerW: number,
  stickerH: number
): { widthMm: number; heightMm: number; label: string } {
  if (config.paperId === 'thermal') {
    return {
      widthMm: stickerW,
      heightMm: stickerH,
      label: `Thermal ${stickerW}×${stickerH} mm`,
    };
  }
  const base =
    config.paperId === 'custom'
      ? {
          w: clamp(config.customPaperWidthMm, 40, 450),
          h: clamp(config.customPaperHeightMm, 40, 450),
          label: 'Custom',
        }
      : {
          w: STICKER_PAPER_PRESETS[config.paperId].widthMm,
          h: STICKER_PAPER_PRESETS[config.paperId].heightMm,
          label: STICKER_PAPER_PRESETS[config.paperId].label,
        };

  const widthMm = config.orientation === 'landscape' ? Math.max(base.w, base.h) : Math.min(base.w, base.h);
  const heightMm = config.orientation === 'landscape' ? Math.min(base.w, base.h) : Math.max(base.w, base.h);
  return {
    widthMm: Math.round(widthMm * 10) / 10,
    heightMm: Math.round(heightMm * 10) / 10,
    label: `${base.label} ${config.orientation === 'landscape' ? 'Landscape' : 'Portrait'}`,
  };
}

/**
 * Pure geometry solver calculating exact sticker grid placement in millimetres
 * shared identically by the Live Sheet Preview, jsPDF generator, and Browser Print.
 */
export function computeStickerSheetLayout(
  config: StickerLayoutConfig
): ComputedStickerSheetLayout {
  const sticker = resolveStickerDimensions(config);
  const paper = resolvePaperDimensions(config, sticker.widthMm, sticker.heightMm);
  const copies = Math.round(clamp(config.copies, 1, 120));

  if (config.paperId === 'thermal') {
    const placements: StickerPlacement[] = Array.from({ length: copies }, (_, idx) => ({
      copyIndex: idx,
      pageIndex: idx,
      slotIndex: 0,
      col: 0,
      row: 0,
      xMm: 0,
      yMm: 0,
      wMm: sticker.widthMm,
      hMm: sticker.heightMm,
    }));

    return {
      paperId: 'thermal',
      paperLabel: paper.label,
      paperWidthMm: paper.widthMm,
      paperHeightMm: paper.heightMm,
      stickerWidthMm: sticker.widthMm,
      stickerHeightMm: sticker.heightMm,
      cols: 1,
      rows: 1,
      perPage: 1,
      copies,
      skipSlots: 0,
      totalPages: copies,
      usedWidthMm: sticker.widthMm,
      usedHeightMm: sticker.heightMm,
      marginTopMm: 0,
      marginRightMm: 0,
      marginBottomMm: 0,
      marginLeftMm: 0,
      originXMm: 0,
      originYMm: 0,
      gapXMm: 0,
      gapYMm: 0,
      exceedsPaperWidth: false,
      exceedsPaperHeight: false,
      isThermalSingle: true,
      cutGuide: config.cutGuide,
      placements,
      firstPageSlots: [
        {
          slotIndex: 0,
          col: 0,
          row: 0,
          xMm: 0,
          yMm: 0,
          wMm: sticker.widthMm,
          hMm: sticker.heightMm,
          status: 'filled',
          copyNumber: 1,
        },
      ],
    };
  }

  const marginTopMm = clamp(config.marginTopMm, 0, 60);
  const marginRightMm = clamp(config.marginRightMm ?? 0, 0, 60);
  const marginBottomMm = clamp(config.marginBottomMm ?? 0, 0, 60);
  const marginLeftMm = clamp(config.marginLeftMm, 0, 60);
  const gapXMm = clamp(config.gapXMm, 0, 30);
  const gapYMm = clamp(config.gapYMm, 0, 30);

  const availW = Math.max(10, paper.widthMm - marginLeftMm - marginRightMm);
  const availH = Math.max(10, paper.heightMm - marginTopMm - marginBottomMm);

  const autoCols = Math.max(1, Math.floor((availW + gapXMm + 0.001) / (sticker.widthMm + gapXMm)));
  const autoRows = Math.max(1, Math.floor((availH + gapYMm + 0.001) / (sticker.heightMm + gapYMm)));

  const cols =
    config.layoutMode === 'custom'
      ? Math.round(clamp(config.customCols, 1, 10))
      : autoCols;
  const rows =
    config.layoutMode === 'custom'
      ? Math.round(clamp(config.customRows, 1, 20))
      : autoRows;

  const perPage = cols * rows;
  const usedWidthMm = cols * sticker.widthMm + Math.max(0, cols - 1) * gapXMm;
  const usedHeightMm = rows * sticker.heightMm + Math.max(0, rows - 1) * gapYMm;

  const exceedsPaperWidth = marginLeftMm + usedWidthMm + marginRightMm > paper.widthMm + 0.05;
  const exceedsPaperHeight = marginTopMm + usedHeightMm + marginBottomMm > paper.heightMm + 0.05;

  const originXMm = config.centerOnPage
    ? Math.max(0, marginLeftMm + (availW - usedWidthMm) / 2)
    : marginLeftMm;
  const originYMm = config.centerOnPage
    ? Math.max(0, marginTopMm + Math.max(0, (availH - usedHeightMm) / 2))
    : marginTopMm;

  const skipSlots = Math.round(clamp(config.skipSlots, 0, Math.max(0, perPage - 1)));
  const totalSlotsNeeded = skipSlots + copies;
  const totalPages = Math.max(1, Math.ceil(totalSlotsNeeded / perPage));

  const placements: StickerPlacement[] = [];
  for (let i = 0; i < copies; i++) {
    const absSlot = skipSlots + i;
    const pageIndex = Math.floor(absSlot / perPage);
    const slotIndex = absSlot % perPage;
    const col = slotIndex % cols;
    const row = Math.floor(slotIndex / cols);
    placements.push({
      copyIndex: i,
      pageIndex,
      slotIndex,
      col,
      row,
      xMm: Math.round((originXMm + col * (sticker.widthMm + gapXMm)) * 100) / 100,
      yMm: Math.round((originYMm + row * (sticker.heightMm + gapYMm)) * 100) / 100,
      wMm: sticker.widthMm,
      hMm: sticker.heightMm,
    });
  }

  const firstPagePlacements = new Map<number, number>();
  placements.forEach((p) => {
    if (p.pageIndex === 0) {
      firstPagePlacements.set(p.slotIndex, p.copyIndex + 1);
    }
  });

  const firstPageSlots: StickerSlotPreview[] = [];
  for (let slotIndex = 0; slotIndex < perPage; slotIndex++) {
    const col = slotIndex % cols;
    const row = Math.floor(slotIndex / cols);
    const xMm = Math.round((originXMm + col * (sticker.widthMm + gapXMm)) * 100) / 100;
    const yMm = Math.round((originYMm + row * (sticker.heightMm + gapYMm)) * 100) / 100;
    const copyNumber = firstPagePlacements.get(slotIndex);

    firstPageSlots.push({
      slotIndex,
      col,
      row,
      xMm,
      yMm,
      wMm: sticker.widthMm,
      hMm: sticker.heightMm,
      status: slotIndex < skipSlots ? 'skipped' : copyNumber ? 'filled' : 'empty',
      copyNumber,
    });
  }

  return {
    paperId: config.paperId,
    paperLabel: paper.label,
    paperWidthMm: paper.widthMm,
    paperHeightMm: paper.heightMm,
    stickerWidthMm: sticker.widthMm,
    stickerHeightMm: sticker.heightMm,
    cols,
    rows,
    perPage,
    copies,
    skipSlots,
    totalPages,
    usedWidthMm,
    usedHeightMm,
    marginTopMm,
    marginRightMm,
    marginBottomMm,
    marginLeftMm,
    originXMm,
    originYMm,
    gapXMm,
    gapYMm,
    exceedsPaperWidth,
    exceedsPaperHeight,
    isThermalSingle: false,
    cutGuide: config.cutGuide,
    placements,
    firstPageSlots,
  };
}
