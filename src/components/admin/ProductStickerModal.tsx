import React, { useEffect, useMemo, useState } from 'react';
import {
  Barcode,
  Calendar,
  Download,
  MapPin,
  Phone,
  Printer,
  RotateCcw,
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
import { generateProductStickerPdf, printProductStickerSheet } from '../../utils/stickerPdf';
import { BrandLogo, Modal } from '../ui/Primitives';

const COPY_OPTIONS = [
  { value: 1, label: '1 (Single Label)' },
  { value: 6, label: '6 (A4 Sheet)' },
  { value: 12, label: '12 (A4 Sheet)' },
  { value: 24, label: '24 (A4 Sheet)' },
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
  const [sizeId, setSizeId] = useState<StickerSizeId>('75x50');
  const [copies, setCopies] = useState<number>(1);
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

  const sizeSpec = STICKER_SIZE_PRESETS[sizeId];
  const quietZone = 6;
  const barcodeViewBoxWidth = encodedBarcode.totalModules + quietZone * 2;

  const handleDownloadPdf = async () => {
    setDownloading(true);
    try {
      await generateProductStickerPdf(draft, settings, { sizeId, copies });
      notifyToast(
        'success',
        copies === 1
          ? `Downloaded sticker PDF for ${draft.productName}`
          : `Downloaded ${copies}-label A4 sticker sheet PDF`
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
      const ok = await printProductStickerSheet(draft, settings, { sizeId, copies });
      if (!ok) {
        notifyToast('error', 'Unable to open print frame in this browser.');
      }
    } finally {
      setPrinting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Product Sticker Studio"
      subtitle="Customize Oman's logo, dates, barcode, price, and Cochin address — download PDF or print directly."
      maxWidth="max-w-5xl"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Editable Sticker Fields */}
        <div className="lg:col-span-7 space-y-4">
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div>
              <label
                htmlFor="sticker-size"
                className="block text-xs font-medium text-[#858B95] mb-1"
              >
                Sticker Size
              </label>
              <select
                id="sticker-size"
                value={sizeId}
                onChange={(e) => setSizeId(e.target.value as StickerSizeId)}
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
              >
                {(Object.values(STICKER_SIZE_PRESETS) as typeof STICKER_SIZE_PRESETS[StickerSizeId][]).map(
                  (preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.label} · {preset.description}
                    </option>
                  )
                )}
              </select>
            </div>

            <div>
              <label
                htmlFor="sticker-copies"
                className="block text-xs font-medium text-[#858B95] mb-1"
              >
                Copies / Print Layout
              </label>
              <select
                id="sticker-copies"
                value={copies}
                onChange={(e) => setCopies(Number(e.target.value) || 1)}
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-[#E9EBEF] dark:border-[#30333A] bg-white dark:bg-[#101114]"
              >
                {COPY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-1 text-xs">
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
        </div>

        {/* Right: Live Exact-Proportional Sticker Preview + Download / Print */}
        <div className="lg:col-span-5 flex flex-col justify-between gap-4">
          <div className="rounded-2xl border border-[#E9EBEF] dark:border-[#30333A] bg-[#F7F8FA] dark:bg-[#101114] p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold inline-flex items-center gap-1.5 text-[#5B606A] dark:text-[#C4C8D0]">
                <Tag className="w-3.5 h-3.5 text-[var(--accent)]" />
                Live Sticker Preview
              </span>
              <span className="font-mono-num text-[11px] text-[#858B95]">
                {sizeSpec.label}
              </span>
            </div>

            {/* White physical sticker card preview */}
            <div
              data-testid="product-sticker-preview"
              style={{ aspectRatio: `${sizeSpec.widthMm} / ${sizeSpec.heightMm}` }}
              className="w-full bg-white text-[#14161A] rounded-xl border border-[#D2D6DE] shadow-sm p-3.5 sm:p-4 flex flex-col justify-between relative overflow-hidden"
            >
              <div
                aria-hidden="true"
                className="absolute top-0 left-3 right-3 h-[3px] rounded-b-full bg-[var(--accent)]"
              />

              {/* Top: Oman's Logo + Price Badge */}
              <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[#E8EBF0]">
                <div className="min-w-0 flex items-center">
                  {draft.showLogo && (
                    <BrandLogo
                      src={settings.logoUrl}
                      brandName={settings.brandName}
                      size="sm"
                      className="h-8 max-w-[96px]"
                    />
                  )}
                </div>
                <div className="px-2.5 py-1 rounded-lg bg-[#17191C] text-white font-mono-num text-xs font-bold whitespace-nowrap shrink-0">
                  {previewPrice}
                </div>
              </div>

              {/* Product Title */}
              <div className="font-bold text-sm leading-tight text-[#14161A] line-clamp-2 py-0.5">
                {draft.productName || "Oman's Product"}
              </div>

              {/* Packed Date & Expiry Date Row */}
              <div className="flex items-center justify-between gap-2 px-2.5 py-1 rounded-lg bg-[#F6F8FA] border border-[#E4E8EE] text-[11px] font-mono-num">
                <span className="text-[#282C34]">
                  PKD: <strong>{formatStickerDate(draft.packedDate)}</strong>
                </span>
                <span className="text-[#B43723]">
                  EXP: <strong>{formatStickerDate(draft.expiryDate)}</strong>
                </span>
              </div>

              {/* Scannable Code-128B Barcode */}
              <div className="flex flex-col items-center justify-center py-0.5">
                <div className="w-full h-9 sm:h-10">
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
                <div className="font-mono-num text-[11px] font-bold tracking-widest text-[#17191C] mt-0.5">
                  {encodedBarcode.encodedText}
                </div>
              </div>

              {/* Footer Address & Phone */}
              {draft.showAddress && (draft.address.trim() || draft.phone.trim()) && (
                <div className="pt-1 border-t border-[#E8EBF0] text-center text-[10px] leading-tight text-[#555B66]">
                  {[
                    draft.address.trim(),
                    draft.phone.trim() ? `Ph: ${draft.phone.trim()}` : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
              )}
            </div>

            <p className="text-[11px] text-[#858B95]">
              {copies === 1
                ? `Exports a ${sizeSpec.label} single-label file ready for thermal or individual sticker printing.`
                : `Automatically tiles ${copies} crisp stickers on A4 paper for bulk printing and cutting.`}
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
              <span>{printing ? 'Preparing Print...' : 'Print Sticker'}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleDownloadPdf()}
              disabled={downloading}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-95 disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              <span>{downloading ? 'Generating PDF...' : 'Download Sticker PDF'}</span>
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
