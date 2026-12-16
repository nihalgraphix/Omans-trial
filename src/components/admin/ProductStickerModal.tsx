import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Barcode,
  Calendar,
  Download,
  Grid3X3,
  Layers,
  MapPin,
  Phone,
  Printer,
  RotateCcw,
  Scissors,
  Sliders,
  Tag,
} from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import type { Product } from '../../types';
import {
  addMonthsToDateKey,
  createStickerDraft,
  DEFAULT_STICKER_ADDRESS,
  DEFAULT_STICKER_PHONE,
  encodeCode128B,
  formatStickerDate,
  formatStickerPriceDisplay,
  STICKER_SIZE_PRESETS,
  toLocalDateInputKey,
  type ProductStickerDraft,
  type StickerSizeId,
} from '../../utils/barcode128';
import {
  computeStickerSheetLayout,
  DEFAULT_STICKER_LAYOUT,
  STICKER_PAPER_PRESETS,
  type StickerCutGuideStyle,
  type StickerLayoutConfig,
  type StickerOrientation,
  type StickerPaperId,
} from '../../utils/stickerLayout';
import { generateProductStickerPdf, printProductStickerSheet } from '../../utils/stickerPdf';
import { BrandLogo, Modal } from '../ui/Primitives';

type LeftEditorTab = 'content' | 'layout';
type RightPreviewTab = 'sticker' | 'sheet';

const QUICK_COPY_COUNTS = [1, 6, 12, 24] as const;

const CUT_GUIDE_OPTIONS: { id: StickerCutGuideStyle; label: string }[] = [
  { id: 'border', label: 'Solid Border' },
  { id: 'dashed', label: 'Dashed Cut' },
  { id: 'crop_marks', label: 'Crop Marks' },
  { id: 'none', label: 'None' },
];

export function ProductStickerModal({
  open,
  product,
  products,
  onClose,
}: {
  open: boolean;
  product: Product | null;
  products: Product[];
  onClose: () => void;
}) {
  const { settings, notifyToast } = useApp();
  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [draft, setDraft] = useState<ProductStickerDraft>(() =>
    createStickerDraft(product, settings)
  );
  const [layoutConfig, setLayoutConfig] = useState<StickerLayoutConfig>(DEFAULT_STICKER_LAYOUT);
  const [leftTab, setLeftTab] = useState<LeftEditorTab>('content');
  const [previewTab, setPreviewTab] = useState<RightPreviewTab>('sticker');
  const [downloading, setDownloading] = useState(false);
  const [printing, setPrinting] = useState(false);

  useEffect(() => {
    if (!open) return;
    const target = product || products[0] || null;
    setSelectedProductId(target?.id || '');
    setDraft(createStickerDraft(target, settings));
  }, [open, product, products, settings]);

  const handleSelectProduct = (pid: string) => {
    setSelectedProductId(pid);
    const found = products.find((p) => p.id === pid) || null;
    if (found) {
      setDraft((prev) => {
        const fresh = createStickerDraft(found, settings);
        return {
          ...fresh,
          address: prev.address || fresh.address,
          phone: prev.phone || fresh.phone,
          packedDate: prev.packedDate || fresh.packedDate,
        };
      });
    }
  };

  const encodedBarcode = useMemo(
    () => encodeCode128B(draft.barcodeValue),
    [draft.barcodeValue]
  );

  const previewPrice = useMemo(
    () =>
      formatStickerPriceDisplay(
        draft.priceText,
        settings.currencySymbol || '₹',
        draft.unitLabel
      ),
    [draft.priceText, settings.currencySymbol, draft.unitLabel]
  );

  const computedLayout = useMemo(
    () => computeStickerSheetLayout(layoutConfig),
    [layoutConfig]
  );

  const a4AutoFillEstimate = useMemo(() => {
    if (layoutConfig.paperId !== 'thermal') return computedLayout.perPage;
    return computeStickerSheetLayout({ ...layoutConfig, paperId: 'a4' }).perPage;
  }, [layoutConfig, computedLayout.perPage]);

  const quietZone = 6;
  const barcodeViewBoxWidth = encodedBarcode.totalModules + quietZone * 2;

  const updateLayout = (patch: Partial<StickerLayoutConfig>) => {
    setLayoutConfig((prev) => ({ ...prev, ...patch }));
  };

  const handleSwitchLeftTab = (tab: LeftEditorTab) => {
    setLeftTab(tab);
    setPreviewTab(tab === 'layout' ? 'sheet' : 'sticker');
  };

  const handleSelectQuickCopies = (count: number) => {
    setLayoutConfig((prev) => ({
      ...prev,
      copies: count,
      paperId: count > 1 && prev.paperId === 'thermal' ? 'a4' : prev.paperId,
    }));
  };

  const handleFillSinglePage = () => {
    setLayoutConfig((prev) => {
      const targetPaper: StickerPaperId = prev.paperId === 'thermal' ? 'a4' : prev.paperId;
      const simulated = computeStickerSheetLayout({ ...prev, paperId: targetPaper });
      const availableOnPage = Math.max(1, simulated.perPage - simulated.skipSlots);
      return {
        ...prev,
        paperId: targetPaper,
        copies: availableOnPage,
      };
    });
  };

  const handleDownloadPdf = async () => {
    setDownloading(true);
    try {
      await generateProductStickerPdf(draft, settings, layoutConfig);
      notifyToast(
        'success',
        computedLayout.copies === 1
          ? `Downloaded sticker PDF for ${draft.productName}`
          : `Downloaded ${computedLayout.copies}-sticker ${computedLayout.paperLabel} PDF (${computedLayout.totalPages} page${computedLayout.totalPages > 1 ? 's' : ''})`
      );
    } catch {
      notifyToast('error', 'Failed to generate product sticker PDF.');
    } finally {
      setDownloading(false);
    }
  };

  const handlePrint = async () => {
    setPrinting(true);
    try {
      const ok = await printProductStickerSheet(draft, settings, layoutConfig);
      if (!ok) {
        notifyToast('error', 'Unable to open print frame in this browser.');
      }
    } finally {
      setPrinting(false);
    }
  };

  // Scale exact millimeter paper surface cleanly inside the right preview pane
  const previewScale = Math.min(
    260 / Math.max(1, computedLayout.paperWidthMm),
    290 / Math.max(1, computedLayout.paperHeightMm)
  );
  const sheetPreviewWidthPx = Math.max(110, Math.round(computedLayout.paperWidthMm * previewScale));
  const sheetPreviewHeightPx = Math.max(85, Math.round(computedLayout.paperHeightMm * previewScale));

  const stickerBorderPreviewClass =
    layoutConfig.cutGuide === 'dashed'
      ? 'border border-dashed border-[#9CA3AF]'
      : layoutConfig.cutGuide === 'none'
      ? 'border border-transparent shadow-sm'
      : layoutConfig.cutGuide === 'crop_marks'
      ? 'border border-transparent shadow-sm'
      : 'border border-[#D2D6DE] shadow-sm';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Product Sticker Studio"
      subtitle="Customize Oman's sticker content, paper sheet grid, margins, skipped slots, and cut guides."
      maxWidth="max-w-5xl"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Switchable Sticker Content & Advanced Layout Studio */}
        <div className="lg:col-span-7 space-y-4">
          <div
            role="tablist"
            aria-label="Sticker editor sections"
            className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#F4F5F8] dark:bg-[#191B20] border border-[#E9EBEF] dark:border-[#30333A]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={leftTab === 'content'}
              onClick={() => handleSwitchLeftTab('content')}
              className={`inline-flex items-center justify-center gap-2 px-3 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors ${
                leftTab === 'content'
                  ? 'bg-white dark:bg-[#101114] text-[#17191C] dark:text-white shadow-xs'
                  : 'text-[#6E7480] hover:text-[#17191C] dark:hover:text-white'
              }`}
            >
              <Tag className="w-3.5 h-3.5" />
              <span>Sticker Content</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={leftTab === 'layout'}
              onClick={() => handleSwitchLeftTab('layout')}
              className={`inline-flex items-center justify-center gap-2 px-3 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors ${
                leftTab === 'layout'
                  ? 'bg-white dark:bg-[#101114] text-[#17191C] dark:text-white shadow-xs'
                  : 'text-[#6E7480] hover:text-[#17191C] dark:hover:text-white'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>Copies &amp; Print Layout</span>
              <span className="font-mono-num text-[10px] px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)]">
                {computedLayout.copies}x
              </span>
            </button>
          </div>

          {leftTab === 'content' ? (
            <div className="space-y-4">
              {products.length > 0 && (
                <div>
                  <label
                    htmlFor="sticker-product-picker"
                    className="block text-xs font-medium text-[#858B95] mb-1"
                  >
                    Load From Product Catalog
                  </label>
                  <select
                    id="sticker-product-picker"
                    value={selectedProductId}
                    onChange={(e) => handleSelectProduct(e.target.value)}
                    className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.sku ? `[${p.sku}] ` : ''}
                        {p.name} — {settings.currencySymbol}
                        {p.wholesalePrice}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label
                  htmlFor="sticker-product-name"
                  className="block text-xs font-medium text-[#858B95] mb-1"
                >
                  Product Name (Editable) *
                </label>
                <input
                  id="sticker-product-name"
                  value={draft.productName}
                  onChange={(e) => setDraft((p) => ({ ...p, productName: e.target.value }))}
                  placeholder="Enter product name for sticker"
                  className="w-full px-3 py-2 text-sm font-medium rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-6">
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="sticker-barcode"
                      className="text-xs font-medium text-[#858B95] inline-flex items-center gap-1"
                    >
                      <Barcode className="w-3.5 h-3.5" />
                      <span>Barcode (Editable)</span>
                    </label>
                    {draft.skuLabel && draft.barcodeValue !== draft.skuLabel && (
                      <button
                        type="button"
                        onClick={() =>
                          setDraft((p) => ({ ...p, barcodeValue: p.skuLabel || p.barcodeValue }))
                        }
                        className="text-[11px] font-semibold text-[var(--accent)] hover:underline"
                      >
                        Use SKU
                      </button>
                    )}
                  </div>
                  <input
                    id="sticker-barcode"
                    value={draft.barcodeValue}
                    onChange={(e) => setDraft((p) => ({ ...p, barcodeValue: e.target.value }))}
                    placeholder="Barcode / SKU code"
                    className="w-full px-3 py-2 text-xs sm:text-sm font-mono-num rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label
                    htmlFor="sticker-price"
                    className="block text-xs font-medium text-[#858B95] mb-1"
                  >
                    Price ({settings.currencySymbol})
                  </label>
                  <input
                    id="sticker-price"
                    value={draft.priceText}
                    onChange={(e) => setDraft((p) => ({ ...p, priceText: e.target.value }))}
                    placeholder="0.00"
                    className="w-full px-3 py-2 text-xs sm:text-sm font-mono-num font-semibold rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label
                    htmlFor="sticker-unit"
                    className="block text-xs font-medium text-[#858B95] mb-1"
                  >
                    Unit Label
                  </label>
                  <input
                    id="sticker-unit"
                    value={draft.unitLabel}
                    onChange={(e) => setDraft((p) => ({ ...p, unitLabel: e.target.value }))}
                    placeholder="Packet / Box"
                    className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="sticker-packed-date"
                      className="text-xs font-medium text-[#858B95] inline-flex items-center gap-1"
                    >
                      <Calendar className="w-3.5 h-3.5" />
                      <span>Packed Date (Editable)</span>
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((p) => ({ ...p, packedDate: toLocalDateInputKey() }))
                      }
                      className="text-[11px] font-semibold text-[var(--accent)] hover:underline"
                    >
                      Today
                    </button>
                  </div>
                  <input
                    id="sticker-packed-date"
                    type="date"
                    value={draft.packedDate}
                    onChange={(e) => setDraft((p) => ({ ...p, packedDate: e.target.value }))}
                    className="w-full px-3 py-2 text-xs sm:text-sm font-mono-num rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1 gap-1">
                    <label
                      htmlFor="sticker-exp-date"
                      className="text-xs font-medium text-[#858B95] inline-flex items-center gap-1"
                    >
                      <Calendar className="w-3.5 h-3.5" />
                      <span>Exp Date (Editable)</span>
                    </label>
                    <div className="inline-flex items-center gap-1">
                      {[3, 6, 12].map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() =>
                            setDraft((p) => ({
                              ...p,
                              expiryDate: addMonthsToDateKey(p.packedDate, m),
                            }))
                          }
                          className="px-1.5 py-0.5 rounded bg-[#F7F8FA] dark:bg-[#22252B] text-[10px] font-semibold text-[#5B606A] dark:text-[#C4C8D0] hover:text-[var(--accent)]"
                        >
                          +{m}M
                        </button>
                      ))}
                      {draft.expiryDate && (
                        <button
                          type="button"
                          onClick={() => setDraft((p) => ({ ...p, expiryDate: '' }))}
                          className="text-[10px] text-[#858B95] hover:text-red-500 ml-0.5"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>
                  <input
                    id="sticker-exp-date"
                    type="date"
                    value={draft.expiryDate}
                    onChange={(e) => setDraft((p) => ({ ...p, expiryDate: e.target.value }))}
                    className="w-full px-3 py-2 text-xs sm:text-sm font-mono-num rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-8">
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="sticker-address"
                      className="text-xs font-medium text-[#858B95] inline-flex items-center gap-1"
                    >
                      <MapPin className="w-3.5 h-3.5" />
                      <span>Address (Editable)</span>
                    </label>
                    {(draft.address !== DEFAULT_STICKER_ADDRESS ||
                      draft.phone !== DEFAULT_STICKER_PHONE) && (
                      <button
                        type="button"
                        onClick={() =>
                          setDraft((p) => ({
                            ...p,
                            address: DEFAULT_STICKER_ADDRESS,
                            phone: DEFAULT_STICKER_PHONE,
                          }))
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--accent)] hover:underline"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Default Cochin</span>
                      </button>
                    )}
                  </div>
                  <input
                    id="sticker-address"
                    value={draft.address}
                    onChange={(e) => setDraft((p) => ({ ...p, address: e.target.value }))}
                    placeholder={DEFAULT_STICKER_ADDRESS}
                    className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                  />
                </div>

                <div className="sm:col-span-4">
                  <label
                    htmlFor="sticker-phone"
                    className="block text-xs font-medium text-[#858B95] mb-1"
                  >
                    <span className="inline-flex items-center gap-1">
                      <Phone className="w-3.5 h-3.5" />
                      <span>Ph (Editable)</span>
                    </span>
                  </label>
                  <input
                    id="sticker-phone"
                    value={draft.phone}
                    onChange={(e) => setDraft((p) => ({ ...p, phone: e.target.value }))}
                    placeholder={DEFAULT_STICKER_PHONE}
                    className="w-full px-3 py-2 text-xs sm:text-sm font-mono-num rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap items-center gap-4 text-xs">
                  <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={draft.showLogo}
                      onChange={(e) => setDraft((p) => ({ ...p, showLogo: e.target.checked }))}
                      className="rounded border-[#E9EBEF]"
                    />
                    <span>Include Oman&apos;s Logo</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={draft.showAddress}
                      onChange={(e) => setDraft((p) => ({ ...p, showAddress: e.target.checked }))}
                      className="rounded border-[#E9EBEF]"
                    />
                    <span>Include Address &amp; Phone</span>
                  </label>
                </div>

                <button
                  type="button"
                  onClick={() => handleSwitchLeftTab('layout')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent)] hover:underline"
                >
                  <Sliders className="w-3.5 h-3.5" />
                  <span>
                    {computedLayout.paperLabel} · {computedLayout.copies}x Layout
                  </span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* 1. Sticker Dimensions */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#858B95]">
                    Sticker Dimensions (mm)
                  </span>
                  <span className="font-mono-num text-[11px] text-[#858B95]">
                    {computedLayout.stickerWidthMm} × {computedLayout.stickerHeightMm} mm
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {(
                    Object.values(
                      STICKER_SIZE_PRESETS
                    ) as (typeof STICKER_SIZE_PRESETS)[StickerSizeId][]
                  ).map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        updateLayout({
                          sizeId: preset.id,
                          customStickerWidthMm: preset.widthMm,
                          customStickerHeightMm: preset.heightMm,
                        })
                      }
                      className={`px-2.5 py-2 rounded-xl border text-left transition-colors ${
                        layoutConfig.sizeId === preset.id
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[#17191C] dark:text-white'
                          : 'border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114] text-[#5B606A] dark:text-[#C4C8D0]'
                      }`}
                    >
                      <div className="font-mono-num text-xs font-semibold">{preset.label}</div>
                      <div className="text-[10px] text-[#858B95] truncate">
                        {preset.description}
                      </div>
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => updateLayout({ sizeId: 'custom' })}
                    className={`px-2.5 py-2 rounded-xl border text-left transition-colors ${
                      layoutConfig.sizeId === 'custom'
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[#17191C] dark:text-white'
                        : 'border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114] text-[#5B606A] dark:text-[#C4C8D0]'
                    }`}
                  >
                    <div className="text-xs font-semibold">Custom Size</div>
                    <div className="text-[10px] text-[#858B95]">Set W × H mm</div>
                  </button>
                </div>

                {layoutConfig.sizeId === 'custom' && (
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <div>
                      <label
                        htmlFor="sticker-custom-w"
                        className="block text-[11px] font-medium text-[#858B95] mb-1"
                      >
                        Sticker Width (25–190 mm)
                      </label>
                      <input
                        id="sticker-custom-w"
                        type="number"
                        min={25}
                        max={190}
                        step={1}
                        value={layoutConfig.customStickerWidthMm}
                        onChange={(e) =>
                          updateLayout({
                            customStickerWidthMm: Number(e.target.value) || 25,
                          })
                        }
                        className="w-full px-3 py-1.5 text-xs sm:text-sm font-mono-num rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="sticker-custom-h"
                        className="block text-[11px] font-medium text-[#858B95] mb-1"
                      >
                        Sticker Height (20–190 mm)
                      </label>
                      <input
                        id="sticker-custom-h"
                        type="number"
                        min={20}
                        max={190}
                        step={1}
                        value={layoutConfig.customStickerHeightMm}
                        onChange={(e) =>
                          updateLayout({
                            customStickerHeightMm: Number(e.target.value) || 20,
                          })
                        }
                        className="w-full px-3 py-1.5 text-xs sm:text-sm font-mono-num rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* 2. Paper / Sheet Format & Orientation */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className={layoutConfig.paperId === 'thermal' ? 'sm:col-span-12' : 'sm:col-span-7'}>
                  <label
                    htmlFor="sticker-paper-format"
                    className="block text-xs font-medium text-[#858B95] mb-1"
                  >
                    Paper / Sheet Format
                  </label>
                  <select
                    id="sticker-paper-format"
                    value={layoutConfig.paperId}
                    onChange={(e) => updateLayout({ paperId: e.target.value as StickerPaperId })}
                    className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                  >
                    {(
                      Object.values(
                        STICKER_PAPER_PRESETS
                      ) as (typeof STICKER_PAPER_PRESETS)[StickerPaperId][]
                    ).map((paper) => (
                      <option key={paper.id} value={paper.id}>
                        {paper.label} · {paper.description}
                      </option>
                    ))}
                  </select>
                </div>

                {layoutConfig.paperId !== 'thermal' && (
                  <div className="sm:col-span-5">
                    <span className="block text-xs font-medium text-[#858B95] mb-1">
                      Sheet Orientation
                    </span>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(['portrait', 'landscape'] as StickerOrientation[]).map((ori) => (
                        <button
                          key={ori}
                          type="button"
                          onClick={() => updateLayout({ orientation: ori })}
                          className={`px-2.5 py-2 text-xs font-semibold rounded-xl border capitalize transition-colors ${
                            layoutConfig.orientation === ori
                              ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                              : 'border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114] text-[#6E7480]'
                          }`}
                        >
                          {ori}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {layoutConfig.paperId === 'custom' && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="sticker-paper-custom-w"
                      className="block text-[11px] font-medium text-[#858B95] mb-1"
                    >
                      Sheet Width (40–450 mm)
                    </label>
                    <input
                      id="sticker-paper-custom-w"
                      type="number"
                      min={40}
                      max={450}
                      value={layoutConfig.customPaperWidthMm}
                      onChange={(e) =>
                        updateLayout({ customPaperWidthMm: Number(e.target.value) || 210 })
                      }
                      className="w-full px-3 py-1.5 text-xs sm:text-sm font-mono-num rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="sticker-paper-custom-h"
                      className="block text-[11px] font-medium text-[#858B95] mb-1"
                    >
                      Sheet Height (40–450 mm)
                    </label>
                    <input
                      id="sticker-paper-custom-h"
                      type="number"
                      min={40}
                      max={450}
                      value={layoutConfig.customPaperHeightMm}
                      onChange={(e) =>
                        updateLayout({ customPaperHeightMm: Number(e.target.value) || 297 })
                      }
                      className="w-full px-3 py-1.5 text-xs sm:text-sm font-mono-num rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                    />
                  </div>
                </div>
              )}

              {/* 3. Total Copies & Quick Fill */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                <div className="sm:col-span-4">
                  <label
                    htmlFor="sticker-copies-count"
                    className="block text-xs font-medium text-[#858B95] mb-1"
                  >
                    Total Copies (1–120)
                  </label>
                  <input
                    id="sticker-copies-count"
                    type="number"
                    min={1}
                    max={120}
                    value={layoutConfig.copies}
                    onChange={(e) =>
                      updateLayout({
                        copies: Math.max(1, Math.min(120, Number(e.target.value) || 1)),
                      })
                    }
                    className="w-full px-3 py-2 text-xs sm:text-sm font-mono-num font-semibold rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
                  />
                </div>
                <div className="sm:col-span-8 flex flex-wrap gap-1.5">
                  {QUICK_COPY_COUNTS.map((count) => (
                    <button
                      key={count}
                      type="button"
                      onClick={() => handleSelectQuickCopies(count)}
                      className={`px-2.5 py-2 text-xs font-mono-num font-semibold rounded-xl border transition-colors ${
                        layoutConfig.copies === count
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114] text-[#5B606A] dark:text-[#C4C8D0]'
                      }`}
                    >
                      {count}x
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={handleFillSinglePage}
                    className="px-3 py-2 text-xs font-semibold rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA] dark:bg-[#191B20] hover:border-[var(--accent)] text-[#17191C] dark:text-white"
                  >
                    Fill 1 Page ({a4AutoFillEstimate})
                  </button>
                </div>
              </div>

              {/* 4. Sheet Grid & Spacing Options */}
              {layoutConfig.paperId !== 'thermal' && (
                <div className="rounded-2xl border border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA] dark:bg-[#101114] p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold inline-flex items-center gap-1.5 text-[#17191C] dark:text-white">
                      <Grid3X3 className="w-3.5 h-3.5 text-[var(--accent)]" />
                      <span>Grid &amp; Margins</span>
                    </span>
                    <div className="inline-flex rounded-lg border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] p-0.5">
                      <button
                        type="button"
                        onClick={() => updateLayout({ layoutMode: 'auto' })}
                        className={`px-2.5 py-1 text-[11px] font-semibold rounded-md ${
                          layoutConfig.layoutMode === 'auto'
                            ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                            : 'text-[#6E7480]'
                        }`}
                      >
                        Auto Fit ({computedLayout.cols}×{computedLayout.rows})
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateLayout({
                            layoutMode: 'custom',
                            customCols: computedLayout.cols,
                            customRows: computedLayout.rows,
                          })
                        }
                        className={`px-2.5 py-1 text-[11px] font-semibold rounded-md ${
                          layoutConfig.layoutMode === 'custom'
                            ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                            : 'text-[#6E7480]'
                        }`}
                      >
                        Custom Grid
                      </button>
                    </div>
                  </div>

                  {layoutConfig.layoutMode === 'custom' && (
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor="sticker-grid-cols"
                          className="block text-[11px] font-medium text-[#858B95] mb-1"
                        >
                          Columns (1–10)
                        </label>
                        <input
                          id="sticker-grid-cols"
                          type="number"
                          min={1}
                          max={10}
                          value={layoutConfig.customCols}
                          onChange={(e) =>
                            updateLayout({
                              customCols: Math.max(1, Math.min(10, Number(e.target.value) || 1)),
                            })
                          }
                          className="w-full px-2.5 py-1.5 text-xs font-mono-num rounded-lg border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="sticker-grid-rows"
                          className="block text-[11px] font-medium text-[#858B95] mb-1"
                        >
                          Rows (1–20)
                        </label>
                        <input
                          id="sticker-grid-rows"
                          type="number"
                          min={1}
                          max={20}
                          value={layoutConfig.customRows}
                          onChange={(e) =>
                            updateLayout({
                              customRows: Math.max(1, Math.min(20, Number(e.target.value) || 1)),
                            })
                          }
                          className="w-full px-2.5 py-1.5 text-xs font-mono-num rounded-lg border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
                        />
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label
                        htmlFor="sticker-margin-top"
                        className="block text-[11px] font-medium text-[#858B95] mb-1"
                      >
                        Top Margin (mm)
                      </label>
                      <input
                        id="sticker-margin-top"
                        type="number"
                        min={0}
                        max={60}
                        step={1}
                        value={layoutConfig.marginTopMm}
                        onChange={(e) =>
                          updateLayout({ marginTopMm: Math.max(0, Number(e.target.value) || 0) })
                        }
                        className="w-full px-2.5 py-1.5 text-xs font-mono-num rounded-lg border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="sticker-margin-right"
                        className="block text-[11px] font-medium text-[#858B95] mb-1"
                      >
                        Right Margin (mm)
                      </label>
                      <input
                        id="sticker-margin-right"
                        type="number"
                        min={0}
                        max={60}
                        step={1}
                        value={layoutConfig.marginRightMm}
                        onChange={(e) =>
                          updateLayout({ marginRightMm: Math.max(0, Number(e.target.value) || 0) })
                        }
                        className="w-full px-2.5 py-1.5 text-xs font-mono-num rounded-lg border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="sticker-margin-bottom"
                        className="block text-[11px] font-medium text-[#858B95] mb-1"
                      >
                        Bottom Margin (mm)
                      </label>
                      <input
                        id="sticker-margin-bottom"
                        type="number"
                        min={0}
                        max={60}
                        step={1}
                        value={layoutConfig.marginBottomMm}
                        onChange={(e) =>
                          updateLayout({ marginBottomMm: Math.max(0, Number(e.target.value) || 0) })
                        }
                        className="w-full px-2.5 py-1.5 text-xs font-mono-num rounded-lg border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="sticker-margin-left"
                        className="block text-[11px] font-medium text-[#858B95] mb-1"
                      >
                        Left Margin (mm)
                      </label>
                      <input
                        id="sticker-margin-left"
                        type="number"
                        min={0}
                        max={60}
                        step={1}
                        value={layoutConfig.marginLeftMm}
                        onChange={(e) =>
                          updateLayout({ marginLeftMm: Math.max(0, Number(e.target.value) || 0) })
                        }
                        className="w-full px-2.5 py-1.5 text-xs font-mono-num rounded-lg border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="sticker-gap-x"
                        className="block text-[11px] font-medium text-[#858B95] mb-1"
                      >
                        Col Gap (mm)
                      </label>
                      <input
                        id="sticker-gap-x"
                        type="number"
                        min={0}
                        max={30}
                        step={1}
                        value={layoutConfig.gapXMm}
                        onChange={(e) =>
                          updateLayout({ gapXMm: Math.max(0, Number(e.target.value) || 0) })
                        }
                        className="w-full px-2.5 py-1.5 text-xs font-mono-num rounded-lg border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="sticker-gap-y"
                        className="block text-[11px] font-medium text-[#858B95] mb-1"
                      >
                        Row Gap (mm)
                      </label>
                      <input
                        id="sticker-gap-y"
                        type="number"
                        min={0}
                        max={30}
                        step={1}
                        value={layoutConfig.gapYMm}
                        onChange={(e) =>
                          updateLayout({ gapYMm: Math.max(0, Number(e.target.value) || 0) })
                        }
                        className="w-full px-2.5 py-1.5 text-xs font-mono-num rounded-lg border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="flex items-center gap-2">
                      <label
                        htmlFor="sticker-skip-slots"
                        className="text-[11px] font-medium text-[#858B95] whitespace-nowrap"
                      >
                        Skip First Slots:
                      </label>
                      <input
                        id="sticker-skip-slots"
                        type="number"
                        min={0}
                        max={Math.max(0, computedLayout.perPage - 1)}
                        value={computedLayout.skipSlots}
                        onChange={(e) =>
                          updateLayout({
                            skipSlots: Math.max(
                              0,
                              Math.min(
                                Math.max(0, computedLayout.perPage - 1),
                                Number(e.target.value) || 0
                              )
                            ),
                          })
                        }
                        className="w-16 px-2 py-1 text-xs font-mono-num rounded-lg border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20]"
                      />
                    </div>

                    <label className="inline-flex items-center gap-2 text-xs cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={layoutConfig.centerOnPage}
                        onChange={(e) => updateLayout({ centerOnPage: e.target.checked })}
                        className="rounded border-[#E9EBEF]"
                      />
                      <span>Center Grid Horizontally</span>
                    </label>
                  </div>
                </div>
              )}

              {/* 5. Cut Guides + Reset */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#858B95] inline-flex items-center gap-1.5">
                    <Scissors className="w-3.5 h-3.5" />
                    <span>Cut Guides Style</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setLayoutConfig(DEFAULT_STICKER_LAYOUT)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#6E7480] hover:text-[var(--accent)]"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset Layout</span>
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {CUT_GUIDE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updateLayout({ cutGuide: opt.id })}
                      className={`px-2.5 py-2 text-xs font-semibold rounded-xl border transition-colors ${
                        layoutConfig.cutGuide === opt.id
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114] text-[#5B606A] dark:text-[#C4C8D0]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right: Dual Live Preview (Single Sticker / Full Sheet Layout Preview) + Actions */}
        <div className="lg:col-span-5 flex flex-col justify-between gap-4">
          <div className="rounded-2xl border border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA] dark:bg-[#101114] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div
                role="tablist"
                aria-label="Sticker preview mode"
                className="inline-flex rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] p-0.5"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={previewTab === 'sticker'}
                  onClick={() => setPreviewTab('sticker')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg transition-colors ${
                    previewTab === 'sticker'
                      ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                      : 'text-[#6E7480] hover:text-[#17191C] dark:hover:text-white'
                  }`}
                >
                  <Tag className="w-3 h-3" />
                  <span>Single Sticker</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={previewTab === 'sheet'}
                  onClick={() => setPreviewTab('sheet')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg transition-colors ${
                    previewTab === 'sheet'
                      ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                      : 'text-[#6E7480] hover:text-[#17191C] dark:hover:text-white'
                  }`}
                >
                  <Layers className="w-3 h-3" />
                  <span>Sheet Layout</span>
                </button>
              </div>

              <span className="font-mono-num text-[11px] text-[#858B95]">
                {computedLayout.stickerWidthMm}×{computedLayout.stickerHeightMm}mm
              </span>
            </div>

            {previewTab === 'sticker' ? (
              <div
                data-testid="product-sticker-preview"
                style={{
                  aspectRatio: `${computedLayout.stickerWidthMm} / ${computedLayout.stickerHeightMm}`,
                }}
                className={`w-full bg-white text-[#14161A] rounded-xl p-2.5 sm:p-3 flex flex-col justify-between gap-1 relative overflow-hidden ${stickerBorderPreviewClass}`}
              >
                <div
                  aria-hidden="true"
                  className="absolute top-0 left-3 right-3 h-[3px] rounded-b-full bg-[var(--accent)]"
                />

                {layoutConfig.cutGuide === 'crop_marks' && (
                  <>
                    <span
                      aria-hidden="true"
                      className="absolute top-1 left-1 w-2.5 h-2.5 border-t border-l border-[#6B7280] pointer-events-none"
                    />
                    <span
                      aria-hidden="true"
                      className="absolute top-1 right-1 w-2.5 h-2.5 border-t border-r border-[#6B7280] pointer-events-none"
                    />
                    <span
                      aria-hidden="true"
                      className="absolute bottom-1 left-1 w-2.5 h-2.5 border-b border-l border-[#6B7280] pointer-events-none"
                    />
                    <span
                      aria-hidden="true"
                      className="absolute bottom-1 right-1 w-2.5 h-2.5 border-b border-r border-[#6B7280] pointer-events-none"
                    />
                  </>
                )}

                <div className="flex items-center justify-between gap-2 pb-1 border-b border-[#E8EBF0]">
                  <div className="min-w-0 flex items-center">
                    {draft.showLogo && (
                      <BrandLogo
                        src={settings.logoUrl}
                        brandName={settings.brandName}
                        size="sm"
                        className="h-6 sm:h-7 max-w-[88px]"
                      />
                    )}
                  </div>
                  <div className="px-2 py-0.5 rounded-lg bg-[#17191C] text-white font-mono-num text-[11px] sm:text-xs font-bold whitespace-nowrap shrink-0">
                    {previewPrice}
                  </div>
                </div>

                <div className="font-bold text-xs sm:text-[13px] leading-tight text-[#14161A] line-clamp-2">
                  {draft.productName || "Oman's Product"}
                </div>

                <div className="flex items-center justify-between gap-2 px-2 py-0.5 rounded-lg bg-[#F6F8FA] border border-[#E4E8EE] text-[10px] font-mono-num">
                  <span className="text-[#282C34]">
                    PKD: <strong>{formatStickerDate(draft.packedDate)}</strong>
                  </span>
                  <span className="text-[#B43723]">
                    EXP: <strong>{formatStickerDate(draft.expiryDate)}</strong>
                  </span>
                </div>

                <div className="flex flex-col items-center justify-center">
                  <div className="w-full h-7 sm:h-8">
                    <svg
                      viewBox={`0 0 ${barcodeViewBoxWidth} 40`}
                      preserveAspectRatio="none"
                      className="w-full h-full block"
                      shapeRendering="crispEdges"
                      role="img"
                      aria-label={`Barcode ${encodedBarcode.encodedText}`}
                    >
                      {encodedBarcode.bars.map((bar, idx) => (
                        <rect
                          key={`${bar.x}-${idx}`}
                          x={bar.x + quietZone}
                          y={0}
                          width={bar.w}
                          height={40}
                          fill="#0F1114"
                        />
                      ))}
                    </svg>
                  </div>
                  <div className="font-mono-num text-[10px] font-bold tracking-widest text-[#17191C] mt-0.5">
                    {encodedBarcode.encodedText}
                  </div>
                </div>

                {draft.showAddress && (draft.address.trim() || draft.phone.trim()) && (
                  <div className="pt-1 border-t border-[#E8EBF0] text-center text-[9.5px] leading-tight text-[#555B66]">
                    {[
                      draft.address.trim(),
                      draft.phone.trim() ? `Ph: ${draft.phone.trim()}` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-2.5">
                {(computedLayout.exceedsPaperWidth || computedLayout.exceedsPaperHeight) && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/30 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-300"
                  >
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>
                      Custom grid ({computedLayout.usedWidthMm.toFixed(0)}×
                      {computedLayout.usedHeightMm.toFixed(0)}mm) exceeds{' '}
                      {computedLayout.paperWidthMm}×{computedLayout.paperHeightMm}mm paper. Reduce
                      sticker size, grid count, or gaps.
                    </span>
                  </div>
                )}

                <div className="flex items-center justify-center py-1">
                  <div
                    data-testid="sticker-sheet-preview"
                    style={{
                      width: `${sheetPreviewWidthPx}px`,
                      height: `${sheetPreviewHeightPx}px`,
                    }}
                    className="relative bg-white text-[#14161A] border border-[#CBD0D9] shadow-sm overflow-hidden shrink-0"
                  >
                    {(computedLayout.marginTopMm > 0 ||
                      computedLayout.marginRightMm > 0 ||
                      computedLayout.marginBottomMm > 0 ||
                      computedLayout.marginLeftMm > 0) && (
                      <div
                        data-testid="sticker-sheet-margin-overlay"
                        aria-hidden="true"
                        style={{
                          left: `${(computedLayout.marginLeftMm / computedLayout.paperWidthMm) * 100}%`,
                          top: `${(computedLayout.marginTopMm / computedLayout.paperHeightMm) * 100}%`,
                          right: `${(computedLayout.marginRightMm / computedLayout.paperWidthMm) * 100}%`,
                          bottom: `${(computedLayout.marginBottomMm / computedLayout.paperHeightMm) * 100}%`,
                        }}
                        className="absolute border border-dashed border-[var(--accent)]/55 pointer-events-none"
                      />
                    )}
                    {computedLayout.firstPageSlots.map((slot) => {
                      const leftPct = (slot.xMm / computedLayout.paperWidthMm) * 100;
                      const topPct = (slot.yMm / computedLayout.paperHeightMm) * 100;
                      const widthPct = (slot.wMm / computedLayout.paperWidthMm) * 100;
                      const heightPct = (slot.hMm / computedLayout.paperHeightMm) * 100;

                      if (slot.status === 'skipped') {
                        return (
                          <div
                            key={slot.slotIndex}
                            style={{
                              left: `${leftPct}%`,
                              top: `${topPct}%`,
                              width: `${widthPct}%`,
                              height: `${heightPct}%`,
                            }}
                            className="absolute border border-dashed border-[#D1D5DB] bg-[#F3F4F6]/80 flex items-center justify-center overflow-hidden"
                          >
                            <span className="text-[9px] font-medium text-[#9CA3AF]">Skip</span>
                          </div>
                        );
                      }

                      if (slot.status === 'empty') {
                        return (
                          <div
                            key={slot.slotIndex}
                            style={{
                              left: `${leftPct}%`,
                              top: `${topPct}%`,
                              width: `${widthPct}%`,
                              height: `${heightPct}%`,
                            }}
                            className="absolute border border-dotted border-[#E5E7EB]"
                          />
                        );
                      }

                      const slotBorderClass =
                        layoutConfig.cutGuide === 'dashed'
                          ? 'border border-dashed border-[#9CA3AF]'
                          : layoutConfig.cutGuide === 'border'
                          ? 'border border-[#C9CFD8]'
                          : 'border border-[#EEF0F4]';

                      return (
                        <div
                          key={slot.slotIndex}
                          style={{
                            left: `${leftPct}%`,
                            top: `${topPct}%`,
                            width: `${widthPct}%`,
                            height: `${heightPct}%`,
                          }}
                          className={`absolute bg-white overflow-hidden flex flex-col justify-between p-[2px] ${slotBorderClass}`}
                        >
                          <div className="h-[2px] w-full bg-[var(--accent)] rounded-full shrink-0" />
                          {layoutConfig.cutGuide === 'crop_marks' && (
                            <>
                              <span className="absolute top-0 left-0 w-1.5 h-1.5 border-t border-l border-[#4B5563]" />
                              <span className="absolute top-0 right-0 w-1.5 h-1.5 border-t border-r border-[#4B5563]" />
                              <span className="absolute bottom-0 left-0 w-1.5 h-1.5 border-b border-l border-[#4B5563]" />
                              <span className="absolute bottom-0 right-0 w-1.5 h-1.5 border-b border-r border-[#4B5563]" />
                            </>
                          )}
                          <div className="flex items-center justify-between gap-0.5 px-0.5">
                            <span className="w-2 h-1.5 rounded-xs bg-[#E11D48]/80 shrink-0" />
                            <span className="font-mono-num text-[7px] font-bold px-1 rounded bg-[#17191C] text-white leading-tight truncate">
                              #{slot.copyNumber}
                            </span>
                          </div>
                          <div className="px-0.5 flex flex-col gap-[1px]">
                            <div className="h-[2px] w-4/5 bg-[#374151]/75 rounded-full" />
                            <div className="h-2 w-full flex items-stretch gap-[1px] opacity-80">
                              <span className="flex-1 bg-[#111827]" />
                              <span className="w-[1px] bg-transparent" />
                              <span className="flex-1 bg-[#111827]" />
                              <span className="w-[2px] bg-[#111827]" />
                              <span className="flex-1 bg-[#111827]" />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-1.5 text-[11px] rounded-xl bg-white dark:bg-[#191B20] border border-[#E9EBEF] dark:border-[#30333A] p-2.5">
                  <div>
                    <span className="text-[#858B95]">Sheet:</span>{' '}
                    <strong className="font-mono-num">{computedLayout.paperLabel}</strong>
                  </div>
                  <div>
                    <span className="text-[#858B95]">Grid:</span>{' '}
                    <strong className="font-mono-num">
                      {computedLayout.cols}×{computedLayout.rows} ({computedLayout.perPage}/pg)
                    </strong>
                  </div>
                  <div>
                    <span className="text-[#858B95]">Output:</span>{' '}
                    <strong className="font-mono-num">
                      {computedLayout.copies} label{computedLayout.copies > 1 ? 's' : ''} ·{' '}
                      {computedLayout.totalPages} page{computedLayout.totalPages > 1 ? 's' : ''}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[#858B95]">Preview:</span>{' '}
                    <strong className="font-mono-num">
                      {computedLayout.totalPages > 1
                        ? `Pg 1/${computedLayout.totalPages}`
                        : 'Single Pg'}
                      {computedLayout.skipSlots > 0 ? ` · Skip ${computedLayout.skipSlots}` : ''}
                    </strong>
                  </div>
                </div>
              </div>
            )}

            <p className="text-[11px] text-[#858B95]">
              {computedLayout.isThermalSingle
                ? `Exports ${computedLayout.copies} exact ${computedLayout.stickerWidthMm}×${computedLayout.stickerHeightMm}mm label page${computedLayout.copies > 1 ? 's' : ''} for thermal printing.`
                : `Places ${computedLayout.copies} sticker${computedLayout.copies > 1 ? 's' : ''} across ${computedLayout.totalPages} ${computedLayout.paperLabel} page${computedLayout.totalPages > 1 ? 's' : ''} (${computedLayout.cols}×${computedLayout.rows} grid).`}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              onClick={() => void handlePrint()}
              disabled={printing}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#191B20] hover:border-[var(--accent)] disabled:opacity-50"
            >
              <Printer className="w-4 h-4" />
              <span>
                {printing
                  ? 'Preparing Print...'
                  : computedLayout.copies > 1
                  ? `Print ${computedLayout.copies} Stickers`
                  : 'Print Sticker'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => void handleDownloadPdf()}
              disabled={downloading}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-95 disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              <span>
                {downloading
                  ? 'Generating PDF...'
                  : computedLayout.totalPages > 1
                  ? `Download ${computedLayout.totalPages}-Page PDF`
                  : 'Download Sticker PDF'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
